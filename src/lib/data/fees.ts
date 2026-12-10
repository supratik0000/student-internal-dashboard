import "server-only";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, lt, lte, or, sql, sum } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema as s } from "@/db";
import { todayIST } from "@/lib/format";
import { PAGE_SIZE, pageOffset } from "@/lib/pagination";

// Callers must check the user's role with requireUser() before calling these.

// What a due really costs. Every fee total uses this, so the screens agree.
export const duePayable = sql<number>`${s.feeDues.amount} - ${s.feeDues.discount} + ${s.feeDues.lateFee}`;

const batchBranch = alias(s.branches, "batch_branch");

export async function listDuesForStudent(studentId: string) {
  return db
    .select()
    .from(s.feeDues)
    .where(eq(s.feeDues.studentId, studentId))
    .orderBy(asc(s.feeDues.dueDate));
}

export type DueFilter = "unpaid" | "overdue" | "paid" | "all" | "upcoming";

// One page of dues, plus the count and total of every matching due.
export async function listFeeDues(filters: {
  status?: DueFilter;
  q?: string;
  from?: string;
  to?: string;
  branchId?: string;
  batchId?: string;
  courseId?: string;
  sessionId?: string;
  page?: number;
  pageSize?: number;
}) {
  const today = todayIST();
  const conditions = [];
  switch (filters.status ?? "unpaid") {
    case "unpaid":
      conditions.push(eq(s.feeDues.status, "unpaid"));
      break;
    case "overdue":
      conditions.push(eq(s.feeDues.status, "unpaid"), lt(s.feeDues.dueDate, today));
      break;
    case "upcoming":
      conditions.push(eq(s.feeDues.status, "unpaid"), gte(s.feeDues.dueDate, today));
      break;
    case "paid":
      conditions.push(eq(s.feeDues.status, "paid"));
      break;
  }
  if (filters.q) {
    const q = `%${filters.q.trim()}%`;
    conditions.push(or(ilike(s.users.name, q), ilike(s.users.phone, q), ilike(s.students.studentCode, q)));
  }
  const dateCol = filters.status === "paid" ? s.feeDues.paidOn : s.feeDues.dueDate;
  if (filters.from) conditions.push(gte(dateCol, filters.from));
  if (filters.to) conditions.push(lte(dateCol, filters.to));
  if (filters.branchId) conditions.push(eq(s.students.branchId, filters.branchId));
  if (filters.batchId || filters.courseId || filters.sessionId) {
    conditions.push(
      inArray(
        s.feeDues.enrollmentId,
        db
          .select({ id: s.enrollments.id })
          .from(s.enrollments)
          .innerJoin(s.batches, eq(s.batches.id, s.enrollments.batchId))
          .where(
            and(
              filters.batchId ? eq(s.batches.id, filters.batchId) : undefined,
              filters.courseId ? eq(s.batches.courseId, filters.courseId) : undefined,
              filters.sessionId ? eq(s.batches.sessionId, filters.sessionId) : undefined,
            ),
          ),
      ),
    );
  }

  const where = and(...conditions);
  const pageSize = filters.pageSize ?? PAGE_SIZE;

  const [rows, [summary]] = await Promise.all([
    db
      .select({
        id: s.feeDues.id,
        title: s.feeDues.title,
        amount: s.feeDues.amount,
        discount: s.feeDues.discount,
        lateFee: s.feeDues.lateFee,
        lateFeeWaived: s.feeDues.lateFeeWaived,
        dueDate: s.feeDues.dueDate,
        status: s.feeDues.status,
        paidOn: s.feeDues.paidOn,
        receiptNo: s.feeDues.receiptNo,
        studentId: s.students.id,
        studentName: s.users.name,
        phone: s.users.phone,
        studentCode: s.students.studentCode,
      })
      .from(s.feeDues)
      .innerJoin(s.students, eq(s.students.id, s.feeDues.studentId))
      .innerJoin(s.users, eq(s.users.id, s.students.userId))
      .where(where)
      // The id keeps the order fixed between pages when dates are equal.
      .orderBy(filters.status === "paid" ? desc(s.feeDues.paidOn) : asc(s.feeDues.dueDate), asc(s.feeDues.id))
      .limit(pageSize)
      .offset(pageOffset(filters.page ?? 1, pageSize)),
    db
      .select({ n: count(), total: sum(duePayable) })
      .from(s.feeDues)
      .innerJoin(s.students, eq(s.students.id, s.feeDues.studentId))
      .innerJoin(s.users, eq(s.users.id, s.students.userId))
      .where(where),
  ]);

  return { rows, count: summary.n, total: Number(summary.total ?? 0) };
}

// A paid due with its receipt number, or null. Check canViewStudentFees() before
// showing it. The branch is the batch's when there is one, as on the receipt number.
export async function getReceipt(dueId: string) {
  const [row] = await db
    .select({
      id: s.feeDues.id,
      title: s.feeDues.title,
      amount: s.feeDues.amount,
      discount: s.feeDues.discount,
      lateFee: s.feeDues.lateFee,
      paidOn: s.feeDues.paidOn,
      receiptNo: s.feeDues.receiptNo,
      student: {
        id: s.students.id,
        userId: s.students.userId,
        branchId: s.students.branchId,
        name: s.users.name,
        phone: s.users.phone,
        code: s.students.studentCode,
      },
      batchName: s.batches.name,
      courseName: s.courses.name,
      branchName: sql<string | null>`coalesce(${batchBranch.name}, ${s.branches.name})`,
    })
    .from(s.feeDues)
    .innerJoin(s.students, eq(s.students.id, s.feeDues.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .leftJoin(s.enrollments, eq(s.enrollments.id, s.feeDues.enrollmentId))
    .leftJoin(s.batches, eq(s.batches.id, s.enrollments.batchId))
    .leftJoin(s.courses, eq(s.courses.id, s.batches.courseId))
    .leftJoin(batchBranch, eq(batchBranch.id, s.batches.branchId))
    .leftJoin(s.branches, eq(s.branches.id, s.students.branchId))
    .where(and(eq(s.feeDues.id, dueId), eq(s.feeDues.status, "paid"), isNotNull(s.feeDues.receiptNo)))
    .limit(1);
  return row ?? null;
}

// Enabled plans only, for the enrollment forms.
export async function listFeePlans() {
  return db
    .select({
      id: s.feePlans.id,
      name: s.feePlans.name,
      type: s.feePlans.type,
      totalAmount: s.feePlans.totalAmount,
      instalmentCount: s.feePlans.instalmentCount,
      advanceAmount: s.feePlans.advanceAmount,
      courseId: s.courses.id,
      courseName: s.courses.name,
    })
    .from(s.feePlans)
    .innerJoin(s.courses, eq(s.courses.id, s.feePlans.courseId))
    .where(eq(s.feePlans.isActive, true))
    .orderBy(asc(s.courses.name), asc(s.feePlans.totalAmount));
}
