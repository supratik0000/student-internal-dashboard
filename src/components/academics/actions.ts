"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { ADMIN_ROLES, requireUser, type CurrentUser } from "@/lib/auth";
import type { Tx } from "@/lib/codes";
import { canManageBatch, canManageMaterial, canTargetCourse, getMaterial, getTest, listAttendanceRoster, listTestMarks } from "@/lib/data/academics";
import { deleteUpload, saveUpload, UploadError } from "@/lib/files";
import { formatDate, todayIST } from "@/lib/format";
import { enqueueAbsenceAlerts } from "@/lib/notifications";
import { fieldErrors, formFields, optionalUuid, submittedValues, uuid, type FormState } from "@/lib/validation";
import { formatMarks, targetField, type Target } from "./helpers";

// Teachers and admins share these. A teacher is held to their own batches and a branch
// admin to their branch by canManageBatch, so the form values are never trusted for that.

const requireStaff = () => requireUser(["teacher", ...ADMIN_ROLES]);

const staffHome = (user: CurrentUser) => (user.role === "teacher" ? "/teacher" : "/admin");

// Thrown inside the actions below with a message that is safe to show on screen.
class AcademicsError extends Error {
  field?: string;
  constructor(message: string, field?: string) {
    super(message);
    this.field = field;
  }
}

function failure(err: unknown, fallback: string, formData: FormData): FormState {
  const values = submittedValues(formData);
  if (err instanceof UploadError) return { ok: false, message: err.message, errors: { file: [err.message] }, values };
  if (err instanceof AcademicsError) {
    return { ok: false, message: err.message, errors: err.field ? { [err.field]: [err.message] } : undefined, values };
  }
  // The driver's message holds the SQL and its values, so only the cause is logged.
  console.error(fallback, (err as { cause?: unknown } | null)?.cause ?? err);
  return { ok: false, message: fallback, values };
}

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

// ---------------------------------------------------------------- attendance

const attendanceDay = z.object({ batchId: uuid, date: z.iso.date() });
const STATUSES: readonly string[] = s.attendanceStatus.enumValues;

export async function saveAttendance(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireStaff();
  const day = attendanceDay.safeParse(formFields(formData));
  if (!day.success) return { ok: false, message: "Choose a batch and a date first." };
  const { batchId, date } = day.data;
  if (!(await canManageBatch(user, batchId))) return { ok: false, message: "You can't mark attendance for this batch." };
  if (date > todayIST()) return { ok: false, message: "You can't mark attendance for a future date.", values: submittedValues(formData) };

  // Only accept students who belong on this day's sheet.
  const roster = new Set((await listAttendanceRoster(batchId, date)).map((student) => student.id));
  const rows = [...formData.entries()]
    .filter(([k]) => k.startsWith("status:"))
    .map(([k, v]) => ({ studentId: k.slice(7), status: String(v) }))
    .filter((r) => roster.has(r.studentId) && STATUSES.includes(r.status))
    .map((r) => ({
      batchId,
      date,
      studentId: r.studentId,
      status: r.status as (typeof s.attendanceStatus.enumValues)[number],
      markedBy: user.id,
    }));

  if (!rows.length) return { ok: false, message: "No students to save." };

  try {
    await db
      .insert(s.attendance)
      .values(rows)
      .onConflictDoUpdate({
        target: [s.attendance.batchId, s.attendance.studentId, s.attendance.date],
        set: { status: sql`excluded.status`, markedBy: sql`excluded.marked_by` },
      });
  } catch (err) {
    return failure(err, "Could not save attendance. Please try again.", formData);
  }

  const absentIds = rows.filter((r) => r.status === "absent").map((r) => r.studentId);
  if (absentIds.length) {
    // The register is already saved, so a problem here must not look like a failed save.
    await enqueueAbsenceAlerts({ batchId, date, studentIds: absentIds }).catch((err) => {
      console.error("Could not queue absence alerts", err);
    });
  }

  refresh();
  return {
    ok: true,
    message: `Attendance saved for ${rows.length} ${rows.length === 1 ? "student" : "students"}${absentIds.length ? ` (${absentIds.length} absent)` : ""}.`,
  };
}

// For a day marked by mistake, such as a holiday or the wrong date.
export async function clearAttendanceDay(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireStaff();
  const day = attendanceDay.safeParse(formFields(formData));
  if (!day.success) return { ok: false, message: "Choose a batch and a date first." };
  const { batchId, date } = day.data;
  if (!(await canManageBatch(user, batchId))) return { ok: false, message: "You can't change attendance for this batch." };

  try {
    await db.delete(s.attendance).where(and(eq(s.attendance.batchId, batchId), eq(s.attendance.date, date)));
  } catch (err) {
    return failure(err, "Could not clear this day. Please try again.", formData);
  }
  refresh();
  return { ok: true, message: `Attendance cleared for ${formatDate(date)}.` };
}

// ---------------------------------------------------------------- tests

const testSchema = z.object({
  batchId: z.uuid("Choose a batch"),
  subjectId: optionalUuid,
  title: z.string().trim().min(2, "Enter the test name").max(200, "Keep the name under 200 characters"),
  testDate: z.iso.date("Choose the test date"),
  maxMarks: z.preprocess(
    blankToUndefined,
    z.coerce
      .number({ error: "Enter the maximum marks" })
      .int("Whole numbers only")
      .min(1, "Must be at least 1")
      .max(9999, "Must be 9999 or less"),
  ),
});

function testRow(d: z.infer<typeof testSchema>) {
  return { batchId: d.batchId, subjectId: d.subjectId ?? null, title: d.title, testDate: d.testDate, maxMarks: d.maxMarks };
}

// A blank or malformed id is left for the schema to report on the form.
async function batchRefused(user: CurrentUser, value: FormDataEntryValue | null) {
  const id = uuid.safeParse(value);
  return id.success && !(await canManageBatch(user, id.data));
}

function refusedBatch(formData: FormData): FormState {
  const message = "You can only choose a batch you look after.";
  return { ok: false, message, errors: { batchId: [message] }, values: submittedValues(formData) };
}

// A subject has to come from the batch's own course.
async function subjectProblem(subjectId: string | undefined, batchId: string, formData: FormData): Promise<FormState> {
  if (!subjectId) return null;
  const [match] = await db
    .select({ id: s.subjects.id })
    .from(s.subjects)
    .innerJoin(s.batches, eq(s.batches.courseId, s.subjects.courseId))
    .where(and(eq(s.subjects.id, subjectId), eq(s.batches.id, batchId)))
    .limit(1);
  if (match) return null;
  const message = "Choose a subject from this batch's course.";
  return { ok: false, message, errors: { subjectId: [message] }, values: submittedValues(formData) };
}

// Holds the test until the transaction ends, so its maximum can't change while marks save.
async function lockTest(tx: Tx, testId: string) {
  const [test] = await tx
    .select({ maxMarks: s.tests.maxMarks })
    .from(s.tests)
    .where(eq(s.tests.id, testId))
    .for("update")
    .limit(1);
  if (!test) throw new AcademicsError("This test no longer exists.");
  return test;
}

export async function createTest(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireStaff();
  if (await batchRefused(user, formData.get("batchId"))) return refusedBatch(formData);
  const parsed = testSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const problem = await subjectProblem(parsed.data.subjectId, parsed.data.batchId, formData);
  if (problem) return problem;

  let testId: string;
  try {
    [{ id: testId }] = await db.insert(s.tests).values(testRow(parsed.data)).returning({ id: s.tests.id });
  } catch (err) {
    return failure(err, "Could not add the test. Please try again.", formData);
  }
  redirect(`${staffHome(user)}/tests/${testId}`);
}

export async function updateTest(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireStaff();
  const id = uuid.safeParse(formData.get("id"));
  const test = id.success ? await getTest(id.data) : null;
  if (!test || !(await canManageBatch(user, test.batchId))) return { ok: false, message: "This test could not be found." };
  if (await batchRefused(user, formData.get("batchId"))) return refusedBatch(formData);
  const parsed = testSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const d = parsed.data;
  const problem = await subjectProblem(d.subjectId, d.batchId, formData);
  if (problem) return problem;

  try {
    await db.transaction(async (tx) => {
      await lockTest(tx, test.id);
      const [marks] = await tx
        .select({ rows: sql<number>`count(*)::int`, highest: sql<string | null>`max(${s.testMarks.marksObtained})` })
        .from(s.testMarks)
        .where(eq(s.testMarks.testId, test.id));
      if (marks.rows && d.batchId !== test.batchId) {
        throw new AcademicsError("This test already has marks, so it can't move to another batch.", "batchId");
      }
      if (marks.highest !== null && Number(marks.highest) > d.maxMarks) {
        throw new AcademicsError(`A student already has ${formatMarks(marks.highest)} marks. Correct that first, or keep the maximum at that or higher.`, "maxMarks");
      }
      await tx.update(s.tests).set(testRow(d)).where(eq(s.tests.id, test.id));
    });
  } catch (err) {
    return failure(err, "Could not save the test. Please try again.", formData);
  }
  refresh();
  return { ok: true, message: "Test saved." };
}

export async function deleteTest(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireStaff();
  const id = uuid.safeParse(formData.get("id"));
  const test = id.success ? await getTest(id.data) : null;
  if (!test || !(await canManageBatch(user, test.batchId))) return { ok: false, message: "This test could not be found." };
  try {
    await db.delete(s.tests).where(eq(s.tests.id, test.id));
  } catch (err) {
    return failure(err, "Could not delete the test. Please try again.", formData);
  }
  redirect(`${staffHome(user)}/tests`);
}

function markSchema(maxMarks: number) {
  const range = `Enter a number from 0 to ${maxMarks}`;
  return z.object({
    marks: z.preprocess(
      blankToUndefined,
      z
        .string()
        .trim()
        .regex(/^\d{1,4}(\.\d{1,2})?$/, range)
        .refine((v) => Number(v) <= maxMarks, range)
        .optional(),
    ),
    remarks: z.preprocess(blankToUndefined, z.string().trim().max(200, "Keep remarks under 200 characters").optional()),
  });
}

export async function saveMarks(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireStaff();
  const id = uuid.safeParse(formData.get("testId"));
  const test = id.success ? await getTest(id.data) : null;
  if (!test || !(await canManageBatch(user, test.batchId))) return { ok: false, message: "This test could not be found." };

  const schema = markSchema(test.maxMarks);
  const errors: Record<string, string[]> = {};
  const rows: Array<{ testId: string; studentId: string; marksObtained: string | null; remarks: string | null }> = [];
  const cleared: string[] = [];

  for (const student of await listTestMarks(test.id, test.batchId)) {
    // Someone who joined after this form was opened has no box, so leave them untouched.
    if (!formData.has(`marks:${student.id}`)) continue;
    const parsed = schema.safeParse({ marks: formData.get(`marks:${student.id}`), remarks: formData.get(`remarks:${student.id}`) ?? "" });
    if (!parsed.success) {
      const issues = z.flattenError(parsed.error).fieldErrors;
      if (issues.marks) errors[`marks:${student.id}`] = issues.marks;
      if (issues.remarks) errors[`remarks:${student.id}`] = issues.remarks;
      continue;
    }
    const { marks, remarks } = parsed.data;
    if (marks === undefined && remarks === undefined) cleared.push(student.id);
    else rows.push({ testId: test.id, studentId: student.id, marksObtained: marks ?? null, remarks: remarks ?? null });
  }

  if (Object.keys(errors).length) {
    return { ok: false, message: "Please fix the highlighted marks.", errors, values: submittedValues(formData) };
  }

  try {
    await db.transaction(async (tx) => {
      const { maxMarks } = await lockTest(tx, test.id);
      if (rows.some((r) => Number(r.marksObtained) > maxMarks)) {
        throw new AcademicsError(`The maximum for this test is now ${maxMarks}. Please check the marks and save again.`);
      }
      if (cleared.length) {
        await tx.delete(s.testMarks).where(and(eq(s.testMarks.testId, test.id), inArray(s.testMarks.studentId, cleared)));
      }
      if (rows.length) {
        await tx
          .insert(s.testMarks)
          .values(rows)
          .onConflictDoUpdate({
            target: [s.testMarks.testId, s.testMarks.studentId],
            set: { marksObtained: sql`excluded.marks_obtained`, remarks: sql`excluded.remarks` },
          });
      }
    });
  } catch (err) {
    return failure(err, "Could not save the marks. Please try again.", formData);
  }

  refresh();
  const entered = rows.filter((r) => r.marksObtained !== null).length;
  return { ok: true, message: `Marks saved for ${entered} ${entered === 1 ? "student" : "students"}.` };
}

// ---------------------------------------------------------------- study material

const materialSchema = z.object({
  target: targetField("Choose a course or batch"),
  title: z.string().trim().min(2, "Enter a title").max(200, "Keep the title under 200 characters"),
  description: z.preprocess(blankToUndefined, z.string().trim().max(1000, "Keep this under 1000 characters").optional()),
  linkUrl: z.preprocess(
    blankToUndefined,
    z.url({ protocol: /^https?$/, error: "Paste the full link, starting with https://" }).optional(),
  ),
});

function materialRow(d: z.infer<typeof materialSchema>) {
  const target = d.target as Extract<Target, { id: string }>;
  return {
    batchId: target.kind === "batch" ? target.id : null,
    courseId: target.kind === "course" ? target.id : null,
    title: d.title,
    description: d.description ?? null,
    linkUrl: d.linkUrl ?? null,
  };
}

async function targetRefused(user: CurrentUser, target: Target) {
  if (target.kind === "batch") return !(await canManageBatch(user, target.id));
  if (target.kind === "course") return !(await canTargetCourse(user, target.id));
  return true;
}

function refusedTarget(formData: FormData): FormState {
  const message = "Choose a course or batch you look after.";
  return { ok: false, message, errors: { target: [message] }, values: submittedValues(formData) };
}

function materialFile(formData: FormData) {
  const file = formData.get("file");
  // An empty file input still arrives, as a nameless file with no bytes.
  return file instanceof File && (file.size > 0 || file.name) ? file : null;
}

function needsFileOrLink(formData: FormData): FormState {
  const message = "Choose a file or paste a link.";
  return { ok: false, message, errors: { file: [message], linkUrl: [message] }, values: submittedValues(formData) };
}

export async function createMaterial(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireStaff();
  const parsed = materialSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  if (await targetRefused(user, parsed.data.target)) return refusedTarget(formData);

  const file = materialFile(formData);
  if (!file && !parsed.data.linkUrl) return needsFileOrLink(formData);

  let fileUrl: string | null = null;
  try {
    if (file) fileUrl = await saveUpload(file, "study_material", { uploadedBy: user.id });
    await db.insert(s.studyMaterials).values({ ...materialRow(parsed.data), fileUrl, uploadedBy: user.id });
  } catch (err) {
    await deleteUpload(fileUrl);
    return failure(err, "Could not add this material. Please try again.", formData);
  }
  refresh();
  return { ok: true, message: "Study material added." };
}

export async function updateMaterial(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireStaff();
  const id = uuid.safeParse(formData.get("id"));
  const material = id.success ? await getMaterial(id.data) : null;
  if (!material || !(await canManageMaterial(user, material))) return { ok: false, message: "This material could not be found." };
  const parsed = materialSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  if (await targetRefused(user, parsed.data.target)) return refusedTarget(formData);

  const file = materialFile(formData);
  const keepsFile = material.fileUrl !== null && formData.get("removeFile") !== "on";
  if (!file && !keepsFile && !parsed.data.linkUrl) return needsFileOrLink(formData);

  let newUrl: string | null = null;
  try {
    if (file) newUrl = await saveUpload(file, "study_material", { uploadedBy: user.id });
    await db
      .update(s.studyMaterials)
      .set({ ...materialRow(parsed.data), fileUrl: file ? newUrl : keepsFile ? material.fileUrl : null })
      .where(eq(s.studyMaterials.id, material.id));
  } catch (err) {
    await deleteUpload(newUrl);
    return failure(err, "Could not save this material. Please try again.", formData);
  }
  if (file || !keepsFile) await deleteUpload(material.fileUrl);
  refresh();
  return { ok: true, message: "Study material saved." };
}

export async function deleteMaterial(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireStaff();
  const id = uuid.safeParse(formData.get("id"));
  const material = id.success ? await getMaterial(id.data) : null;
  if (!material || !(await canManageMaterial(user, material))) return { ok: false, message: "This material could not be found." };
  try {
    await db.delete(s.studyMaterials).where(eq(s.studyMaterials.id, material.id));
  } catch (err) {
    return failure(err, "Could not delete this material. Please try again.", formData);
  }
  await deleteUpload(material.fileUrl);
  redirect(`${staffHome(user)}/materials`);
}
