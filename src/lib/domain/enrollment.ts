import "server-only";
import { and, count, eq } from "drizzle-orm";
import { schema as s } from "@/db";
import { addMonths, nextStudentCode, shareDiscount, splitAmount, type Tx } from "@/lib/domain/codes";
import { formatINR } from "@/lib/format";

// Thrown for anything the admin can fix. The message is safe to show on screen.
export class EnrollError extends Error {}

type PlannedDue = { title: string; amount: number; dueDate: string };
type ScheduledDue = { title?: string; amount: number; dueDate: string };

// Turns a fee plan into dues, one a month from the start date.
function duesFromPlan(plan: typeof s.feePlans.$inferSelect, label: string, startDate: string): PlannedDue[] {
  if (plan.totalAmount <= 0) return [];
  const count = plan.type === "one_time" ? 1 : Math.max(plan.instalmentCount, 1);
  const advance = plan.type === "advance" ? Math.min(plan.advanceAmount, plan.totalAmount) : 0;

  // The advance comes first and the rest is split across the remaining parts.
  if (advance > 0 && advance < plan.totalAmount) {
    const rest = splitAmount(plan.totalAmount - advance, Math.max(count - 1, 1));
    return [
      { title: `${label} – Advance`, amount: advance, dueDate: startDate },
      ...rest.map((amount, i) => ({
        title: rest.length === 1 ? `${label} – Balance` : `${label} – Balance ${i + 1} of ${rest.length}`,
        amount,
        dueDate: addMonths(startDate, i + 1),
      })),
    ];
  }

  // An advance of the whole fee leaves nothing to split, so it is a single due.
  const parts = splitAmount(plan.totalAmount, advance ? 1 : count);
  const partName = plan.type === "monthly" ? "Month" : "Instalment";
  return parts.map((amount, i) => ({
    title: parts.length === 1 ? `${label} – ${plan.name}` : `${label} – ${partName} ${i + 1} of ${parts.length}`,
    amount,
    dueDate: addMonths(startDate, i),
  }));
}

function duesFromSchedule(schedule: ScheduledDue[], label: string): PlannedDue[] {
  const bad = schedule.some((d) => !Number.isInteger(d.amount) || d.amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(d.dueDate));
  if (bad) throw new EnrollError("Every part of the schedule needs an amount in whole rupees and a due date.");
  return schedule.map((d, i) => ({
    title: d.title?.trim() || (schedule.length === 1 ? `${label} – Course fee` : `${label} – Part ${i + 1} of ${schedule.length}`),
    amount: d.amount,
    dueDate: d.dueDate,
  }));
}

// Works out the dues to create. A custom schedule replaces the plan's own split.
async function planDues(
  tx: Tx,
  courseId: string,
  opts: { feePlanId?: string; startDate: string; schedule?: ScheduledDue[] },
) {
  const [course] = await tx.select({ code: s.courses.code, name: s.courses.name }).from(s.courses).where(eq(s.courses.id, courseId));
  const label = course.code ?? course.name;
  const scheduled = opts.schedule?.length ? duesFromSchedule(opts.schedule, label) : null;
  if (!opts.feePlanId) return scheduled ?? [];

  const [plan] = await tx.select().from(s.feePlans).where(eq(s.feePlans.id, opts.feePlanId)).limit(1);
  if (!plan || plan.courseId !== courseId) throw new EnrollError("That fee plan doesn't belong to this batch's course.");
  if (!plan.isActive) throw new EnrollError(`The fee plan "${plan.name}" is switched off. Choose another plan.`);
  if (!scheduled) return duesFromPlan(plan, label, opts.startDate);

  const total = scheduled.reduce((a, d) => a + d.amount, 0);
  if (total !== plan.totalAmount) {
    throw new EnrollError(
      `The schedule adds up to ${formatINR(total)}, but "${plan.name}" is ${formatINR(plan.totalAmount)}. Use the discount box to reduce the fee.`,
    );
  }
  return scheduled;
}

// Creates an enrollment and, when a fee plan or a custom schedule is given, its fee dues.
// Returns how many dues were created. Throws EnrollError with a message safe to show.
export async function enrollWithPlan(
  tx: Tx,
  opts: {
    studentId: string;
    batchId: string;
    feePlanId?: string;
    startDate: string;
    // Rupees off the whole fee, shared across the dues.
    discount?: number;
    schedule?: ScheduledDue[];
  },
): Promise<{ created: number }> {
  // Locking the batch makes enrolments in it take turns, so two people can't both
  // take the last seat or both create the dues.
  const [batch] = await tx.select().from(s.batches).where(eq(s.batches.id, opts.batchId)).for("update").limit(1);
  if (!batch) throw new EnrollError("That batch no longer exists.");
  if (!batch.isActive) throw new EnrollError(`${batch.name} is closed, so students can't join it.`);

  const [student] = await tx.select({ id: s.students.id }).from(s.students).where(eq(s.students.id, opts.studentId)).limit(1);
  if (!student) throw new EnrollError("Student not found.");

  const [existing] = await tx
    .select({ id: s.enrollments.id, status: s.enrollments.status })
    .from(s.enrollments)
    .where(and(eq(s.enrollments.studentId, opts.studentId), eq(s.enrollments.batchId, batch.id)))
    .limit(1);

  const wantsDues = Boolean(opts.feePlanId || opts.schedule?.length);
  if (existing?.status === "active" && !wantsDues) throw new EnrollError(`This student is already in ${batch.name}.`);

  if (existing && wantsDues) {
    const [due] = await tx.select({ id: s.feeDues.id }).from(s.feeDues).where(eq(s.feeDues.enrollmentId, existing.id)).limit(1);
    if (due) {
      throw new EnrollError(
        `This student already has fee dues for ${batch.name}, so a second set was not added. Choose No fee plan, or edit the existing dues.`,
      );
    }
  }

  if (existing?.status !== "active" && batch.capacity !== null) {
    const [{ taken }] = await tx
      .select({ taken: count() })
      .from(s.enrollments)
      .where(and(eq(s.enrollments.batchId, batch.id), eq(s.enrollments.status, "active")));
    if (taken >= batch.capacity) throw new EnrollError(`${batch.name} is full: ${taken} of ${batch.capacity} seats are taken.`);
  }

  const discount = opts.discount ?? 0;
  if (!Number.isInteger(discount) || discount < 0) throw new EnrollError("Enter the discount in whole rupees.");
  if (discount && !wantsDues) throw new EnrollError("Choose a fee plan or add a schedule to give a discount.");

  const dues = await planDues(tx, batch.courseId, opts);
  const total = dues.reduce((a, d) => a + d.amount, 0);
  if (discount > total) throw new EnrollError(`The discount can't be more than the total fee of ${formatINR(total)}.`);

  const [enrollment] = await tx
    .insert(s.enrollments)
    .values({ studentId: opts.studentId, batchId: batch.id, enrolledOn: opts.startDate })
    .onConflictDoUpdate({
      target: [s.enrollments.studentId, s.enrollments.batchId],
      set: { status: "active" },
    })
    .returning({ id: s.enrollments.id });

  if (dues.length) {
    const shares = shareDiscount(dues.map((d) => d.amount), discount);
    await tx.insert(s.feeDues).values(
      dues.map((d, i) => ({ ...d, studentId: opts.studentId, enrollmentId: enrollment.id, discount: shares[i] })),
    );
  }
  return { created: dues.length };
}

export async function activateStudent(tx: Tx, studentId: string, admissionDate: string) {
  const [student] = await tx.select().from(s.students).where(eq(s.students.id, studentId)).limit(1);
  if (!student) throw new Error("Student not found");
  await tx
    .update(s.students)
    .set({
      status: "active",
      onboardingStep: "done",
      studentCode: student.studentCode ?? (await nextStudentCode(tx)),
      admissionDate: student.admissionDate ?? admissionDate,
    })
    .where(eq(s.students.id, studentId));
}
