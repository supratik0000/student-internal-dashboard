"use server";

import { redirect } from "next/navigation";
import { and, count, desc, eq, isNotNull, isNull, max, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attemptEndsAt, finishWrittenAttempt, getVisibleMockTest, gradeAttempt, listMockQuestions, mockState } from "@/lib/data/mock-tests";
import { deleteUploadsById, fileIdFromUrl, saveUpload, UploadError } from "@/lib/files";
import { requireOnboardedStudent } from "@/lib/domain/student";

// Answers may still arrive a little after the clock runs out, from a slow connection.
const GRACE_MS = 30_000;
// A photo started just before the upload time ends gets a little longer on a slow phone.
const UPLOAD_GRACE_MS = 2 * 60_000;
const MAX_PAGES = 30;
// One webcam photo per 20 seconds at most, and a cap for very long tests.
const SHOT_GAP_MS = 20_000;
const MAX_SHOTS = 720;

// Starts a test, or returns to the student's sitting if they already have one.
export async function startMockTest(formData: FormData) {
  const { student } = await requireOnboardedStudent();
  const testId = z.uuid().safeParse(formData.get("testId"));
  if (!testId.success) redirect("/student/exams");
  const test = await getVisibleMockTest(student.id, testId.data);
  if (!test) redirect("/student/exams");

  const [existing] = await db
    .select({ id: s.mockAttempts.id })
    .from(s.mockAttempts)
    .where(and(eq(s.mockAttempts.testId, test.id), eq(s.mockAttempts.studentId, student.id)))
    .limit(1);
  if (existing) redirect(`/student/exams/${existing.id}`);
  if (mockState(test, null) !== "open") redirect("/student/exams");

  const questions = await listMockQuestions(test.id);
  if (!questions.length) redirect("/student/exams");
  const order = questions.map((q) => q.id);
  if (test.shuffle) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  // The time allowed, but never past the test's closing time.
  const end = Date.now() + test.durationMinutes * 60 * 1000;
  const deadlineAt = new Date(test.closesAt ? Math.min(end, test.closesAt.getTime()) : end);

  const [attempt] = await db
    .insert(s.mockAttempts)
    .values({ testId: test.id, studentId: student.id, questionOrder: order, deadlineAt })
    // A double click starts one sitting, not two.
    .onConflictDoNothing()
    .returning({ id: s.mockAttempts.id });
  if (attempt) redirect(`/student/exams/${attempt.id}`);
  const [again] = await db
    .select({ id: s.mockAttempts.id })
    .from(s.mockAttempts)
    .where(and(eq(s.mockAttempts.testId, test.id), eq(s.mockAttempts.studentId, student.id)))
    .limit(1);
  redirect(again ? `/student/exams/${again.id}` : "/student/exams");
}

const answerSchema = z.object({
  attemptId: z.uuid(),
  questionId: z.uuid(),
  choice: z.number().int().min(0).max(5).nullable(),
  review: z.boolean(),
});

export type SaveResult = { ok: true } | { ok: false; reason: "closed" | "invalid" };

// Saves one answer as the student goes. Called straight from the exam screen.
export async function saveMockAnswer(input: z.infer<typeof answerSchema>): Promise<SaveResult> {
  const { student } = await requireOnboardedStudent();
  const parsed = answerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { attemptId, questionId, choice, review } = parsed.data;

  return db.transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(s.mockAttempts)
      .where(and(eq(s.mockAttempts.id, attemptId), eq(s.mockAttempts.studentId, student.id)))
      .for("update")
      .limit(1);
    if (!attempt || attempt.submittedAt || attempt.deadlineAt.getTime() + GRACE_MS < Date.now()) return { ok: false, reason: "closed" } as const;
    if (!attempt.questionOrder.includes(questionId)) return { ok: false, reason: "invalid" } as const;
    if (choice !== null) {
      const [question] = await tx.select({ options: s.mockQuestions.options }).from(s.mockQuestions).where(eq(s.mockQuestions.id, questionId)).limit(1);
      if (!question || choice >= question.options.length) return { ok: false, reason: "invalid" } as const;
    }

    const answers = { ...attempt.answers };
    if (choice === null) delete answers[questionId];
    else answers[questionId] = choice;
    const marked = new Set(attempt.review);
    if (review) marked.add(questionId);
    else marked.delete(questionId);
    await tx.update(s.mockAttempts).set({ answers, review: [...marked] }).where(eq(s.mockAttempts.id, attempt.id));
    return { ok: true } as const;
  });
}

// Submits a multiple choice test. The answers on screen come along too, so the last one
// counts even if its own save hadn't reached the server. The exam screen reloads itself
// afterwards to show the result.
export async function submitMockTest(formData: FormData) {
  const { student } = await requireOnboardedStudent();
  const attemptId = z.uuid().safeParse(formData.get("attemptId"));
  if (!attemptId.success) return;
  let onScreen: Record<string, number> = {};
  try {
    const raw = JSON.parse(String(formData.get("answers") ?? "{}")) as unknown;
    if (raw && typeof raw === "object") onScreen = raw as Record<string, number>;
  } catch {
    // A broken copy is ignored; the saved answers still count.
  }

  await db.transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(s.mockAttempts)
      .where(and(eq(s.mockAttempts.id, attemptId.data), eq(s.mockAttempts.studentId, student.id)))
      .for("update")
      .limit(1);
    if (!attempt || attempt.submittedAt) return;
    if (attempt.deadlineAt.getTime() + GRACE_MS >= Date.now()) {
      const questions = await listMockQuestions(attempt.testId, tx);
      const answers = { ...attempt.answers };
      for (const q of questions) {
        const choice = onScreen[q.id];
        if (Number.isInteger(choice) && choice >= 0 && choice < q.options.length) answers[q.id] = choice;
      }
      await tx.update(s.mockAttempts).set({ answers }).where(eq(s.mockAttempts.id, attempt.id));
    }
    await gradeAttempt(tx, attempt.id);
  });
}

// ---------------------------------------------------------------- written tests and webcam

// The student's own sitting that is still open, with its test. `extraMs` lets a slow
// upload finish just after the time ends.
async function openSitting(attemptId: unknown, extraMs: number) {
  const { user, student } = await requireOnboardedStudent();
  const id = z.uuid().safeParse(attemptId);
  if (!id.success) return null;
  const [row] = await db
    .select({ attempt: s.mockAttempts, test: s.mockTests })
    .from(s.mockAttempts)
    .innerJoin(s.mockTests, eq(s.mockTests.id, s.mockAttempts.testId))
    .where(and(eq(s.mockAttempts.id, id.data), eq(s.mockAttempts.studentId, student.id)))
    .limit(1);
  if (!row || row.attempt.submittedAt) return null;
  if (attemptEndsAt(row.test, row.attempt).getTime() + extraMs < Date.now()) return null;
  return { user, ...row };
}

export type AnswerPage = { id: string; url: string; isPdf: boolean };
export type PageResult = { ok: true; pages: AnswerPage[] } | { ok: false; message: string };

async function pagesOf(attemptId: string): Promise<AnswerPage[]> {
  const rows = await db
    .select({ id: s.mockAttemptFiles.fileId, mimeType: s.uploadedFiles.mimeType })
    .from(s.mockAttemptFiles)
    .innerJoin(s.uploadedFiles, eq(s.uploadedFiles.id, s.mockAttemptFiles.fileId))
    .where(and(eq(s.mockAttemptFiles.attemptId, attemptId), isNotNull(s.mockAttemptFiles.position)))
    .orderBy(s.mockAttemptFiles.position);
  return rows.map((r) => ({ id: r.id, url: `/files/${r.id}`, isPdf: r.mimeType === "application/pdf" }));
}

const CLOSED = "The time for this test is over, so no more pages can be added.";

// Adds one page (a photo or a PDF) to the end of the answer sheet.
export async function uploadAnswerPage(formData: FormData): Promise<PageResult> {
  const sitting = await openSitting(formData.get("attemptId"), UPLOAD_GRACE_MS);
  if (!sitting) return { ok: false, message: CLOSED };
  if (sitting.test.kind !== "written") return { ok: false, message: "This test has no answer sheet." };
  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) return { ok: false, message: "Choose a photo or PDF of your answers." };
  const [{ n }] = await db
    .select({ n: count() })
    .from(s.mockAttemptFiles)
    .where(and(eq(s.mockAttemptFiles.attemptId, sitting.attempt.id), isNotNull(s.mockAttemptFiles.position)));
  if (n >= MAX_PAGES) return { ok: false, message: `Up to ${MAX_PAGES} pages per test.` };

  let url: string;
  try {
    url = await saveUpload(file, "answer_sheet", { uploadedBy: sitting.user.id, ownerUserId: sitting.user.id });
  } catch (err) {
    if (err instanceof UploadError) return { ok: false, message: err.message };
    throw err;
  }
  const fileId = fileIdFromUrl(url)!;
  await db.transaction(async (tx) => {
    // Locks the sitting so two pages uploaded together get different page numbers.
    await tx.select({ id: s.mockAttempts.id }).from(s.mockAttempts).where(eq(s.mockAttempts.id, sitting.attempt.id)).for("update");
    const [{ last }] = await tx.select({ last: max(s.mockAttemptFiles.position) }).from(s.mockAttemptFiles).where(eq(s.mockAttemptFiles.attemptId, sitting.attempt.id));
    await tx.insert(s.mockAttemptFiles).values({ attemptId: sitting.attempt.id, fileId, position: (last ?? 0) + 1 });
  });
  return { ok: true, pages: await pagesOf(sitting.attempt.id) };
}

const pageInput = z.object({ attemptId: z.uuid(), fileId: z.uuid() });

export async function removeAnswerPage(input: z.infer<typeof pageInput>): Promise<PageResult> {
  const parsed = pageInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Page not found." };
  const sitting = await openSitting(parsed.data.attemptId, UPLOAD_GRACE_MS);
  if (!sitting) return { ok: false, message: CLOSED };
  const [link] = await db
    .delete(s.mockAttemptFiles)
    .where(and(eq(s.mockAttemptFiles.attemptId, sitting.attempt.id), eq(s.mockAttemptFiles.fileId, parsed.data.fileId), isNotNull(s.mockAttemptFiles.position)))
    .returning({ fileId: s.mockAttemptFiles.fileId });
  if (link) await deleteUploadsById([link.fileId]);
  await renumber(sitting.attempt.id);
  return { ok: true, pages: await pagesOf(sitting.attempt.id) };
}

// Moves a page one place up or down.
export async function moveAnswerPage(input: z.infer<typeof pageInput> & { up: boolean }): Promise<PageResult> {
  const parsed = pageInput.extend({ up: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Page not found." };
  const sitting = await openSitting(parsed.data.attemptId, UPLOAD_GRACE_MS);
  if (!sitting) return { ok: false, message: CLOSED };
  const pages = await pagesOf(sitting.attempt.id);
  const from = pages.findIndex((p) => p.id === parsed.data.fileId);
  const to = from + (parsed.data.up ? -1 : 1);
  if (from >= 0 && to >= 0 && to < pages.length) {
    [pages[from], pages[to]] = [pages[to], pages[from]];
    await renumber(sitting.attempt.id, pages.map((p) => p.id));
  }
  return { ok: true, pages: await pagesOf(sitting.attempt.id) };
}

// Numbers the pages 1, 2, 3... in the given order, or in their current order.
async function renumber(attemptId: string, order?: string[]) {
  const ids = order ?? (await pagesOf(attemptId)).map((p) => p.id);
  await db.transaction(async (tx) => {
    for (const [i, fileId] of ids.entries()) {
      await tx.update(s.mockAttemptFiles).set({ position: i + 1 }).where(and(eq(s.mockAttemptFiles.attemptId, attemptId), eq(s.mockAttemptFiles.fileId, fileId)));
    }
  });
}

export type SubmitResult = { ok: true } | { ok: false; message: string };

// Hands in the answer sheet. It goes to one checker straight away.
export async function submitWrittenTest(formData: FormData): Promise<SubmitResult> {
  const sitting = await openSitting(formData.get("attemptId"), UPLOAD_GRACE_MS);
  if (!sitting) return { ok: true };
  const [{ n }] = await db
    .select({ n: count() })
    .from(s.mockAttemptFiles)
    .where(and(eq(s.mockAttemptFiles.attemptId, sitting.attempt.id), isNotNull(s.mockAttemptFiles.position)));
  if (!n) return { ok: false, message: "Add at least one page of your answers first." };
  await db.transaction((tx) => finishWrittenAttempt(tx, sitting.attempt.id));
  return { ok: true };
}

// Called when the clock runs out on screen. Pages already uploaded are handed in.
export async function closeWrittenTest(formData: FormData) {
  const sitting = await openSitting(formData.get("attemptId"), UPLOAD_GRACE_MS);
  if (!sitting || attemptEndsAt(sitting.test, sitting.attempt).getTime() > Date.now() + 5_000) return;
  await db.transaction((tx) => finishWrittenAttempt(tx, sitting.attempt.id));
}

export type ShotResult = { ok: true } | { ok: false; reason: "closed" | "too_soon" | "invalid" };

// Saves one webcam photo taken during the test.
export async function saveWebcamShot(formData: FormData): Promise<ShotResult> {
  const sitting = await openSitting(formData.get("attemptId"), GRACE_MS);
  if (!sitting) return { ok: false, reason: "closed" };
  if (!sitting.test.webcam) return { ok: false, reason: "invalid" };
  const photo = formData.get("photo");
  if (!(photo instanceof File) || !photo.size) return { ok: false, reason: "invalid" };

  const [last] = await db
    .select({ at: s.mockAttemptFiles.createdAt, n: sql<number>`count(*) over ()`.mapWith(Number) })
    .from(s.mockAttemptFiles)
    .where(and(eq(s.mockAttemptFiles.attemptId, sitting.attempt.id), isNull(s.mockAttemptFiles.position)))
    .orderBy(desc(s.mockAttemptFiles.createdAt))
    .limit(1);
  if (last && (Date.now() - last.at.getTime() < SHOT_GAP_MS || last.n >= MAX_SHOTS)) return { ok: false, reason: "too_soon" };

  let url: string;
  try {
    url = await saveUpload(photo, "webcam", { uploadedBy: sitting.user.id, ownerUserId: sitting.user.id });
  } catch (err) {
    if (err instanceof UploadError) return { ok: false, reason: "invalid" };
    throw err;
  }
  await db.insert(s.mockAttemptFiles).values({ attemptId: sitting.attempt.id, fileId: fileIdFromUrl(url)!, position: null });
  return { ok: true };
}

// Notes when the camera stops or starts again during a webcam test.
export async function reportCamera(input: { attemptId: string; event: "off" | "on" }) {
  const parsed = z.object({ attemptId: z.uuid(), event: z.enum(["off", "on"]) }).safeParse(input);
  if (!parsed.success) return;
  const sitting = await openSitting(parsed.data.attemptId, GRACE_MS);
  if (!sitting || !sitting.test.webcam) return;
  const events = sitting.attempt.cameraEvents;
  // Repeats of the same news and very long lists add nothing.
  if (events.at(-1)?.event === parsed.data.event || events.length >= 200) return;
  if (!events.length && parsed.data.event === "on") return;
  await db
    .update(s.mockAttempts)
    .set({ cameraEvents: sql`${s.mockAttempts.cameraEvents} || ${JSON.stringify([{ at: new Date().toISOString(), event: parsed.data.event }])}::jsonb` })
    .where(eq(s.mockAttempts.id, sitting.attempt.id));
}
