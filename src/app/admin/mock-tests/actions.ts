"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { and, count, eq, isNotNull, isNull, max } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { canAccessBranch } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { eligibleCheckers } from "@/lib/data/paper-checking";
import { cellText, ExcelError, readImportSheet } from "@/lib/excel";
import { deleteUpload, deleteUploadsById, fileIdFromUrl, saveUpload, UploadError } from "@/lib/files";
import { fieldErrors, formFields, optionalUuid, submittedValues, uuid, type FormState } from "@/lib/validation";
import { MOCK_COLUMNS, MOCK_SHEET } from "./columns";

// Tests reach students across branches, so only the main admin sets them, as with courses.
const requireSuperAdmin = () => requireUser(["super_admin"]);

const LETTERS = ["A", "B", "C", "D", "E", "F"] as const;
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const checkbox = z.preprocess((v) => v === "on", z.boolean());
// A datetime-local value, read as India time.
const localTime = z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a date and time").optional());
const toDate = (v: string | undefined) => (v ? new Date(`${v}:00+05:30`) : null);

const testSchema = z
  .object({
    title: z.string().trim().min(3, "Give the test a title").max(150, "Keep the title under 150 characters"),
    kind: z.enum(["mcq", "written"], { error: "Choose the type of test" }),
    instructions: z.preprocess(blank, z.string().trim().max(2000, "Keep it under 2000 characters").optional()),
    target: z.string().regex(/^(all|course:[0-9a-f-]{36}|batch:[0-9a-f-]{36})$/, "Choose who takes the test"),
    durationMinutes: z.coerce.number({ error: "Enter the minutes" }).int("Whole minutes").min(1, "At least 1 minute").max(600, "Up to 600 minutes"),
    opensAt: localTime,
    closesAt: localTime,
    // Multiple choice only; a written test sends neither.
    negativeMarks: z.preprocess(blank, z.coerce.number({ error: "Enter a number" }).min(0, "Can't be negative").max(10, "Up to 10").optional()),
    // Written only.
    uploadMinutes: z.preprocess(blank, z.coerce.number({ error: "Enter the minutes" }).int("Whole minutes").min(5, "At least 5 minutes").max(120, "Up to 120 minutes").optional()),
    shuffle: checkbox,
    showAnswers: checkbox,
    webcam: checkbox,
  })
  .refine((d) => !d.opensAt || !d.closesAt || d.closesAt > d.opensAt, { path: ["closesAt"], message: "Must be after the opening time" });

// Who takes the test, checked against the database.
async function audience(target: string) {
  if (target === "all") return { courseId: null, batchId: null };
  const [kind, id] = target.split(":");
  if (kind === "course") {
    const [course] = await db.select({ id: s.courses.id }).from(s.courses).where(eq(s.courses.id, id)).limit(1);
    return course ? { courseId: course.id, batchId: null } : null;
  }
  const [batch] = await db.select({ id: s.batches.id }).from(s.batches).where(eq(s.batches.id, id)).limit(1);
  return batch ? { courseId: null, batchId: batch.id } : null;
}

type TestValues = Omit<typeof s.mockTests.$inferInsert, "id" | "createdBy" | "createdAt" | "isPublished">;

async function testValues(formData: FormData): Promise<{ ok: false; state: FormState } | { ok: true; values: TestValues }> {
  const parsed = testSchema.safeParse(formFields(formData));
  if (!parsed.success) return { ok: false, state: fieldErrors(parsed.error, formData) };
  const d = parsed.data;
  const who = await audience(d.target);
  if (!who) return { ok: false, state: { ok: false, message: "Choose who takes the test.", errors: { target: ["Choose again"] }, values: submittedValues(formData) } };
  const written = d.kind === "written";
  return {
    ok: true,
    values: {
      title: d.title,
      kind: d.kind,
      instructions: d.instructions ?? null,
      ...who,
      durationMinutes: d.durationMinutes,
      opensAt: toDate(d.opensAt),
      closesAt: toDate(d.closesAt),
      negativeMarks: written ? "0.00" : (d.negativeMarks ?? 0).toFixed(2),
      uploadMinutes: d.uploadMinutes ?? 15,
      shuffle: written ? false : d.shuffle,
      showAnswers: d.showAnswers,
      webcam: d.webcam,
    },
  };
}

export async function createMockTest(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireSuperAdmin();
  const result = await testValues(formData);
  if (!result.ok) return result.state;
  const [test] = await db.insert(s.mockTests).values({ ...result.values, createdBy: admin.id }).returning({ id: s.mockTests.id });
  redirect(`/admin/mock-tests/${test.id}`);
}

export async function updateMockTest(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Test not found." };
  const result = await testValues(formData);
  if (!result.ok) return result.state;
  const [current] = await db.select({ kind: s.mockTests.kind }).from(s.mockTests).where(eq(s.mockTests.id, id.data)).limit(1);
  if (!current) return { ok: false, message: "Test not found." };
  if (current.kind !== result.values.kind) {
    const [{ n }] = await db.select({ n: count() }).from(s.mockQuestions).where(eq(s.mockQuestions.testId, id.data));
    if (n) return { ok: false, message: "This test already has questions, so its type can't change. Create a new test instead.", errors: { kind: ["Can't change now"] }, values: submittedValues(formData) };
  }
  await db.update(s.mockTests).set(result.values).where(eq(s.mockTests.id, id.data));
  refresh();
  return { ok: true, message: "Test saved." };
}

export async function setMockPublished(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Test not found." };
  const publish = formData.get("publish") === "yes";
  if (publish) {
    const [{ n }] = await db.select({ n: count() }).from(s.mockQuestions).where(eq(s.mockQuestions.testId, id.data));
    if (!n) return { ok: false, message: "Add at least one question first." };
  }
  await db.update(s.mockTests).set({ isPublished: publish }).where(eq(s.mockTests.id, id.data));
  refresh();
  return { ok: true };
}

export async function deleteMockTest(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Test not found." };
  // The answer pages, webcam photos and question paper go with the test.
  const [test] = await db.select({ paperUrl: s.mockTests.paperUrl }).from(s.mockTests).where(eq(s.mockTests.id, id.data)).limit(1);
  const files = await db
    .select({ id: s.mockAttemptFiles.fileId })
    .from(s.mockAttemptFiles)
    .innerJoin(s.mockAttempts, eq(s.mockAttempts.id, s.mockAttemptFiles.attemptId))
    .where(eq(s.mockAttempts.testId, id.data));
  await db.delete(s.mockTests).where(eq(s.mockTests.id, id.data));
  const paperId = fileIdFromUrl(test?.paperUrl);
  await deleteUploadsById([...files.map((f) => f.id), ...(paperId ? [paperId] : [])]);
  redirect("/admin/mock-tests");
}

// Once anyone has started, the questions stay as they were, so every score means the same.
async function lockedReason(testId: string) {
  const [{ n }] = await db.select({ n: count() }).from(s.mockAttempts).where(eq(s.mockAttempts.testId, testId));
  return n ? "Students have already taken this test, so its questions can't change. Create a new test instead." : null;
}

const optionText = z.preprocess(blank, z.string().trim().max(1000, "Keep each choice under 1000 characters").optional());

// A written question: the text, its marks, and an optional model answer for the checker.
const writtenQuestionSchema = z.object({
  testId: uuid,
  questionId: optionalUuid,
  text: z.string().trim().min(2, "Type the question").max(4000, "Keep the question under 4000 characters"),
  marks: z.coerce.number({ error: "Enter the marks" }).min(0.5, "At least 0.5").max(100, "Up to 100"),
  explanation: z.preprocess(blank, z.string().trim().max(4000, "Keep it under 4000 characters").optional()),
});

async function testKind(testId: string) {
  const [test] = await db.select({ kind: s.mockTests.kind }).from(s.mockTests).where(eq(s.mockTests.id, testId)).limit(1);
  return test?.kind ?? null;
}

async function saveWrittenQuestion(formData: FormData): Promise<FormState> {
  const parsed = writtenQuestionSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const d = parsed.data;
  const row = { text: d.text, options: [], correctIndex: null, marks: d.marks.toFixed(2), explanation: d.explanation ?? null };
  if (d.questionId) {
    await db.update(s.mockQuestions).set(row).where(and(eq(s.mockQuestions.id, d.questionId), eq(s.mockQuestions.testId, d.testId)));
    refresh();
    return { ok: true, message: "Question saved." };
  }
  const [{ last }] = await db.select({ last: max(s.mockQuestions.position) }).from(s.mockQuestions).where(eq(s.mockQuestions.testId, d.testId));
  await db.insert(s.mockQuestions).values({ testId: d.testId, position: (last ?? 0) + 1, ...row });
  refresh();
  return { ok: true, message: "Question added." };
}

const questionSchema = z.object({
  testId: uuid,
  questionId: optionalUuid,
  text: z.string().trim().min(2, "Type the question").max(4000, "Keep the question under 4000 characters"),
  optionA: optionText,
  optionB: optionText,
  optionC: optionText,
  optionD: optionText,
  optionE: optionText,
  optionF: optionText,
  correct: z.enum(LETTERS, { error: "Choose the right answer" }),
  marks: z.coerce.number({ error: "Enter the marks" }).min(0.25, "At least 0.25").max(100, "Up to 100"),
  explanation: z.preprocess(blank, z.string().trim().max(2000, "Keep it under 2000 characters").optional()),
});

// The filled choices, which must start at A with no gaps. Returns an error message otherwise.
function choices(raw: Array<string | undefined>, correct: number): { options: string[]; error?: undefined } | { error: string; options?: undefined } {
  const last = raw.findLastIndex((o) => o);
  const options = raw.slice(0, last + 1);
  if (options.length < 2 || options.some((o) => !o)) return { error: "Fill at least choices A and B, in order with no gaps." };
  if (correct >= options.length) return { error: "The right answer must be one of the filled choices." };
  return { options: options as string[] };
}

export async function saveMockQuestion(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const testId = uuid.safeParse(formData.get("testId"));
  if (!testId.success) return { ok: false, message: "Test not found." };
  const values = submittedValues(formData);
  const locked = await lockedReason(testId.data);
  if (locked) return { ok: false, message: locked, values };
  const kind = await testKind(testId.data);
  if (!kind) return { ok: false, message: "Test not found." };
  if (kind === "written") return saveWrittenQuestion(formData);

  const parsed = questionSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const d = parsed.data;

  const correctIndex = LETTERS.indexOf(d.correct);
  const picked = choices([d.optionA, d.optionB, d.optionC, d.optionD, d.optionE, d.optionF], correctIndex);
  if (picked.error !== undefined) return { ok: false, message: picked.error, errors: { optionA: [picked.error] }, values };
  const row = { text: d.text, options: picked.options, correctIndex, marks: d.marks.toFixed(2), explanation: d.explanation ?? null };

  if (d.questionId) {
    await db.update(s.mockQuestions).set(row).where(and(eq(s.mockQuestions.id, d.questionId), eq(s.mockQuestions.testId, d.testId)));
    refresh();
    return { ok: true, message: "Question saved." };
  }
  const [{ last }] = await db.select({ last: max(s.mockQuestions.position) }).from(s.mockQuestions).where(eq(s.mockQuestions.testId, d.testId));
  await db.insert(s.mockQuestions).values({ testId: d.testId, position: (last ?? 0) + 1, ...row });
  refresh();
  return { ok: true, message: "Question added." };
}

export async function deleteMockQuestion(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const ids = z.object({ testId: uuid, questionId: uuid }).safeParse(formFields(formData));
  if (!ids.success) return { ok: false, message: "Question not found." };
  const locked = await lockedReason(ids.data.testId);
  if (locked) return { ok: false, message: locked };
  await db.delete(s.mockQuestions).where(and(eq(s.mockQuestions.id, ids.data.questionId), eq(s.mockQuestions.testId, ids.data.testId)));
  refresh();
  return { ok: true };
}

// Adds every question in the uploaded template. One bad row adds nothing, so a file can be
// fixed and uploaded again without making copies.
export async function importMockQuestions(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const testId = uuid.safeParse(formData.get("testId"));
  if (!testId.success) return { ok: false, message: "Test not found." };
  const locked = await lockedReason(testId.data);
  if (locked) return { ok: false, message: locked };
  if ((await testKind(testId.data)) !== "mcq") return { ok: false, message: "Excel upload is for multiple choice tests. Add written questions one by one." };
  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) return { ok: false, message: "Choose the filled-in template.", errors: { file: ["Choose a file"] } };
  if (file.size > 5 * 1024 * 1024) return { ok: false, message: "Keep the file under 5 MB.", errors: { file: ["Too big"] } };

  let rows;
  try {
    ({ rows } = await readImportSheet(await file.arrayBuffer(), MOCK_SHEET, MOCK_COLUMNS));
  } catch (err) {
    return { ok: false, message: err instanceof ExcelError ? err.message : "This file could not be read." };
  }
  if (!rows.length) return { ok: false, message: "The file has no questions in it." };
  if (rows.length > 500) return { ok: false, message: "Up to 500 questions at a time." };

  const problems: string[] = [];
  const ready: Array<{ text: string; options: string[]; correctIndex: number; marks: string; explanation: string | null }> = [];
  for (const { row, cells } of rows) {
    const text = cellText(cells.question);
    const correct = cellText(cells.correct).toUpperCase().replace(/^OPTION\s*/, "");
    const correctIndex = LETTERS.indexOf(correct as (typeof LETTERS)[number]);
    const marksText = cellText(cells.marks);
    const marks = marksText ? Number(marksText) : 1;
    const raw = ["optionA", "optionB", "optionC", "optionD", "optionE", "optionF"].map((k) => cellText(cells[k]) || undefined);
    const picked = choices(raw, Math.max(correctIndex, 0));
    const issue = !text
      ? "the question is empty"
      : correctIndex < 0
        ? "Right answer must be a letter from A to F"
        : picked.error !== undefined
          ? picked.error
          : !Number.isFinite(marks) || marks < 0.25 || marks > 100
            ? "Marks must be a number from 0.25 to 100"
            : null;
    if (issue) {
      problems.push(`Row ${row}: ${issue}`);
      continue;
    }
    if (picked.options) ready.push({ text, options: picked.options, correctIndex, marks: marks.toFixed(2), explanation: cellText(cells.explanation) || null });
  }
  if (problems.length) {
    const more = problems.length > 8 ? ` …and ${problems.length - 8} more.` : "";
    return { ok: false, message: `Nothing was added. Fix these rows and upload again: ${problems.slice(0, 8).join("; ")}.${more}` };
  }

  const [{ last }] = await db.select({ last: max(s.mockQuestions.position) }).from(s.mockQuestions).where(eq(s.mockQuestions.testId, testId.data));
  await db.insert(s.mockQuestions).values(ready.map((q, i) => ({ testId: testId.data, position: (last ?? 0) + i + 1, ...q })));
  refresh();
  return { ok: true, message: `${ready.length} ${ready.length === 1 ? "question" : "questions"} added.` };
}

// Written tests: a question paper file, for papers with diagrams or ones already typed up.
export async function uploadQuestionPaper(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireSuperAdmin();
  const testId = uuid.safeParse(formData.get("testId"));
  if (!testId.success) return { ok: false, message: "Test not found." };
  const locked = await lockedReason(testId.data);
  if (locked) return { ok: false, message: locked };
  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) return { ok: false, message: "Choose the question paper.", errors: { file: ["Choose a file"] } };
  const [test] = await db.select({ paperUrl: s.mockTests.paperUrl }).from(s.mockTests).where(eq(s.mockTests.id, testId.data)).limit(1);
  if (!test) return { ok: false, message: "Test not found." };
  let url: string;
  try {
    url = await saveUpload(file, "question_paper", { uploadedBy: admin.id });
  } catch (err) {
    if (err instanceof UploadError) return { ok: false, message: err.message, errors: { file: [err.message] } };
    throw err;
  }
  await db.update(s.mockTests).set({ paperUrl: url }).where(eq(s.mockTests.id, testId.data));
  await deleteUpload(test.paperUrl);
  refresh();
  return { ok: true, message: "Question paper saved." };
}

export async function removeQuestionPaper(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const testId = uuid.safeParse(formData.get("testId"));
  if (!testId.success) return { ok: false, message: "Test not found." };
  const locked = await lockedReason(testId.data);
  if (locked) return { ok: false, message: locked };
  const [test] = await db.select({ paperUrl: s.mockTests.paperUrl }).from(s.mockTests).where(eq(s.mockTests.id, testId.data)).limit(1);
  await db.update(s.mockTests).set({ paperUrl: null }).where(eq(s.mockTests.id, testId.data));
  await deleteUpload(test?.paperUrl);
  refresh();
  return { ok: true };
}

// Moves a waiting paper to another checker, for example when one is away. A branch admin
// can move papers of their own branch's students.
export async function moveTestPaper(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireUser(ADMIN_ROLES);
  const parsed = z.object({ attemptId: uuid, checkerId: uuid }).safeParse(formFields(formData));
  if (!parsed.success) return { ok: false, message: "Choose who should check it." };
  const { attemptId, checkerId } = parsed.data;
  const [paper] = await db
    .select({ id: s.mockAttempts.id, branchId: s.students.branchId, checkerId: s.mockAttempts.checkerId })
    .from(s.mockAttempts)
    .innerJoin(s.students, eq(s.students.id, s.mockAttempts.studentId))
    .where(and(eq(s.mockAttempts.id, attemptId), isNotNull(s.mockAttempts.submittedAt), isNull(s.mockAttempts.checkedAt)))
    .limit(1);
  if (!paper || !canAccessBranch(admin, paper.branchId)) return { ok: false, message: "This paper is already checked or can't be moved." };
  if (paper.checkerId === checkerId) return { ok: true };
  const allowed = await eligibleCheckers(db, attemptId);
  if (!allowed.some((c) => c.id === checkerId)) return { ok: false, message: "That person can't check this student's paper." };
  await db.update(s.mockAttempts).set({ checkerId, assignedAt: new Date() }).where(and(eq(s.mockAttempts.id, attemptId), isNull(s.mockAttempts.checkedAt)));
  refresh();
  return { ok: true, message: "Paper moved." };
}
