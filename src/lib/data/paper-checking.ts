import "server-only";
import { and, asc, count, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Tx } from "@/lib/domain/codes";

// Written test papers are shared out automatically: each submitted paper goes to the one
// checker with the fewest papers waiting, and only that checker sees it until it is marked.
// Checkers are the super admins, the admins of the student's branch, and the teachers of
// the student's batch (the batch or course the test is for, if it is for one).

export const CHECKER_ROLES = ["super_admin", "branch_admin", "teacher"] as const;

export type Checker = { id: string; name: string; role: "super_admin" | "branch_admin" | "teacher"; pending: number };

// Everyone who may check this sitting's paper, least busy first.
export async function eligibleCheckers(attemptId: string, tx: Tx | typeof db = db): Promise<Checker[]> {
  const { rows } = await tx.execute<Checker & { for_test: number }>(sql`
    select u.id, u.name, u.role::text as role,
      (select count(*)::int from mock_attempts p where p.checker_id = u.id and p.checked_at is null and p.submitted_at is not null) as pending,
      (select count(*)::int from mock_attempts p where p.checker_id = u.id and p.test_id = a.test_id) as for_test
    from mock_attempts a
    join mock_tests t on t.id = a.test_id
    join students st on st.id = a.student_id
    join users u on u.is_active
    where a.id = ${attemptId}
      and (
        u.role = 'super_admin'
        or (u.role = 'branch_admin' and st.branch_id is not null and u.branch_id = st.branch_id)
        or (u.role = 'teacher' and exists (
          select 1 from teachers te
          join batches b on b.teacher_id = te.id
          join enrollments e on e.batch_id = b.id and e.student_id = a.student_id and e.status in ('active', 'completed')
          where te.user_id = u.id
            and (t.batch_id is null or b.id = t.batch_id)
            and (t.course_id is null or b.course_id = t.course_id)
        ))
      )
    order by pending, for_test, random()
  `);
  return rows.map((c) => ({ id: c.id, name: c.name, role: c.role, pending: Number(c.pending) }));
}

// Gives a submitted paper to the least busy checker. Papers are shared out one at a time,
// so two submitted together can't both land on the same "least busy" checker.
export async function assignChecker(tx: Tx, attemptId: string, skipUserId?: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('mock-paper-checking'))`);
  const pick = (await eligibleCheckers(attemptId, tx)).find((c) => c.id !== skipUserId);
  await tx
    .update(s.mockAttempts)
    .set({ checkerId: pick?.id ?? null, assignedAt: pick ? new Date() : null })
    .where(eq(s.mockAttempts.id, attemptId));
  return pick ?? null;
}

// A disabled login can't check, so its waiting papers move to someone else.
export async function reassignPapersOf(tx: Tx, userId: string) {
  const waiting = await tx
    .select({ id: s.mockAttempts.id })
    .from(s.mockAttempts)
    .where(and(eq(s.mockAttempts.checkerId, userId), isNull(s.mockAttempts.checkedAt), isNotNull(s.mockAttempts.submittedAt)));
  for (const w of waiting) await assignChecker(tx, w.id, userId);
  return waiting.length;
}

// Papers given to this checker: waiting ones oldest first, or checked ones newest first.
export async function listPapersForChecker(userId: string, which: "waiting" | "checked", limit = 100) {
  return db
    .select({
      id: s.mockAttempts.id,
      testId: s.mockTests.id,
      testTitle: s.mockTests.title,
      studentName: s.users.name,
      studentCode: s.students.studentCode,
      submittedAt: s.mockAttempts.submittedAt,
      assignedAt: s.mockAttempts.assignedAt,
      checkedAt: s.mockAttempts.checkedAt,
      score: s.mockAttempts.score,
      maxScore: s.mockAttempts.maxScore,
      pages: sql<number>`(select count(*)::int from ${s.mockAttemptFiles} f where f.attempt_id = ${s.mockAttempts.id} and f.position is not null)`,
    })
    .from(s.mockAttempts)
    .innerJoin(s.mockTests, eq(s.mockTests.id, s.mockAttempts.testId))
    .innerJoin(s.students, eq(s.students.id, s.mockAttempts.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(
      and(
        eq(s.mockAttempts.checkerId, userId),
        isNotNull(s.mockAttempts.submittedAt),
        which === "waiting" ? isNull(s.mockAttempts.checkedAt) : isNotNull(s.mockAttempts.checkedAt),
      ),
    )
    .orderBy(which === "waiting" ? asc(s.mockAttempts.assignedAt) : desc(s.mockAttempts.checkedAt))
    .limit(limit);
}

export async function waitingPaperCount(userId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(s.mockAttempts)
    .where(and(eq(s.mockAttempts.checkerId, userId), isNull(s.mockAttempts.checkedAt), isNotNull(s.mockAttempts.submittedAt)));
  return row?.n ?? 0;
}

// One sitting with its test and student, for the checking and sitting pages. Callers decide
// who may see it.
export async function getSitting(attemptId: string) {
  const [row] = await db
    .select({
      attempt: s.mockAttempts,
      test: s.mockTests,
      student: { id: s.students.id, name: s.users.name, code: s.students.studentCode, branchId: s.students.branchId, userId: s.users.id },
    })
    .from(s.mockAttempts)
    .innerJoin(s.mockTests, eq(s.mockTests.id, s.mockAttempts.testId))
    .innerJoin(s.students, eq(s.students.id, s.mockAttempts.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(eq(s.mockAttempts.id, attemptId))
    .limit(1);
  if (!row) return null;
  const [person] = row.attempt.checkerId
    ? await db.select({ name: s.users.name }).from(s.users).where(eq(s.users.id, row.attempt.checkerId)).limit(1)
    : [];
  return { ...row, checkerName: person?.name ?? null };
}
