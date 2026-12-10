"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, isNull, ne, sql, type AnyColumn } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { branchScope, canAccessBranch } from "@/lib/access";
import { requireAdmin, requireUser, type CurrentUser } from "@/lib/auth";
import { countBatchRecords, countCourseRecords, getBatch, listTeachers } from "@/lib/queries";
import {
  fieldErrors,
  formFields,
  optionalDate,
  optionalText,
  optionalUuid,
  rupees,
  submittedValues,
  uuid,
  type FormState,
} from "@/lib/validation";
import { DAYS } from "./form-helpers";

// Courses, subjects and fee plans are shared by every branch, so only the super admin
// changes them. A branch admin manages the batches of their own branch.
const requireCatalogAdmin = () => requireUser(["super_admin"]);

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const sameName = (column: AnyColumn, name: string) => sql`lower(${column}) = lower(${name})`;

function refused(formData: FormData, message: string): FormState {
  return { ok: false, message, values: submittedValues(formData) };
}

function fieldRefused(formData: FormData, field: string, message: string): FormState {
  return { ok: false, message, errors: { [field]: [message] }, values: submittedValues(formData) };
}

const SAVE_FAILED = "That could not be saved. Please try again.";

// ---------------------------------------------------------------------------
// Courses
// ---------------------------------------------------------------------------

const courseFields = {
  name: z.string().trim().min(2, "Enter the course name").max(120, "Keep the name under 120 characters"),
  code: z.preprocess(blank, z.string().trim().max(10, "Use 10 characters or fewer").optional()),
  durationMonths: z.preprocess(blank, z.coerce.number().int("Whole months only").min(1, "At least 1 month").max(60, "Up to 60 months").optional()),
  totalFee: rupees,
  description: z.preprocess(blank, z.string().trim().max(2000, "Keep the description under 2,000 characters").optional()),
};

const newCourseSchema = z.object({ ...courseFields, subjects: optionalText });
const courseSchema = z.object({ ...courseFields, id: uuid });

async function courseNameTaken(name: string, exceptId?: string) {
  const [row] = await db
    .select({ id: s.courses.id })
    .from(s.courses)
    .where(and(sameName(s.courses.name, name), exceptId ? ne(s.courses.id, exceptId) : undefined))
    .limit(1);
  return Boolean(row);
}

function splitNames(text: string | undefined) {
  const names = (text ?? "").split(",").map((n) => n.trim()).filter(Boolean);
  return [...new Map(names.map((n) => [n.toLowerCase(), n])).values()];
}

export async function createCourse(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireCatalogAdmin();
  const parsed = newCourseSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { subjects, ...course } = parsed.data;

  if (await courseNameTaken(course.name)) return fieldRefused(formData, "name", "A course with this name already exists.");
  const [centre] = await db.select({ id: s.centres.id }).from(s.centres).limit(1);
  if (!centre) return refused(formData, "Set up the centre details in Settings first.");

  const names = splitNames(subjects);
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(s.courses)
        .values({ ...course, code: course.code?.toUpperCase(), centreId: centre.id })
        .returning({ id: s.courses.id });
      if (names.length) await tx.insert(s.subjects).values(names.map((name) => ({ courseId: row.id, name })));
      // A course with no fee yet gets no plan: enrolling on a zero plan would create a Rs 0 due.
      if (course.totalFee > 0) {
        await tx.insert(s.feePlans).values({ courseId: row.id, name: "One-time", type: "one_time", totalAmount: course.totalFee, instalmentCount: 1 });
      }
    });
  } catch {
    return refused(formData, SAVE_FAILED);
  }
  refresh();
  return {
    ok: true,
    message: course.totalFee > 0 ? "Course added with a one-time fee plan." : "Course added. Add a fee plan once the fee is decided.",
  };
}

export async function updateCourse(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireCatalogAdmin();
  const parsed = courseSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { id, ...course } = parsed.data;

  if (await courseNameTaken(course.name, id)) return fieldRefused(formData, "name", "A course with this name already exists.");
  try {
    const rows = await db
      .update(s.courses)
      .set({
        name: course.name,
        code: course.code?.toUpperCase() ?? null,
        description: course.description ?? null,
        durationMonths: course.durationMonths ?? null,
        totalFee: course.totalFee,
      })
      .where(eq(s.courses.id, id))
      .returning({ id: s.courses.id });
    if (!rows.length) return refused(formData, "This course no longer exists.");
  } catch {
    return refused(formData, SAVE_FAILED);
  }
  refresh();
  return { ok: true, message: "Course saved." };
}

const switchSchema = z.object({ id: uuid, active: z.enum(["true", "false"]).transform((v) => v === "true") });

export async function setCourseActive(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireCatalogAdmin();
  const parsed = switchSchema.safeParse(formFields(formData));
  if (!parsed.success) return { ok: false, message: "Course not found." };
  try {
    await db.update(s.courses).set({ isActive: parsed.data.active }).where(eq(s.courses.id, parsed.data.id));
  } catch {
    return { ok: false, message: SAVE_FAILED };
  }
  refresh();
  return { ok: true };
}

export async function deleteCourse(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireCatalogAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Course not found." };
  if (await countCourseRecords(id.data)) {
    return { ok: false, message: "This course has batches, demo classes or study material, so it can't be deleted. Deactivate it instead." };
  }
  try {
    await db.delete(s.courses).where(eq(s.courses.id, id.data));
  } catch {
    return { ok: false, message: "This course could not be deleted. Please try again." };
  }
  redirect("/admin/courses");
}

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------

const subjectName = z.string().trim().min(1, "Enter the subject name").max(80, "Keep the name under 80 characters");

export async function addSubjects(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireCatalogAdmin();
  const parsed = z.object({ courseId: uuid, names: z.string().trim().min(1, "Enter a subject name") }).safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { courseId, names } = parsed.data;

  const wanted = splitNames(names);
  if (!wanted.length) return fieldRefused(formData, "names", "Enter a subject name.");
  if (wanted.some((n) => n.length > 80)) return fieldRefused(formData, "names", "Keep each name under 80 characters.");

  const existing = await db.select({ name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.courseId, courseId));
  const taken = new Set(existing.map((r) => r.name.toLowerCase()));
  const fresh = wanted.filter((n) => !taken.has(n.toLowerCase()));
  if (!fresh.length) return fieldRefused(formData, "names", "This course already has that subject.");

  try {
    await db.insert(s.subjects).values(fresh.map((name) => ({ courseId, name })));
  } catch {
    return refused(formData, SAVE_FAILED);
  }
  refresh();
  return { ok: true, message: fresh.length === 1 ? "Subject added." : `${fresh.length} subjects added.` };
}

export async function renameSubject(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireCatalogAdmin();
  const parsed = z.object({ id: uuid, name: subjectName }).safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { id, name } = parsed.data;

  const [subject] = await db.select({ courseId: s.subjects.courseId }).from(s.subjects).where(eq(s.subjects.id, id)).limit(1);
  if (!subject) return refused(formData, "This subject no longer exists.");
  const [clash] = await db
    .select({ id: s.subjects.id })
    .from(s.subjects)
    .where(and(eq(s.subjects.courseId, subject.courseId), sameName(s.subjects.name, name), ne(s.subjects.id, id)))
    .limit(1);
  if (clash) return fieldRefused(formData, "name", "This course already has that subject.");

  try {
    await db.update(s.subjects).set({ name }).where(eq(s.subjects.id, id));
  } catch {
    return refused(formData, SAVE_FAILED);
  }
  refresh();
  return { ok: true };
}

export async function deleteSubject(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireCatalogAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Subject not found." };
  // A test keeps its marks but would lose its subject, so these stay until the tests go.
  if (await db.$count(s.tests, eq(s.tests.subjectId, id.data))) {
    return { ok: false, message: "Tests use this subject, so it can't be deleted. You can rename it instead." };
  }
  try {
    await db.delete(s.subjects).where(eq(s.subjects.id, id.data));
  } catch {
    return { ok: false, message: "This subject could not be deleted. Please try again." };
  }
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Fee plans
// ---------------------------------------------------------------------------

const feePlanSchema = z
  .object({
    courseId: uuid,
    name: z.string().trim().min(2, "e.g. 3 Instalments").max(80, "Keep the name under 80 characters"),
    type: z.enum(s.feePlanType.enumValues),
    totalAmount: rupees.refine((n) => n > 0, "Enter the total"),
    instalmentCount: z.preprocess(
      (v) => blank(v) ?? 1,
      z.coerce.number().int("Whole numbers only").min(1, "At least 1 part").max(36, "Up to 36 parts"),
    ),
    advanceAmount: z.preprocess((v) => blank(v) ?? 0, rupees),
  })
  .superRefine((plan, ctx) => {
    if (plan.type !== "advance") return;
    if (plan.advanceAmount <= 0) ctx.addIssue({ code: "custom", path: ["advanceAmount"], message: "Enter the advance amount" });
    else if (plan.advanceAmount >= plan.totalAmount) ctx.addIssue({ code: "custom", path: ["advanceAmount"], message: "The advance must be less than the total" });
    if (plan.instalmentCount < 2) ctx.addIssue({ code: "custom", path: ["instalmentCount"], message: "Use at least 2 parts: the advance and the rest" });
  });

// One-time plans always have one part, and only advance plans carry an advance.
function feePlanValues(plan: z.infer<typeof feePlanSchema>) {
  return {
    name: plan.name,
    type: plan.type,
    totalAmount: plan.totalAmount,
    instalmentCount: plan.type === "one_time" ? 1 : plan.instalmentCount,
    advanceAmount: plan.type === "advance" ? plan.advanceAmount : 0,
  };
}

async function planNameTaken(courseId: string, name: string, exceptId?: string) {
  const [row] = await db
    .select({ id: s.feePlans.id })
    .from(s.feePlans)
    .where(and(eq(s.feePlans.courseId, courseId), sameName(s.feePlans.name, name), exceptId ? ne(s.feePlans.id, exceptId) : undefined))
    .limit(1);
  return Boolean(row);
}

export async function createFeePlan(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireCatalogAdmin();
  const parsed = feePlanSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const plan = parsed.data;

  if (await planNameTaken(plan.courseId, plan.name)) return fieldRefused(formData, "name", "This course already has a plan with this name.");
  try {
    await db.insert(s.feePlans).values({ ...feePlanValues(plan), courseId: plan.courseId });
  } catch {
    return refused(formData, SAVE_FAILED);
  }
  refresh();
  return { ok: true, message: "Fee plan added." };
}

export async function updateFeePlan(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireCatalogAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return refused(formData, "Fee plan not found.");
  const parsed = feePlanSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const plan = parsed.data;

  if (await planNameTaken(plan.courseId, plan.name, id.data)) return fieldRefused(formData, "name", "This course already has a plan with this name.");
  try {
    const rows = await db
      .update(s.feePlans)
      .set(feePlanValues(plan))
      .where(and(eq(s.feePlans.id, id.data), eq(s.feePlans.courseId, plan.courseId)))
      .returning({ id: s.feePlans.id });
    if (!rows.length) return refused(formData, "This fee plan no longer exists.");
  } catch {
    return refused(formData, SAVE_FAILED);
  }
  refresh();
  return { ok: true, message: "Fee plan saved. Dues already created are not changed." };
}

export async function setFeePlanActive(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireCatalogAdmin();
  const parsed = switchSchema.safeParse(formFields(formData));
  if (!parsed.success) return { ok: false, message: "Fee plan not found." };
  try {
    await db.update(s.feePlans).set({ isActive: parsed.data.active }).where(eq(s.feePlans.id, parsed.data.id));
  } catch {
    return { ok: false, message: SAVE_FAILED };
  }
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Batches
// ---------------------------------------------------------------------------

const optionalTime = z.preprocess(blank, z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid time").optional());
const optionalLink = z.preprocess(
  (v) => blank(typeof v === "string" ? v.trim() : v),
  z.httpUrl("Enter a full link starting with https://").max(500, "This link is too long").optional(),
);

const batchSchema = z
  .object({
    courseId: z.uuid("Choose a course"),
    name: z.string().trim().min(2, "Enter the batch name").max(120, "Keep the name under 120 characters"),
    mode: z.enum(s.learningMode.enumValues),
    branchId: optionalUuid,
    teacherId: optionalUuid,
    sessionId: optionalUuid,
    startTime: optionalTime,
    endTime: optionalTime,
    startDate: optionalDate,
    endDate: optionalDate,
    capacity: z.preprocess(blank, z.coerce.number().int("Whole numbers only").min(1, "At least 1 seat").max(1000, "Up to 1,000 seats").optional()),
    meetLink: optionalLink,
    classroomUrl: optionalLink,
  })
  .superRefine((batch, ctx) => {
    if (batch.startTime && !batch.endTime) ctx.addIssue({ code: "custom", path: ["endTime"], message: "Enter the end time too" });
    if (batch.endTime && !batch.startTime) ctx.addIssue({ code: "custom", path: ["startTime"], message: "Enter the start time too" });
    if (batch.startTime && batch.endTime && batch.endTime <= batch.startTime) {
      ctx.addIssue({ code: "custom", path: ["endTime"], message: "The end time must be after the start time" });
    }
    if (batch.startDate && batch.endDate && batch.endDate < batch.startDate) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "The end date must be after the start date" });
    }
  });

type BatchInput = z.infer<typeof batchSchema>;

// fieldErrors keeps one value per name, so the ticked days are added back as a list.
function withDays(state: FormState, formData: FormData): FormState {
  return state && { ...state, values: { ...state.values, days: formData.getAll("days").map(String).join(",") } };
}

function pickedDays(formData: FormData) {
  return DAYS.filter((d) => formData.getAll("days").includes(d));
}

// A branch admin may only pick teachers their branch can use.
async function teacherAllowed(user: CurrentUser, teacherId: string) {
  const scope = branchScope(user);
  if (!scope) return true;
  const teachers = await listTeachers({ branchId: scope });
  return teachers.some((t) => t.id === teacherId);
}

async function batchNameTaken(batch: BatchInput, exceptId?: string) {
  const [row] = await db
    .select({ id: s.batches.id })
    .from(s.batches)
    .where(
      and(
        eq(s.batches.courseId, batch.courseId),
        batch.sessionId ? eq(s.batches.sessionId, batch.sessionId) : isNull(s.batches.sessionId),
        sameName(s.batches.name, batch.name),
        exceptId ? ne(s.batches.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  return Boolean(row);
}

// Saved values for a batch. Empty fields clear what was there before.
function batchValues(batch: BatchInput, days: string[]) {
  return {
    courseId: batch.courseId,
    name: batch.name,
    mode: batch.mode,
    branchId: batch.branchId ?? null,
    teacherId: batch.teacherId ?? null,
    sessionId: batch.sessionId ?? null,
    days,
    startTime: batch.startTime ?? null,
    endTime: batch.endTime ?? null,
    startDate: batch.startDate ?? null,
    endDate: batch.endDate ?? null,
    capacity: batch.capacity ?? null,
    meetLink: batch.meetLink ?? null,
    classroomUrl: batch.classroomUrl ?? null,
  };
}

export async function createBatch(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const parsed = batchSchema.safeParse(formFields(formData));
  if (!parsed.success) return withDays(fieldErrors(parsed.error, formData), formData);
  const batch = parsed.data;

  const refuse = (field: string, message: string) => withDays(fieldRefused(formData, field, message), formData);
  if (!pickedDays(formData).length) return refuse("days", "Tick at least one class day.");
  if (!canAccessBranch(user, batch.branchId ?? null)) return refuse("branchId", "You can only add batches to your own branch.");
  if (batch.teacherId && !(await teacherAllowed(user, batch.teacherId))) return refuse("teacherId", "Choose a teacher from your branch.");
  if (await batchNameTaken(batch)) return refuse("name", "This course already has a batch with this name in this session.");

  try {
    await db.insert(s.batches).values(batchValues(batch, pickedDays(formData)));
  } catch {
    return withDays(refused(formData, SAVE_FAILED), formData);
  }
  refresh();
  return { ok: true, message: "Batch added." };
}

export async function updateBatch(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Batch not found." };
  const existing = await getBatch(id.data);
  if (!existing || !canAccessBranch(user, existing.branchId)) return { ok: false, message: "Batch not found." };

  const parsed = batchSchema.safeParse(formFields(formData));
  if (!parsed.success) return withDays(fieldErrors(parsed.error, formData), formData);
  const batch = parsed.data;

  const refuse = (field: string, message: string) => withDays(fieldRefused(formData, field, message), formData);
  if (!pickedDays(formData).length) return refuse("days", "Tick at least one class day.");
  if (!canAccessBranch(user, batch.branchId ?? null)) return refuse("branchId", "A batch must stay in your own branch.");
  if (batch.teacherId && batch.teacherId !== existing.teacherId && !(await teacherAllowed(user, batch.teacherId))) {
    return refuse("teacherId", "Choose a teacher from your branch.");
  }
  if (await batchNameTaken(batch, existing.id)) return refuse("name", "This course already has a batch with this name in this session.");
  // Fee plans and subjects belong to the course, so a batch in use can't move to another one.
  if (batch.courseId !== existing.courseId && (await countBatchRecords(existing.id))) {
    return refuse("courseId", "This batch already has students or records, so its course can't be changed.");
  }
  if (batch.capacity != null && batch.capacity !== existing.capacity && batch.capacity < existing.enrolled) {
    return refuse("capacity", `${existing.enrolled} students are enrolled, so seats can't go below that.`);
  }

  try {
    await db.update(s.batches).set(batchValues(batch, pickedDays(formData))).where(eq(s.batches.id, existing.id));
  } catch {
    return withDays(refused(formData, SAVE_FAILED), formData);
  }
  refresh();
  return { ok: true, message: "Batch saved." };
}

export async function setBatchActive(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const parsed = switchSchema.safeParse(formFields(formData));
  if (!parsed.success) return { ok: false, message: "Batch not found." };
  const existing = await getBatch(parsed.data.id);
  if (!existing || !canAccessBranch(user, existing.branchId)) return { ok: false, message: "Batch not found." };
  try {
    await db.update(s.batches).set({ isActive: parsed.data.active }).where(eq(s.batches.id, existing.id));
  } catch {
    return { ok: false, message: SAVE_FAILED };
  }
  refresh();
  return { ok: true };
}

export async function deleteBatch(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Batch not found." };
  const existing = await getBatch(id.data);
  if (!existing || !canAccessBranch(user, existing.branchId)) return { ok: false, message: "Batch not found." };
  if (await countBatchRecords(existing.id)) {
    return { ok: false, message: "This batch has students or records, so it can't be deleted. Close it instead." };
  }
  try {
    await db.delete(s.batches).where(eq(s.batches.id, existing.id));
  } catch {
    return { ok: false, message: "This batch could not be deleted. Please try again." };
  }
  redirect("/admin/courses/batches");
}
