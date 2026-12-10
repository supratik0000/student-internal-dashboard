import "server-only";
import { and, asc, count, desc, eq, getTableColumns, inArray, isNull, isNotNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema as s } from "@/db";
import type { Tx } from "@/lib/domain/codes";
import { assignChecker } from "@/lib/data/paper-checking";

// Callers must check the user's role before calling these.

export type MockTest = typeof s.mockTests.$inferSelect;
export type MockQuestion = typeof s.mockQuestions.$inferSelect;
export type MockAttempt = typeof s.mockAttempts.$inferSelect;

// Where a test stands for one student right now.
export type MockState = "upcoming" | "open" | "in_progress" | "submitted" | "closed";

type Timing = Pick<MockTest, "opensAt" | "closesAt" | "kind" | "uploadMinutes">;

const questionCount = sql<number>`(select count(*)::int from ${s.mockQuestions} q where q.test_id = ${s.mockTests}.id)`;

// Published tests a student may take: for everyone, for the course of a batch they are or
// were in, or for that batch. Dropped batches don't count.
function visibleTo(studentId: string) {
  const batchIds = db
    .select({ id: s.enrollments.batchId })
    .from(s.enrollments)
    .where(and(eq(s.enrollments.studentId, studentId), inArray(s.enrollments.status, ["active", "completed"])));
  const courseIds = db.select({ id: s.batches.courseId }).from(s.batches).where(inArray(s.batches.id, batchIds));
  return and(
    eq(s.mockTests.isPublished, true),
    or(
      and(isNull(s.mockTests.courseId), isNull(s.mockTests.batchId)),
      inArray(s.mockTests.batchId, batchIds),
      and(isNull(s.mockTests.batchId), inArray(s.mockTests.courseId, courseIds)),
    ),
  );
}

// When a sitting finally closes. Written tests get extra minutes after the writing time to
// photograph and upload the answer sheets.
export function attemptEndsAt(test: Pick<MockTest, "kind" | "uploadMinutes">, attempt: Pick<MockAttempt, "deadlineAt">) {
  const extra = test.kind === "written" ? test.uploadMinutes * 60 * 1000 : 0;
  return new Date(attempt.deadlineAt.getTime() + extra);
}

export function mockState(test: Timing, attempt: Pick<MockAttempt, "submittedAt" | "deadlineAt"> | null): MockState {
  const now = Date.now();
  if (attempt?.submittedAt) return "submitted";
  if (attempt) return attemptEndsAt(test, attempt).getTime() > now ? "in_progress" : "submitted";
  if (test.opensAt && test.opensAt.getTime() > now) return "upcoming";
  if (test.closesAt && test.closesAt.getTime() <= now) return "closed";
  return "open";
}

// The tests a student can see, newest first, each with their own attempt if any.
export async function listStudentMockTests(studentId: string) {
  const tests = await db
    .select({ ...getTableColumns(s.mockTests), questions: questionCount, courseName: s.courses.name, batchName: s.batches.name })
    .from(s.mockTests)
    .leftJoin(s.courses, eq(s.courses.id, s.mockTests.courseId))
    .leftJoin(s.batches, eq(s.batches.id, s.mockTests.batchId))
    .where(visibleTo(studentId))
    .orderBy(desc(s.mockTests.createdAt));
  const withQuestions = tests.filter((t) => t.questions > 0);
  const attempts = withQuestions.length
    ? await db
        .select()
        .from(s.mockAttempts)
        .where(and(eq(s.mockAttempts.studentId, studentId), inArray(s.mockAttempts.testId, withQuestions.map((t) => t.id))))
    : [];
  return withQuestions.map((test) => {
    const attempt = attempts.find((a) => a.testId === test.id) ?? null;
    return { ...test, attempt, state: mockState(test, attempt) };
  });
}

// A published test this student may take, or null.
export async function getVisibleMockTest(studentId: string, testId: string) {
  const [test] = await db.select().from(s.mockTests).where(and(eq(s.mockTests.id, testId), visibleTo(studentId))).limit(1);
  return test ?? null;
}

export async function listMockQuestions(testId: string, tx: Tx | typeof db = db) {
  return tx.select().from(s.mockQuestions).where(eq(s.mockQuestions.testId, testId)).orderBy(asc(s.mockQuestions.position), asc(s.mockQuestions.createdAt));
}

// Works out the score of a multiple choice test and closes the attempt. Safe to call twice:
// a submitted attempt is left as it is. Wrong answers lose the test's negative marks;
// skipped ones lose nothing.
export async function gradeAttempt(tx: Tx, attemptId: string) {
  const [attempt] = await tx.select().from(s.mockAttempts).where(eq(s.mockAttempts.id, attemptId)).for("update").limit(1);
  if (!attempt || attempt.submittedAt) return attempt ?? null;
  const [test] = await tx.select({ negativeMarks: s.mockTests.negativeMarks }).from(s.mockTests).where(eq(s.mockTests.id, attempt.testId));
  const questions = await listMockQuestions(attempt.testId, tx);
  const penalty = Number(test?.negativeMarks ?? 0);

  let score = 0;
  let max = 0;
  let correct = 0;
  let wrong = 0;
  for (const q of questions) {
    max += Number(q.marks);
    const chosen = attempt.answers[q.id];
    if (chosen === undefined) continue;
    if (chosen === q.correctIndex) {
      score += Number(q.marks);
      correct++;
    } else {
      score -= penalty;
      wrong++;
    }
  }
  // The clock may have run out before the student pressed submit.
  const now = new Date();
  const [saved] = await tx
    .update(s.mockAttempts)
    .set({
      submittedAt: now < attempt.deadlineAt ? now : attempt.deadlineAt,
      score: score.toFixed(2),
      maxScore: max.toFixed(2),
      correct,
      wrong,
    })
    .where(eq(s.mockAttempts.id, attempt.id))
    .returning();
  return saved;
}

// Closes a written test's sitting. With answer pages it goes to a checker; with none it is
// marked zero, as a blank paper would be. Safe to call twice.
export async function finishWrittenAttempt(tx: Tx, attemptId: string) {
  const [attempt] = await tx.select().from(s.mockAttempts).where(eq(s.mockAttempts.id, attemptId)).for("update").limit(1);
  if (!attempt || attempt.submittedAt) return attempt ?? null;
  const [test] = await tx.select({ kind: s.mockTests.kind, uploadMinutes: s.mockTests.uploadMinutes }).from(s.mockTests).where(eq(s.mockTests.id, attempt.testId));
  const questions = await listMockQuestions(attempt.testId, tx);
  const max = questions.reduce((a, q) => a + Number(q.marks), 0);
  const [{ pages }] = await tx
    .select({ pages: count() })
    .from(s.mockAttemptFiles)
    .where(and(eq(s.mockAttemptFiles.attemptId, attempt.id), isNotNull(s.mockAttemptFiles.position)));

  const now = new Date();
  const endsAt = test ? attemptEndsAt(test, attempt) : attempt.deadlineAt;
  const submittedAt = now < endsAt ? now : endsAt;
  if (!pages) {
    const [saved] = await tx
      .update(s.mockAttempts)
      .set({ submittedAt, checkedAt: now, score: "0.00", maxScore: max.toFixed(2), remark: "No answer sheet was uploaded." })
      .where(eq(s.mockAttempts.id, attempt.id))
      .returning();
    return saved;
  }
  await tx.update(s.mockAttempts).set({ submittedAt, maxScore: max.toFixed(2) }).where(eq(s.mockAttempts.id, attempt.id));
  await assignChecker(tx, attempt.id);
  const [saved] = await tx.select().from(s.mockAttempts).where(eq(s.mockAttempts.id, attempt.id));
  return saved;
}

// Closes sittings whose time ran out while the student was away, so their papers still
// reach a checker. Pass a test to close only its sittings. Returns how many were closed.
export async function closeExpiredSittings(testId?: string) {
  const expired = await db
    .select({ id: s.mockAttempts.id, kind: s.mockTests.kind })
    .from(s.mockAttempts)
    .innerJoin(s.mockTests, eq(s.mockTests.id, s.mockAttempts.testId))
    .where(
      and(
        isNull(s.mockAttempts.submittedAt),
        testId ? eq(s.mockAttempts.testId, testId) : undefined,
        sql`${s.mockAttempts.deadlineAt} + (case when ${s.mockTests.kind} = 'written' then ${s.mockTests.uploadMinutes} else 0 end) * interval '1 minute' <= now()`,
      ),
    )
    .limit(500);
  for (const a of expired) {
    await db.transaction((tx) => (a.kind === "written" ? finishWrittenAttempt(tx, a.id) : gradeAttempt(tx, a.id)));
  }
  return expired.length;
}

// One of this student's attempts with its test. An attempt whose time ran out is closed
// here, so a student who closed the page still gets a result.
export async function getStudentAttempt(studentId: string, attemptId: string) {
  const [row] = await db
    .select({ attempt: s.mockAttempts, test: s.mockTests })
    .from(s.mockAttempts)
    .innerJoin(s.mockTests, eq(s.mockTests.id, s.mockAttempts.testId))
    .where(and(eq(s.mockAttempts.id, attemptId), eq(s.mockAttempts.studentId, studentId)))
    .limit(1);
  if (!row) return null;
  const endsAt = attemptEndsAt(row.test, row.attempt);
  if (!row.attempt.submittedAt && endsAt.getTime() <= Date.now()) {
    const closed = await db.transaction((tx) => (row.test.kind === "written" ? finishWrittenAttempt(tx, attemptId) : gradeAttempt(tx, attemptId)));
    if (closed) row.attempt = closed;
  }
  return {
    ...row,
    // Writing time left, and time left until the sitting closes (they differ for written tests).
    remainingMs: Math.max(row.attempt.deadlineAt.getTime() - Date.now(), 0),
    closesInMs: Math.max(endsAt.getTime() - Date.now(), 0),
  };
}

// The student's place among everyone with a score on this test: 1 is the top score.
export async function attemptRank(testId: string, score: string | null) {
  if (score === null) return null;
  const [above] = await db
    .select({ n: count() })
    .from(s.mockAttempts)
    .where(and(eq(s.mockAttempts.testId, testId), isNotNull(s.mockAttempts.submittedAt), sql`${s.mockAttempts.score} > ${score}`));
  const [all] = await db
    .select({ n: count() })
    .from(s.mockAttempts)
    .where(and(eq(s.mockAttempts.testId, testId), isNotNull(s.mockAttempts.submittedAt), isNotNull(s.mockAttempts.score)));
  return { rank: above.n + 1, of: all.n };
}

// A sitting's answer pages in order, and its webcam photos, oldest first.
export async function listAttemptFiles(attemptId: string) {
  const rows = await db
    .select({ fileId: s.mockAttemptFiles.fileId, position: s.mockAttemptFiles.position, createdAt: s.mockAttemptFiles.createdAt, mimeType: s.uploadedFiles.mimeType, name: s.uploadedFiles.originalName })
    .from(s.mockAttemptFiles)
    .innerJoin(s.uploadedFiles, eq(s.uploadedFiles.id, s.mockAttemptFiles.fileId))
    .where(eq(s.mockAttemptFiles.attemptId, attemptId))
    .orderBy(asc(s.mockAttemptFiles.position), asc(s.mockAttemptFiles.createdAt));
  const file = (r: (typeof rows)[number]) => ({ id: r.fileId, url: `/files/${r.fileId}`, isPdf: r.mimeType === "application/pdf", name: r.name, at: r.createdAt });
  return {
    pages: rows.filter((r) => r.position !== null).map(file),
    shots: rows.filter((r) => r.position === null).map(file),
  };
}

// ---------------------------------------------------------------- admin

// Where a test's window stands, ignoring any one student.
export function windowState(test: Timing) {
  return mockState(test, null);
}

// A time as a datetime-local value in India time, for a form.
export function toLocalInput(value: Date | null) {
  return value ? new Date(value.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 16) : "";
}

export async function listMockTestsForAdmin() {
  return db
    .select({
      ...getTableColumns(s.mockTests),
      questions: questionCount,
      attempts: sql<number>`(select count(*)::int from ${s.mockAttempts} a where a.test_id = ${s.mockTests}.id and a.submitted_at is not null)`,
      toCheck: sql<number>`(select count(*)::int from ${s.mockAttempts} a where a.test_id = ${s.mockTests}.id and a.submitted_at is not null and a.checked_at is null and ${s.mockTests}.kind = 'written')`,
      courseName: s.courses.name,
      batchName: s.batches.name,
    })
    .from(s.mockTests)
    .leftJoin(s.courses, eq(s.courses.id, s.mockTests.courseId))
    .leftJoin(s.batches, eq(s.batches.id, s.mockTests.batchId))
    .orderBy(desc(s.mockTests.createdAt));
}

export async function getMockTest(id: string) {
  const [row] = await db
    .select({ ...getTableColumns(s.mockTests), courseName: s.courses.name, batchName: s.batches.name })
    .from(s.mockTests)
    .leftJoin(s.courses, eq(s.courses.id, s.mockTests.courseId))
    .leftJoin(s.batches, eq(s.batches.id, s.mockTests.batchId))
    .where(eq(s.mockTests.id, id))
    .limit(1);
  return row ?? null;
}

const checker = alias(s.users, "checker");

// Everyone who started the test, best score first. Pass a branch for branch admins.
export async function listMockResults(testId: string, branchId?: string) {
  return db
    .select({
      id: s.mockAttempts.id,
      studentId: s.students.id,
      branchId: s.students.branchId,
      name: s.users.name,
      studentCode: s.students.studentCode,
      startedAt: s.mockAttempts.startedAt,
      submittedAt: s.mockAttempts.submittedAt,
      deadlineAt: s.mockAttempts.deadlineAt,
      score: s.mockAttempts.score,
      maxScore: s.mockAttempts.maxScore,
      correct: s.mockAttempts.correct,
      wrong: s.mockAttempts.wrong,
      checkerId: s.mockAttempts.checkerId,
      checkerName: checker.name,
      checkedAt: s.mockAttempts.checkedAt,
      remark: s.mockAttempts.remark,
      cameraOff: sql<number>`(select count(*)::int from jsonb_array_elements(${s.mockAttempts.cameraEvents}) e where e->>'event' = 'off')`,
      pages: sql<number>`(select count(*)::int from ${s.mockAttemptFiles} f where f.attempt_id = ${s.mockAttempts.id} and f.position is not null)`,
      shots: sql<number>`(select count(*)::int from ${s.mockAttemptFiles} f where f.attempt_id = ${s.mockAttempts.id} and f.position is null)`,
    })
    .from(s.mockAttempts)
    .innerJoin(s.students, eq(s.students.id, s.mockAttempts.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .leftJoin(checker, eq(checker.id, s.mockAttempts.checkerId))
    .where(and(eq(s.mockAttempts.testId, testId), branchId ? eq(s.students.branchId, branchId) : undefined))
    .orderBy(sql`${s.mockAttempts.score} desc nulls last`, asc(s.mockAttempts.submittedAt));
}
