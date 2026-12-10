"use server";

import { refresh } from "next/cache";
import { and, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { assertStudentAccess, branchScope, canAccessBranch } from "@/lib/access";
import { requireAdmin, type CurrentUser } from "@/lib/auth";
import { nextReceiptNo } from "@/lib/domain/codes";
import { activateStudent, EnrollError, enrollWithPlan } from "@/lib/domain/enrollment";
import { applyLateFees } from "@/lib/domain/fees";
import { todayIST } from "@/lib/format";
import {
  fieldErrors,
  formFields,
  optionalUuid,
  rupees,
  submittedValues,
  uuid,
  type FormState,
} from "@/lib/validation";

const batchBranch = alias(s.branches, "batch_branch");

const optionalRupees = z.preprocess((v) => (v === "" || v == null ? 0 : v), rupees);

// The form sends the custom schedule as one JSON field.
function parseSchedule(value: unknown) {
  if (typeof value !== "string" || value === "") return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

const schedulePart = z.object({
  title: z.string().trim().max(120, "Keep each fee name under 120 characters").optional(),
  amount: rupees.refine((n) => n > 0, "Enter an amount for every part"),
  dueDate: z.iso.date("Enter a due date for every part"),
});

const enrollSchema = z.object({
  studentId: uuid,
  batchId: uuid,
  feePlanId: optionalUuid,
  startDate: z.iso.date(),
  discount: optionalRupees,
  schedule: z.preprocess(parseSchedule, z.array(schedulePart).min(1, "Add at least one part").max(60).optional()),
});

export async function enrollStudent(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  await assertStudentAccess(admin, uuid.parse(formData.get("studentId")));
  const parsed = enrollSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);

  let created = 0;
  try {
    await db.transaction(async (tx) => {
      const [batch] = await tx.select({ branchId: s.batches.branchId }).from(s.batches).where(eq(s.batches.id, parsed.data.batchId)).limit(1);
      // A batch with no branch is open to every branch.
      if (batch?.branchId && !canAccessBranch(admin, batch.branchId)) throw new EnrollError("That batch belongs to another branch.");
      ({ created } = await enrollWithPlan(tx, parsed.data));
      await activateStudent(tx, parsed.data.studentId, parsed.data.startDate);
    });
  } catch (err) {
    if (!(err instanceof EnrollError)) console.error("enrollStudent failed", err);
    return {
      ok: false,
      message: err instanceof EnrollError ? err.message : "Could not enroll the student. Please try again.",
      values: submittedValues(formData),
    };
  }
  refresh();
  if (!created) return { ok: true, message: "Student enrolled." };
  return { ok: true, message: `Student enrolled. ${created === 1 ? "1 fee due was" : `${created} fee dues were`} created.` };
}

// Loads a due and checks that this admin may reach its student. Null when it's gone.
async function dueInScope(admin: CurrentUser, dueId: FormDataEntryValue | null) {
  const id = uuid.parse(dueId);
  const [due] = await db.select().from(s.feeDues).where(eq(s.feeDues.id, id)).limit(1);
  if (!due) return null;
  await assertStudentAccess(admin, due.studentId);
  return due;
}

class ReceiptedAmountError extends Error {}

const markPaidSchema = z.object({ dueId: uuid, paidOn: z.iso.date() });

export async function markFeePaid(formData: FormData) {
  const admin = await requireAdmin();
  await dueInScope(admin, formData.get("dueId"));
  const { dueId, paidOn } = markPaidSchema.parse(formFields(formData));
  if (paidOn > todayIST()) throw new Error("The payment date can't be in the future.");

  await db.transaction(async (tx) => {
    const [due] = await tx
      .select({
        status: s.feeDues.status,
        receiptNo: s.feeDues.receiptNo,
        // The batch's branch when the due came from an enrollment, else the student's.
        branchName: sql<string | null>`coalesce(${batchBranch.name}, ${s.branches.name})`,
      })
      .from(s.feeDues)
      .innerJoin(s.students, eq(s.students.id, s.feeDues.studentId))
      .leftJoin(s.enrollments, eq(s.enrollments.id, s.feeDues.enrollmentId))
      .leftJoin(s.batches, eq(s.batches.id, s.enrollments.batchId))
      .leftJoin(batchBranch, eq(batchBranch.id, s.batches.branchId))
      .leftJoin(s.branches, eq(s.branches.id, s.students.branchId))
      .where(eq(s.feeDues.id, dueId))
      .for("update", { of: s.feeDues })
      .limit(1);
    if (!due || due.status === "paid") return;
    await tx
      .update(s.feeDues)
      .set({
        status: "paid",
        paidOn,
        receiptNo: due.receiptNo ?? (await nextReceiptNo(tx, due.branchName)),
        markedBy: admin.id,
      })
      .where(eq(s.feeDues.id, dueId));
  });
  refresh();
}

export async function markFeeUnpaid(formData: FormData) {
  const admin = await requireAdmin();
  const due = await dueInScope(admin, formData.get("dueId"));
  if (due) {
    // The receipt number is kept so it is never reused for another payment.
    await db
      .update(s.feeDues)
      .set({ status: "unpaid", paidOn: null, markedBy: admin.id })
      .where(and(eq(s.feeDues.id, due.id), eq(s.feeDues.status, "paid")));
  }
  refresh();
}

const dueFields = {
  title: z.string().trim().min(2, "e.g. Exam fee, Instalment 4").max(120),
  amount: rupees.refine((n) => n > 0, "Enter an amount"),
  discount: optionalRupees,
  dueDate: z.iso.date("Choose a due date"),
};

const addDueSchema = z.object({ studentId: uuid, ...dueFields });
const editDueSchema = z.object({ ...dueFields, lateFee: optionalRupees });

function discountTooHigh(formData: FormData): FormState {
  return { ok: false, message: "Discount can't be more than the amount.", errors: { discount: ["Too high"] }, values: submittedValues(formData) };
}

export async function addFeeDue(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  await assertStudentAccess(admin, uuid.parse(formData.get("studentId")));
  const parsed = addDueSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  if (parsed.data.discount > parsed.data.amount) return discountTooHigh(formData);
  try {
    await db.insert(s.feeDues).values(parsed.data);
  } catch (err) {
    console.error("addFeeDue failed", err);
    return { ok: false, message: "Could not add the fee due. Please try again.", values: submittedValues(formData) };
  }
  refresh();
  return { ok: true, message: "Fee due added." };
}

export async function updateFeeDue(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const current = await dueInScope(admin, formData.get("dueId"));
  if (!current) return { ok: false, message: "This fee due no longer exists." };
  const parsed = editDueSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  if (parsed.data.discount > parsed.data.amount) return discountTooHigh(formData);

  try {
    const saved = await db.transaction(async (tx) => {
      const [due] = await tx.select().from(s.feeDues).where(eq(s.feeDues.id, current.id)).for("update").limit(1);
      if (!due || due.status !== "unpaid") return false;
      // The number comes back when this is paid again, so it must keep the printed amount.
      const { amount, discount, lateFee } = parsed.data;
      if (due.receiptNo && (amount !== due.amount || discount !== due.discount || lateFee !== due.lateFee)) {
        throw new ReceiptedAmountError(due.receiptNo);
      }
      // Clearing a late fee counts as waiving it, or the next run would add it back.
      const lateFeeWaived = parsed.data.lateFee > 0 ? false : due.lateFeeWaived || due.lateFee > 0;
      await tx.update(s.feeDues).set({ ...parsed.data, lateFeeWaived }).where(eq(s.feeDues.id, due.id));
      return true;
    });
    if (!saved) return { ok: false, message: "This fee has been paid, so it can't be edited. Undo the payment first.", values: submittedValues(formData) };
  } catch (err) {
    if (err instanceof ReceiptedAmountError) {
      return { ok: false, message: `This fee has receipt ${err.message}, so its amount can't change. Add a separate fee for any difference.`, values: submittedValues(formData) };
    }
    console.error("updateFeeDue failed", err);
    return { ok: false, message: "Could not save the fee due. Please try again.", values: submittedValues(formData) };
  }
  refresh();
  return { ok: true, message: "Fee due updated." };
}

export async function deleteFeeDue(formData: FormData) {
  const admin = await requireAdmin();
  const due = await dueInScope(admin, formData.get("dueId"));
  if (due) {
    // A due that ever had a receipt is kept, so its number can never be issued again.
    await db
      .delete(s.feeDues)
      .where(and(eq(s.feeDues.id, due.id), eq(s.feeDues.status, "unpaid"), isNull(s.feeDues.receiptNo)));
  }
  refresh();
}

export async function waiveLateFee(formData: FormData) {
  const admin = await requireAdmin();
  const due = await dueInScope(admin, formData.get("dueId"));
  if (due) {
    await db
      .update(s.feeDues)
      .set({ lateFee: 0, lateFeeWaived: true })
      .where(and(eq(s.feeDues.id, due.id), eq(s.feeDues.status, "unpaid"), isNull(s.feeDues.receiptNo)));
  }
  refresh();
}

export async function applyLateFeesNow(): Promise<FormState> {
  const admin = await requireAdmin();
  const [centre] = await db.select({ amount: s.centres.lateFeeAmount }).from(s.centres).limit(1);
  if (!centre?.amount) return { ok: false, message: "No late fee is set. Add one in Settings first." };
  try {
    const changed = await applyLateFees(branchScope(admin));
    refresh();
    if (!changed) return { ok: true, message: "No dues needed a late fee." };
    return { ok: true, message: `Late fee added to ${changed} ${changed === 1 ? "due" : "dues"}.` };
  } catch (err) {
    console.error("applyLateFeesNow failed", err);
    return { ok: false, message: "Could not apply late fees. Please try again." };
  }
}
