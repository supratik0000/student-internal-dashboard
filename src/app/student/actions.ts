"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, count, eq, gte, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { addMonths } from "@/lib/domain/codes";
import { deleteUpload } from "@/lib/files";
import { todayIST } from "@/lib/format";
import { DEFAULT_DEMO_SEATS, DEFAULT_DEMO_SLOTS, WEEKDAYS } from "@/lib/constants";
import {
  canBookDemo,
  EARLY_STATUSES,
  errorState,
  findParentByPhone,
  isEarlyStatus,
  optionalPincode,
  requireStudent,
  signupStep,
  storeStudentFiles,
  StudentError,
  syncDemoStatus,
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
  submittedValues,
  type FormState,
} from "@/lib/validation";

// ---------------------------------------------------------------- onboarding

export async function chooseMode(formData: FormData) {
  const { student } = await requireStudent();
  const mode = z.enum(["offline", "online"]).parse(formData.get("mode"));
  const finished = student.onboardingStep === "done";
  // Once a student has asked to join, the mode is changed by the centre.
  if (finished && student.mode && !isEarlyStatus(student.status)) return;
  await db
    .update(s.students)
    .set({ mode, onboardingStep: finished ? "done" : "choose_demo" })
    .where(eq(s.students.id, student.id));
  refresh();
}

export async function skipDemo() {
  const { student } = await requireStudent();
  if (signupStep(student) !== "choose_demo") return;
  await db.update(s.students).set({ onboardingStep: "profile" }).where(eq(s.students.id, student.id));
  refresh();
}

export async function backToMode() {
  const { student } = await requireStudent();
  if (signupStep(student) !== "choose_demo") return;
  await db.update(s.students).set({ onboardingStep: "choose_mode" }).where(eq(s.students.id, student.id));
  refresh();
}

const bookDemoSchema = z.object({
  courseId: z.uuid("Choose a course"),
  date: z.iso.date("Choose a date"),
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time"),
});

export async function bookDemo(_prev: FormState, formData: FormData): Promise<FormState> {
  const { student } = await requireStudent();
  const mode = student.mode;
  if (!mode || signupStep(student) === "choose_mode") {
    return { ok: false, message: "Choose offline or online classes first.", values: submittedValues(formData) };
  }
  const parsed = bookDemoSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { courseId, date, slot } = parsed.data;

  const [rules] = await db
    .select({ slots: s.centres.demoSlots, closedDays: s.centres.demoClosedDays, seats: s.centres.demoSeats })
    .from(s.centres)
    .limit(1);
  const slots = rules?.slots.length ? rules.slots : DEFAULT_DEMO_SLOTS;
  if (!slots.includes(slot)) {
    return { ok: false, message: "Choose one of the times shown.", errors: { slot: ["Choose a time"] }, values: submittedValues(formData) };
  }
  const weekday = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
  if (rules?.closedDays.includes(weekday)) {
    return { ok: false, message: `There are no demo classes on ${weekday}. Pick another day.`, errors: { date: ["Closed that day"] }, values: submittedValues(formData) };
  }

  const today = todayIST();
  if (date < today) {
    return { ok: false, message: "Pick today or a later date.", errors: { date: ["Date is in the past"] }, values: submittedValues(formData) };
  }
  if (date > addMonths(today, 1)) {
    return { ok: false, message: "Pick a date within the next month.", errors: { date: ["Too far ahead"] }, values: submittedValues(formData) };
  }
  const scheduledAt = new Date(`${date}T${slot}:00+05:30`);
  if (scheduledAt.getTime() < Date.now() + 60 * 60 * 1000) {
    return { ok: false, message: "That time is too soon. Pick a slot at least an hour from now.", errors: { slot: ["Too soon"] }, values: submittedValues(formData) };
  }

  const [course] = await db
    .select({ id: s.courses.id })
    .from(s.courses)
    .where(and(eq(s.courses.id, courseId), eq(s.courses.isActive, true)))
    .limit(1);
  if (!course) return { ok: false, message: "Choose a course.", errors: { courseId: ["Choose a course"] }, values: submittedValues(formData) };

  // Attach the demo to a matching batch so it gets a teacher, branch and Meet link.
  // A batch with a Meet link comes first, then one in the student's own branch.
  const [batch] = await db
    .select()
    .from(s.batches)
    .where(and(eq(s.batches.courseId, courseId), eq(s.batches.mode, mode), eq(s.batches.isActive, true)))
    .orderBy(
      sql`coalesce(${s.batches.meetLink}, '') = ''`,
      sql`${s.batches.branchId} is distinct from ${student.branchId}`,
      asc(s.batches.createdAt),
    )
    .limit(1);

  try {
    await db.transaction(async (tx) => {
      // The lock on the student stops a double click from booking twice.
      const [current] = await tx.select({ status: s.students.status }).from(s.students).where(eq(s.students.id, student.id)).for("update").limit(1);
      const [{ batches }] = await tx
        .select({ batches: count() })
        .from(s.enrollments)
        .where(and(eq(s.enrollments.studentId, student.id), eq(s.enrollments.status, "active")));
      if (!canBookDemo(current.status, batches)) {
        throw new StudentError("Demo classes are for students who haven't joined a batch yet.");
      }

      const [open] = await tx
        .select({ id: s.demoClasses.id })
        .from(s.demoClasses)
        .where(
          and(
            eq(s.demoClasses.studentId, student.id),
            eq(s.demoClasses.status, "booked"),
            gte(s.demoClasses.scheduledAt, new Date(Date.now() - 2 * 60 * 60 * 1000)),
          ),
        )
        .limit(1);
      if (open) throw new StudentError("You already have a demo class booked. Cancel it first if you want another time.");

      // Students booking the same slot take turns, so the last place can't go twice.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`demo:${courseId}:${mode}:${scheduledAt.toISOString()}`}))`);
      const [{ taken }] = await tx
        .select({ taken: count() })
        .from(s.demoClasses)
        .where(
          and(
            eq(s.demoClasses.courseId, courseId),
            eq(s.demoClasses.mode, mode),
            eq(s.demoClasses.scheduledAt, scheduledAt),
            eq(s.demoClasses.status, "booked"),
          ),
        );
      if (taken >= (rules?.seats ?? DEFAULT_DEMO_SEATS)) throw new StudentError("That time is full. Please pick another.", "slot");

      await tx.insert(s.demoClasses).values({
        studentId: student.id,
        courseId,
        batchId: batch?.id ?? null,
        branchId: mode === "offline" ? (batch?.branchId ?? student.branchId) : null,
        teacherId: batch?.teacherId ?? null,
        mode,
        scheduledAt,
        meetLink: mode === "online" ? (batch?.meetLink ?? null) : null,
      });
      if (student.onboardingStep !== "done") {
        await tx.update(s.students).set({ onboardingStep: "profile" }).where(eq(s.students.id, student.id));
      }
      await syncDemoStatus(tx, student.id);
    });
  } catch (err) {
    return errorState(err, "Could not book the demo class. Please try again.", formData);
  }

  if (student.onboardingStep === "done") redirect("/student");
  refresh();
  return { ok: true, message: "Your demo class is booked." };
}

export async function cancelDemo(formData: FormData) {
  const { student } = await requireStudent();
  const demoId = z.uuid().parse(formData.get("demoId"));
  await db.transaction(async (tx) => {
    const cancelled = await tx
      .update(s.demoClasses)
      .set({ status: "cancelled" })
      .where(and(eq(s.demoClasses.id, demoId), eq(s.demoClasses.studentId, student.id), eq(s.demoClasses.status, "booked")))
      .returning({ id: s.demoClasses.id });
    if (cancelled.length) await syncDemoStatus(tx, student.id);
  });
  refresh();
}

// ---------------------------------------------------------------- profile

const profileSchema = z.object({
  email: optionalEmail,
  dateOfBirth: optionalDate,
  gender: optionalText,
  college: optionalText,
  qualification: optionalText,
  address: optionalText,
  city: optionalText,
  pincode: optionalPincode,
  parentName: optionalText,
  parentRelation: optionalText,
  parentPhone: z.preprocess((v) => (v === "" ? undefined : v), phoneSchema.optional()),
  parentEmail: optionalEmail,
  wantedCourseId: optionalUuid,
  intent: z.enum(["save", "admission"]).default("save"),
});

// The id, if it is a course still open to join.
async function openCourseId(id: string | undefined) {
  if (!id) return null;
  const [course] = await db
    .select({ id: s.courses.id })
    .from(s.courses)
    .where(and(eq(s.courses.id, id), eq(s.courses.isActive, true)))
    .limit(1);
  return course?.id ?? null;
}

export async function saveProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, student } = await requireStudent();
  // The profile is the last sign-up step, so it can't be used to jump past the others.
  const step = signupStep(student);
  if (step === "choose_mode" || step === "choose_demo") redirect("/student/onboarding");

  const parsed = profileSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { email, parentName, parentRelation, parentPhone, parentEmail, wantedCourseId, intent, ...profile } = parsed.data;

  if (parentName && !parentPhone) {
    return { ok: false, message: "Add your parent's mobile number.", errors: { parentPhone: ["Required with parent name"] }, values: submittedValues(formData) };
  }
  if (parentPhone && !parentName) {
    return { ok: false, message: "Add your parent's name.", errors: { parentName: ["Required with parent mobile"] }, values: submittedValues(formData) };
  }
  if (profile.dateOfBirth && profile.dateOfBirth > todayIST()) {
    return { ok: false, message: "Your date of birth can't be in the future.", errors: { dateOfBirth: ["Can't be in the future"] }, values: submittedValues(formData) };
  }
  if (email) {
    const [taken] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.email, email)).limit(1);
    if (taken && taken.id !== user.id) {
      return { ok: false, message: "This email is used by another account.", errors: { email: ["Already in use"] }, values: submittedValues(formData) };
    }
  }

  const wantedCourse = await openCourseId(wantedCourseId);
  const requesting = intent === "admission" && isEarlyStatus(student.status);
  if (requesting && !wantedCourse) {
    return { ok: false, message: "Choose the course you want to join.", errors: { wantedCourseId: ["Choose a course"] }, values: submittedValues(formData) };
  }

  const wasOnboarding = student.onboardingStep !== "done";
  try {
    await db.transaction(async (tx) => {
      await tx.update(s.users).set({ email: email ?? null }).where(eq(s.users.id, user.id));
      await tx
        .update(s.students)
        .set({
          dateOfBirth: profile.dateOfBirth ?? null,
          gender: profile.gender ?? null,
          college: profile.college ?? null,
          qualification: profile.qualification ?? null,
          address: profile.address ?? null,
          city: profile.city ?? null,
          pincode: profile.pincode ?? null,
          onboardingStep: "done",
          ...(wantedCourse ? { wantedCourseId: wantedCourse } : {}),
          ...(requesting ? { status: "admission_pending" as const } : {}),
        })
        .where(eq(s.students.id, student.id));

      if (parentName && parentPhone) {
        const linked = await tx.select({ id: s.studentParents.parentId }).from(s.studentParents).where(eq(s.studentParents.studentId, student.id)).limit(1);
        if (!linked.length) {
          const relation = parentRelation ?? "Parent";
          const existing = await findParentByPhone(tx, parentPhone);
          if (existing) {
            // This number may be another family's, so that family can't see this student,
            // and the stored details stay as they are, until an admin confirms the link.
            await tx.insert(s.studentParents).values({ studentId: student.id, parentId: existing.id, relation, verified: false });
          } else {
            const [parent] = await tx.insert(s.parents).values({ name: parentName, phone: parentPhone, email: parentEmail ?? null }).returning({ id: s.parents.id });
            await tx.insert(s.studentParents).values({ studentId: student.id, parentId: parent.id, relation });
          }
        }
      }
    });
  } catch (err) {
    return errorState(err, "Could not save your profile. Please try again.", formData);
  }

  if (wasOnboarding) redirect("/student");
  refresh();
  return { ok: true, message: intent === "admission" ? "Admission requested. The centre will contact you." : "Profile saved." };
}

export async function saveMyFiles(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, student } = await requireStudent();

  let files: Awaited<ReturnType<typeof storeStudentFiles>>;
  try {
    files = await storeStudentFiles(formData, student, user.id);
  } catch (err) {
    return errorState(err, "Could not save the file. Please try again.");
  }
  if (!Object.keys(files.changes).length) return { ok: false, message: "Choose a file first." };

  try {
    await db.update(s.students).set(files.changes).where(eq(s.students.id, student.id));
  } catch (err) {
    await Promise.all(files.added.map((url) => deleteUpload(url)));
    return errorState(err, "Could not save the file. Please try again.");
  }
  await Promise.all(files.replaced.map((url) => deleteUpload(url)));
  refresh();
  return { ok: true, message: "Saved." };
}

// Lets a student fix a wrong number. A link the centre relies on stays with the centre.
export async function removeMyParent(formData: FormData) {
  const { student } = await requireStudent();
  const parentId = z.uuid().parse(formData.get("parentId"));
  await db.transaction(async (tx) => {
    const [link] = await tx
      .select({ verified: s.studentParents.verified, userId: s.parents.userId })
      .from(s.studentParents)
      .innerJoin(s.parents, eq(s.parents.id, s.studentParents.parentId))
      .where(and(eq(s.studentParents.studentId, student.id), eq(s.studentParents.parentId, parentId)))
      .limit(1);
    if (!link) return;
    const notYetAdmitted = isEarlyStatus(student.status) || student.status === "admission_pending";
    if (link.verified && (link.userId || !notYetAdmitted)) return;
    await unlinkParent(tx, student.id, parentId);
  });
  refresh();
}

export async function requestAdmission(formData: FormData) {
  const { student } = await requireStudent();
  if (student.onboardingStep !== "done") return;
  const wanted = optionalUuid.safeParse(formData.get("wantedCourseId"));
  const wantedCourse = await openCourseId(wanted.data);
  if (!wantedCourse) return;
  await db
    .update(s.students)
    .set({ status: "admission_pending", wantedCourseId: wantedCourse })
    .where(and(eq(s.students.id, student.id), inArray(s.students.status, [...EARLY_STATUSES])));
  refresh();
}

const jobInterestSchema = z.object({ noticeId: z.uuid(), interested: z.enum(["yes", "no"]) });

// An admitted student says they want to apply for a company notice, or takes it back.
// The centre sees the list on the notice and helps them apply.
export async function setJobInterest(formData: FormData) {
  const { student } = await requireStudent();
  if (student.status !== "active" && student.status !== "completed") return;
  const parsed = jobInterestSchema.safeParse(formFields(formData));
  if (!parsed.success) return;
  const { noticeId, interested } = parsed.data;
  const mine = and(eq(s.jobApplications.noticeId, noticeId), eq(s.jobApplications.studentId, student.id));

  if (interested === "no") {
    await db.delete(s.jobApplications).where(mine);
  } else {
    const [notice] = await db
      .select({ type: s.jobNotices.type, status: s.jobNotices.status, lastDate: s.jobNotices.lastDate })
      .from(s.jobNotices)
      .where(eq(s.jobNotices.id, noticeId))
      .limit(1);
    const open = notice && notice.type === "private" && (notice.status === "upcoming" || notice.status === "live") && !(notice.lastDate && notice.lastDate < todayIST());
    if (!open) return;
    await db.insert(s.jobApplications).values({ noticeId, studentId: student.id }).onConflictDoNothing();
  }
  refresh();
}
