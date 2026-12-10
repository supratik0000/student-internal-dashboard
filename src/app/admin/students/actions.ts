"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, count, eq, isNotNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { assertStudentAccess, branchScope, canAccessBranch } from "@/lib/access";
import { requireAdmin, type CurrentUser } from "@/lib/auth";
import type { Tx } from "@/lib/domain/codes";
import { activateStudent, enrollWithPlan } from "@/lib/domain/enrollment";
import { deleteUpload } from "@/lib/files";
import { todayIST } from "@/lib/format";
import { hashPassword } from "@/lib/password";
import {
  assertLoginFree,
  errorState,
  findParentByPhone,
  giveParentLogin,
  linkParent,
  optionalPincode,
  parentsInOtherBranches,
  saveParentDetails,
  storeStudentFiles,
  StudentError,
  unlinkParent,
} from "@/lib/domain/student";
import {
  fieldErrors,
  formFields,
  optionalDate,
  optionalEmail,
  optionalText,
  optionalUuid,
  phoneSchema,
  rupees,
  submittedValues,
  uuid,
  type FormState,
} from "@/lib/validation";

const checkbox = z.preprocess((v) => v === "on", z.boolean());
const optionalPhone = z.preprocess((v) => (v === "" ? undefined : v), phoneSchema.optional());
const classMode = z.enum(["offline", "online"]);

function failure(formData: FormData, message: string, errors?: Record<string, string[]>): FormState {
  return { ok: false, message, errors, values: submittedValues(formData) };
}

async function defaultBranchId() {
  const [branch] = await db
    .select({ id: s.branches.id })
    .from(s.branches)
    .where(eq(s.branches.isActive, true))
    .orderBy(asc(s.branches.createdAt))
    .limit(1);
  return branch?.id ?? null;
}

async function hasStudentAccess(admin: CurrentUser, studentId: string) {
  try {
    await assertStudentAccess(admin, studentId);
    return true;
  } catch {
    return false;
  }
}

// A batch this admin may place a student in. A batch with no branch is open to all branches.
async function findBatch(tx: Tx | typeof db, admin: CurrentUser, batchId: string) {
  const [batch] = await tx
    .select({ id: s.batches.id, name: s.batches.name, branchId: s.batches.branchId, courseId: s.batches.courseId, mode: s.batches.mode })
    .from(s.batches)
    .where(and(eq(s.batches.id, batchId), eq(s.batches.isActive, true)))
    .limit(1);
  if (!batch || (batch.branchId && !canAccessBranch(admin, batch.branchId))) return null;
  return batch;
}

const parentFields = { phone: "parentPhone", email: "parentEmail" };

const createStudentSchema = z.object({
  name: z.string().trim().min(2, "Enter the student's name").max(100),
  phone: phoneSchema,
  email: optionalEmail,
  password: z.string().min(8, "Use at least 8 characters"),
  mode: classMode,
  branchId: optionalUuid,
  dateOfBirth: optionalDate,
  gender: optionalText,
  college: optionalText,
  qualification: optionalText,
  address: optionalText,
  city: optionalText,
  pincode: optionalPincode,
  admissionDate: z.iso.date("Choose the admission date"),
  batchId: optionalUuid,
  feePlanId: optionalUuid,
  discount: z.preprocess((v) => (v === "" || v == null ? 0 : v), rupees),
  parentName: optionalText,
  parentRelation: optionalText,
  parentPhone: optionalPhone,
  parentEmail: optionalEmail,
  parentLogin: checkbox,
  parentPassword: z.string().optional(),
});

export async function createStudent(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = createStudentSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const d = parsed.data;

  if (d.dateOfBirth && d.dateOfBirth > todayIST()) {
    return failure(formData, "The date of birth can't be in the future.", { dateOfBirth: ["Can't be in the future"] });
  }
  if (d.parentName && !d.parentPhone) {
    return failure(formData, "Add the parent's mobile number.", { parentPhone: ["Required with parent name"] });
  }
  if (d.parentPhone && !d.parentName) {
    return failure(formData, "Add the parent's name.", { parentName: ["Required with parent mobile"] });
  }
  if (d.parentLogin && !d.parentPhone) {
    return failure(formData, "Add the parent's name and mobile number to give them a login.", { parentPhone: ["Required for a parent login"] });
  }
  if (d.parentLogin && (d.parentPassword ?? "").length < 8) {
    return failure(formData, "Set a password of at least 8 characters for the parent login.", { parentPassword: ["At least 8 characters"] });
  }
  if (d.discount && !d.feePlanId) {
    return failure(formData, "A discount needs a fee plan.", { discount: ["Choose a fee plan first"] });
  }

  // Branch admins can only add to their own branch, whatever the form says.
  const branchId = admin.role === "branch_admin" ? admin.branchId : (d.branchId ?? (await defaultBranchId()));
  if (!canAccessBranch(admin, branchId)) return failure(formData, "Your account isn't linked to a branch.");
  if (d.branchId && admin.role !== "branch_admin") {
    const [branch] = await db.select({ id: s.branches.id }).from(s.branches).where(eq(s.branches.id, d.branchId)).limit(1);
    if (!branch) return failure(formData, "Choose a branch.", { branchId: ["Choose a branch"] });
  }
  if (d.batchId && !(await findBatch(db, admin, d.batchId))) {
    return failure(formData, "Choose an open batch from your branch.", { batchId: ["Choose another batch"] });
  }

  try {
    await assertLoginFree(db, { phone: d.phone, email: d.email });
  } catch (err) {
    return errorState(err, "Could not save the student. Please try again.", formData);
  }

  const passwordHash = await hashPassword(d.password);
  let studentId: string;
  try {
    studentId = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(s.users)
        .values({
          name: d.name,
          phone: d.phone,
          email: d.email ?? null,
          passwordHash,
          role: "student",
          branchId,
          // The admin typed this password, so the student picks their own at first login.
          mustChangePassword: true,
        })
        .returning({ id: s.users.id });
      const [student] = await tx
        .insert(s.students)
        .values({
          userId: user.id,
          branchId,
          mode: d.mode,
          status: "admission_pending",
          onboardingStep: "done",
          dateOfBirth: d.dateOfBirth,
          gender: d.gender,
          college: d.college,
          qualification: d.qualification,
          address: d.address,
          city: d.city,
          pincode: d.pincode,
          admissionDate: d.admissionDate,
        })
        .returning({ id: s.students.id });

      if (d.parentName && d.parentPhone) {
        await linkParent(tx, {
          studentId: student.id,
          name: d.parentName,
          phone: d.parentPhone,
          email: d.parentEmail,
          relation: d.parentRelation ?? "Parent",
          password: d.parentLogin ? d.parentPassword : undefined,
          branchId: branchScope(admin),
        });
      }

      if (d.batchId) {
        await enrollWithPlan(tx, {
          studentId: student.id,
          batchId: d.batchId,
          feePlanId: d.feePlanId,
          startDate: d.admissionDate,
          discount: d.discount,
        });
        await activateStudent(tx, student.id, d.admissionDate);
      }
      return student.id;
    });
  } catch (err) {
    return errorState(err, "Could not save the student. Please try again.", formData, parentFields);
  }

  revalidatePath("/admin/students");
  redirect(`/admin/students/${studentId}`);
}

const studentCode = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z
    .string()
    .trim()
    .max(30, "Too long")
    .regex(/^[A-Za-z0-9][A-Za-z0-9/-]*$/, "Use letters, numbers, - and / only")
    // The next automatic ID is worked out from these, so the end must stay a number.
    .refine((v) => !/^STU-\d{4}-/.test(v) || /^STU-\d{4}-\d+$/.test(v), "IDs starting STU-year- must end in a number")
    .optional(),
);

const updateStudentSchema = z.object({
  studentId: uuid,
  name: z.string().trim().min(2, "Enter the student's name").max(100),
  phone: phoneSchema,
  email: optionalEmail,
  mode: z.preprocess((v) => (v === "" ? undefined : v), classMode.optional()),
  branchId: optionalUuid,
  studentCode,
  dateOfBirth: optionalDate,
  admissionDate: optionalDate,
  gender: optionalText,
  college: optionalText,
  qualification: optionalText,
  address: optionalText,
  city: optionalText,
  pincode: optionalPincode,
  notes: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(2000).optional()),
});

export async function updateStudent(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("studentId"));
  if (!id.success || !(await hasStudentAccess(admin, id.data))) return { ok: false, message: "Student not found." };
  const parsed = updateStudentSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const d = parsed.data;

  const [current] = await db.select().from(s.students).where(eq(s.students.id, d.studentId)).limit(1);
  if (!current) return { ok: false, message: "Student not found." };

  if (d.dateOfBirth && d.dateOfBirth > todayIST()) {
    return failure(formData, "The date of birth can't be in the future.", { dateOfBirth: ["Can't be in the future"] });
  }
  if (current.status === "active" && !d.admissionDate) {
    return failure(formData, "An admitted student needs an admission date.", { admissionDate: ["Required for an admitted student"] });
  }
  if (current.studentCode && !d.studentCode) {
    return failure(formData, "A student ID can be changed but not removed.", { studentCode: ["Enter the student ID"] });
  }
  if (d.studentCode && d.studentCode !== current.studentCode) {
    const [taken] = await db
      .select({ id: s.students.id })
      .from(s.students)
      .where(and(eq(s.students.studentCode, d.studentCode), ne(s.students.id, d.studentId)))
      .limit(1);
    if (taken) return failure(formData, "This student ID belongs to another student.", { studentCode: ["Already in use"] });
  }

  // Moving a student between branches is for super admins only.
  const branchId = admin.role === "branch_admin" ? current.branchId : (d.branchId ?? null);
  if (branchId && branchId !== current.branchId) {
    const [branch] = await db.select({ id: s.branches.id }).from(s.branches).where(eq(s.branches.id, branchId)).limit(1);
    if (!branch) return failure(formData, "Choose a branch.", { branchId: ["Choose a branch"] });
  }

  let files: Awaited<ReturnType<typeof storeStudentFiles>>;
  try {
    await assertLoginFree(db, { phone: d.phone, email: d.email, exceptUserId: current.userId });
    files = await storeStudentFiles(formData, current, admin.id);
  } catch (err) {
    return errorState(err, "Could not save the student. Please try again.", formData);
  }

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(s.users)
        .set({ name: d.name, phone: d.phone, email: d.email ?? null, branchId })
        .where(eq(s.users.id, current.userId));
      await tx
        .update(s.students)
        .set({
          branchId,
          mode: d.mode ?? null,
          studentCode: d.studentCode ?? null,
          dateOfBirth: d.dateOfBirth ?? null,
          admissionDate: d.admissionDate ?? null,
          gender: d.gender ?? null,
          college: d.college ?? null,
          qualification: d.qualification ?? null,
          address: d.address ?? null,
          city: d.city ?? null,
          pincode: d.pincode ?? null,
          notes: d.notes ?? null,
          ...files.changes,
        })
        .where(eq(s.students.id, d.studentId));
    });
  } catch (err) {
    await Promise.all(files.added.map((url) => deleteUpload(url)));
    return errorState(err, "Could not save the student. Please try again.", formData);
  }
  await Promise.all(files.replaced.map((url) => deleteUpload(url)));

  revalidatePath("/admin/students");
  redirect(`/admin/students/${d.studentId}`);
}

// True when the student has records that must be kept. Unpaid dues and demo classes
// don't count, so a wrongly added student can go along with what was created for them.
async function hasKeptRecords(tx: Tx, studentId: string) {
  const [counts] = await tx
    .select({
      payments: sql<number>`(select count(*)::int from ${s.feeDues} d where d.student_id = ${studentId} and (d.status = 'paid' or d.receipt_no is not null))`,
      attendance: sql<number>`(select count(*)::int from ${s.attendance} a where a.student_id = ${studentId})`,
      marks: sql<number>`(select count(*)::int from ${s.testMarks} m where m.student_id = ${studentId})`,
      placements: sql<number>`(select count(*)::int from ${s.placements} p where p.student_id = ${studentId})`,
      books: sql<number>`(select count(*)::int from ${s.bookIssues} b where b.student_id = ${studentId})`,
    })
    .from(s.students)
    .where(eq(s.students.id, studentId));
  return Object.values(counts).some(Boolean);
}

export async function deleteStudent(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("studentId"));
  if (!id.success || !(await hasStudentAccess(admin, id.data))) return { ok: false, message: "Student not found." };
  const studentId = id.data;

  let stored: Array<string | null> = [];
  try {
    await db.transaction(async (tx) => {
      const [student] = await tx.select().from(s.students).where(eq(s.students.id, studentId)).for("update").limit(1);
      if (!student) throw new StudentError("Student not found.");
      if (await hasKeptRecords(tx, studentId)) {
        throw new StudentError("This student has payments, attendance, marks or other records, so they can't be deleted. Mark them dropped and disable their login instead.");
      }
      const parents = await tx.select({ id: s.studentParents.parentId }).from(s.studentParents).where(eq(s.studentParents.studentId, studentId));
      for (const parent of parents) await unlinkParent(tx, studentId, parent.id);
      // Everything else hangs off the login and goes with it.
      await tx.delete(s.users).where(eq(s.users.id, student.userId));
      stored = [student.photoUrl, student.resumeUrl];
    });
  } catch (err) {
    return errorState(err, "Could not delete the student. Please try again.");
  }
  await Promise.all(stored.map((url) => deleteUpload(url)));

  revalidatePath("/admin/students");
  redirect("/admin/students");
}

const statusSchema = z.object({
  studentId: uuid,
  status: z.enum(["active", "completed", "dropped"]),
});

export async function setStudentStatus(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = statusSchema.safeParse(formFields(formData));
  if (!parsed.success || !(await hasStudentAccess(admin, parsed.data.studentId))) return { ok: false, message: "Student not found." };
  const { studentId, status } = parsed.data;

  const fullBatches: string[] = [];
  try {
    await db.transaction(async (tx) => {
      const [student] = await tx.select({ status: s.students.status }).from(s.students).where(eq(s.students.id, studentId)).for("update").limit(1);
      if (!student) throw new StudentError("Student not found.");

      if (status === "active") {
        // Bringing someone back restores the batches they left when they were marked.
        if (student.status === "dropped" || student.status === "completed") {
          const left = await tx
            .select({ id: s.enrollments.id, batchId: s.batches.id, name: s.batches.name, capacity: s.batches.capacity })
            .from(s.enrollments)
            .innerJoin(s.batches, eq(s.batches.id, s.enrollments.batchId))
            .where(and(eq(s.enrollments.studentId, studentId), eq(s.enrollments.status, student.status), eq(s.batches.isActive, true)))
            .for("update", { of: s.batches });
          for (const row of left) {
            if (row.capacity !== null && (await seatsTaken(tx, row.batchId)) >= row.capacity) fullBatches.push(row.name);
            else await tx.update(s.enrollments).set({ status: "active" }).where(eq(s.enrollments.id, row.id));
          }
        }
        if (!(await activeBatchCount(tx, studentId))) {
          throw new StudentError(
            fullBatches.length
              ? `${fullBatches.join(", ")} is full, so this student can't return there. Enroll them in another batch below.`
              : "This student has no open batch to return to. Enroll them in a batch below.",
          );
        }
        await activateStudent(tx, studentId, todayIST());
        return;
      }

      if (status === "completed" && student.status !== "active") {
        throw new StudentError("Only an admitted student can complete a course.");
      }
      // Leaving takes them off attendance lists and out of batch counts.
      await tx
        .update(s.enrollments)
        .set({ status })
        .where(and(eq(s.enrollments.studentId, studentId), eq(s.enrollments.status, "active")));
      await tx.update(s.students).set({ status }).where(eq(s.students.id, studentId));
    });
  } catch (err) {
    return errorState(err, "Could not change the status. Please try again.");
  }
  refresh();
  if (fullBatches.length) return { ok: true, message: `Reactivated. ${fullBatches.join(", ")} is full, so they were not put back there.` };
  return { ok: true };
}

async function seatsTaken(tx: Tx, batchId: string) {
  const [{ n }] = await tx
    .select({ n: count() })
    .from(s.enrollments)
    .where(and(eq(s.enrollments.batchId, batchId), eq(s.enrollments.status, "active")));
  return n;
}

async function activeBatchCount(tx: Tx, studentId: string) {
  const [{ n }] = await tx
    .select({ n: count() })
    .from(s.enrollments)
    .where(and(eq(s.enrollments.studentId, studentId), eq(s.enrollments.status, "active")));
  return n;
}

// An admitted student always has a batch, so losing the last one reopens their admission.
async function reopenIfNoBatch(tx: Tx, studentId: string) {
  if (await activeBatchCount(tx, studentId)) return;
  await tx
    .update(s.students)
    .set({ status: "admission_pending" })
    .where(and(eq(s.students.id, studentId), eq(s.students.status, "active")));
}

const removeFromBatchSchema = z.object({ studentId: uuid, enrollmentId: uuid });

// The enrollment row goes, so Reactivate won't bring back a batch the student was taken
// out of. Attendance and marks stay, and fee dues stay on the student.
export async function removeFromBatch(formData: FormData) {
  const admin = await requireAdmin();
  const { studentId, enrollmentId } = removeFromBatchSchema.parse(formFields(formData));
  await assertStudentAccess(admin, studentId);
  await db.transaction(async (tx) => {
    // Remove is for mistakes. Anything paid stays tied to its batch, so the page only offers
    // this when nothing was paid. Unpaid dues go too, so enrolling again can't add them twice.
    const owned = and(eq(s.feeDues.enrollmentId, enrollmentId), eq(s.feeDues.studentId, studentId));
    const [paid] = await tx
      .select({ id: s.feeDues.id })
      .from(s.feeDues)
      .where(and(owned, or(eq(s.feeDues.status, "paid"), isNotNull(s.feeDues.receiptNo))))
      .limit(1);
    if (paid) return;
    await tx.delete(s.feeDues).where(owned);
    const removed = await tx
      .delete(s.enrollments)
      .where(and(eq(s.enrollments.id, enrollmentId), eq(s.enrollments.studentId, studentId)))
      .returning({ id: s.enrollments.id });
    if (removed.length) await reopenIfNoBatch(tx, studentId);
  });
  refresh();
}

const moveBatchSchema = z.object({
  studentId: uuid,
  enrollmentId: uuid,
  batchId: z.uuid("Choose a batch"),
  startDate: z.iso.date("Choose the start date"),
  updateMode: checkbox,
});

export async function moveToBatch(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const studentId = uuid.safeParse(formData.get("studentId"));
  if (!studentId.success || !(await hasStudentAccess(admin, studentId.data))) return { ok: false, message: "Student not found." };
  const parsed = moveBatchSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const d = parsed.data;

  try {
    await db.transaction(async (tx) => {
      const [from] = await tx
        .select({ id: s.enrollments.id, batchId: s.enrollments.batchId, courseId: s.batches.courseId })
        .from(s.enrollments)
        .innerJoin(s.batches, eq(s.batches.id, s.enrollments.batchId))
        .where(and(eq(s.enrollments.id, d.enrollmentId), eq(s.enrollments.studentId, d.studentId), eq(s.enrollments.status, "active")))
        .for("update", { of: s.enrollments })
        .limit(1);
      if (!from) throw new StudentError("This student is no longer in that batch.");
      if (from.batchId === d.batchId) throw new StudentError("The student is already in this batch.", "batchId");

      const target = await findBatch(tx, admin, d.batchId);
      if (!target) throw new StudentError("Choose an open batch from your branch.", "batchId");
      const [already] = await tx
        .select({ id: s.enrollments.id })
        .from(s.enrollments)
        .where(and(eq(s.enrollments.studentId, d.studentId), eq(s.enrollments.batchId, d.batchId), eq(s.enrollments.status, "active")))
        .limit(1);
      if (already) throw new StudentError("The student is already in this batch.", "batchId");

      await enrollWithPlan(tx, { studentId: d.studentId, batchId: d.batchId, startDate: d.startDate });
      // Within a course the fees carry over to the new batch.
      if (from.courseId === target.courseId) {
        const [to] = await tx
          .select({ id: s.enrollments.id })
          .from(s.enrollments)
          .where(and(eq(s.enrollments.studentId, d.studentId), eq(s.enrollments.batchId, d.batchId)))
          .limit(1);
        await tx.update(s.feeDues).set({ enrollmentId: to.id }).where(eq(s.feeDues.enrollmentId, from.id));
      }
      await tx.delete(s.enrollments).where(eq(s.enrollments.id, from.id));
      if (d.updateMode) await tx.update(s.students).set({ mode: target.mode }).where(eq(s.students.id, d.studentId));
    });
  } catch (err) {
    return errorState(err, "Could not move the student. Please try again.", formData);
  }
  refresh();
  return { ok: true, message: "Student moved to the new batch. Their fee dues were not changed." };
}

const classModeSchema = z.object({ studentId: uuid, mode: classMode });

export async function setClassMode(formData: FormData) {
  const admin = await requireAdmin();
  const { studentId, mode } = classModeSchema.parse(formFields(formData));
  await assertStudentAccess(admin, studentId);
  await db.update(s.students).set({ mode }).where(eq(s.students.id, studentId));
  refresh();
}

// ---------------------------------------------------------------- parents

const addParentSchema = z.object({
  studentId: uuid,
  name: z.string().trim().min(2, "Enter the parent's name").max(100),
  relation: z.string().trim().min(2, "e.g. Father, Mother, Guardian").max(50),
  phone: phoneSchema,
  email: optionalEmail,
  createLogin: checkbox,
  password: z.string().optional(),
});

export async function addParent(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const studentId = uuid.safeParse(formData.get("studentId"));
  if (!studentId.success || !(await hasStudentAccess(admin, studentId.data))) return { ok: false, message: "Student not found." };
  const parsed = addParentSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const d = parsed.data;
  if (d.createLogin && (d.password ?? "").length < 8) {
    return failure(formData, "Set a password of at least 8 characters for the parent login.", { password: ["At least 8 characters"] });
  }

  let result: Awaited<ReturnType<typeof linkParent>>;
  try {
    result = await db.transaction((tx) =>
      linkParent(tx, {
        studentId: d.studentId,
        name: d.name,
        phone: d.phone,
        email: d.email,
        relation: d.relation,
        password: d.createLogin ? d.password : undefined,
        branchId: branchScope(admin),
      }),
    );
  } catch (err) {
    return errorState(err, "Could not save the parent. Please try again.", formData);
  }
  refresh();
  if (!result.verified) {
    return { ok: true, message: `This mobile belongs to ${result.storedName}, who has a child in another branch. A super admin must confirm this link.` };
  }
  if (d.createLogin && !result.loginCreated) {
    return { ok: true, message: "Parent saved. They already have a login, so their password was not changed. Use Reset password to change it." };
  }
  if (result.loginCreated) return { ok: true, message: result.reused ? `Linked to ${result.storedName}, already on record for this mobile number, and gave them a login.` : "Parent added with a login." };
  return { ok: true, message: result.reused ? `Linked to ${result.storedName}, already on record for this mobile number. Their details were not changed.` : "Parent added." };
}

const updateParentSchema = addParentSchema.extend({ parentId: uuid });

export async function updateParent(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const studentId = uuid.safeParse(formData.get("studentId"));
  if (!studentId.success || !(await hasStudentAccess(admin, studentId.data))) return { ok: false, message: "Student not found." };
  const parsed = updateParentSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const d = parsed.data;
  if (d.createLogin && (d.password ?? "").length < 8) {
    return failure(formData, "Set a password of at least 8 characters for the parent login.", { password: ["At least 8 characters"] });
  }

  try {
    await db.transaction(async (tx) => {
      const [parent] = await tx
        .select({ parent: s.parents })
        .from(s.studentParents)
        .innerJoin(s.parents, eq(s.parents.id, s.studentParents.parentId))
        .where(and(eq(s.studentParents.studentId, d.studentId), eq(s.studentParents.parentId, d.parentId)))
        .limit(1);
      if (!parent) throw new StudentError("This parent is no longer linked to the student.");
      if ((await parentsInOtherBranches([d.parentId], branchScope(admin), tx)).has(d.parentId)) {
        throw new StudentError("This parent has a child in another branch, so only a super admin can change their details.");
      }

      if (d.phone !== parent.parent.phone) {
        const other = await findParentByPhone(tx, d.phone);
        if (other) throw new StudentError("This mobile number belongs to another parent on record. Remove this parent and add that number instead.", "phone");
      }
      const details = { name: d.name, phone: d.phone, email: d.email ?? null };
      await saveParentDetails(tx, parent.parent, details);
      await tx
        .update(s.studentParents)
        .set({ relation: d.relation })
        .where(and(eq(s.studentParents.studentId, d.studentId), eq(s.studentParents.parentId, d.parentId)));
      if (d.createLogin && !parent.parent.userId) await giveParentLogin(tx, { id: d.parentId, ...details }, d.password!);
    });
  } catch (err) {
    return errorState(err, "Could not save the parent. Please try again.", formData);
  }
  refresh();
  return { ok: true, message: "Parent details saved." };
}

const parentLinkSchema = z.object({ studentId: uuid, parentId: uuid });

export async function removeParent(formData: FormData) {
  const admin = await requireAdmin();
  const { studentId, parentId } = parentLinkSchema.parse(formFields(formData));
  await assertStudentAccess(admin, studentId);
  await db.transaction((tx) => unlinkParent(tx, studentId, parentId));
  refresh();
}

// Lets a family see a student who typed in a mobile number already on record.
export async function confirmParent(formData: FormData) {
  const admin = await requireAdmin();
  const { studentId, parentId } = parentLinkSchema.parse(formFields(formData));
  await assertStudentAccess(admin, studentId);
  // The page shows a note instead of the button for these parents.
  if ((await parentsInOtherBranches([parentId], branchScope(admin))).has(parentId)) return;
  await db
    .update(s.studentParents)
    .set({ verified: true })
    .where(and(eq(s.studentParents.studentId, studentId), eq(s.studentParents.parentId, parentId)));
  refresh();
}
