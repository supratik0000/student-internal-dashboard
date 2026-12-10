import "server-only";
import { and, count, eq, gte, lt, sum, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { todayIST } from "@/lib/format";
import { duePayable } from "./fees";
import type { StudentStatus } from "./types";

// Callers must check the user's role with requireUser() before calling these.

// Pass a branch to count only that branch's students and their fees.
export async function getAdminStats(branchId?: string) {
  const today = todayIST();
  const monthStart = `${today.slice(0, 7)}-01`;
  const dayStart = new Date(`${today}T00:00:00+05:30`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  const inBranch = branchId ? eq(s.students.branchId, branchId) : undefined;

  // Same sum as the Fees page, so the two always show the same figures.
  const feeTotals = (...conditions: SQL[]) =>
    db
      .select({ n: count(), total: sum(duePayable) })
      .from(s.feeDues)
      .innerJoin(s.students, eq(s.students.id, s.feeDues.studentId))
      .where(and(inBranch, ...conditions));

  const [students, dues, overdue, collected, demos] = await Promise.all([
    db
      .select({ status: s.students.status, n: count() })
      .from(s.students)
      .where(inBranch)
      .groupBy(s.students.status),
    feeTotals(eq(s.feeDues.status, "unpaid")),
    feeTotals(eq(s.feeDues.status, "unpaid"), lt(s.feeDues.dueDate, today)),
    feeTotals(eq(s.feeDues.status, "paid"), gte(s.feeDues.paidOn, monthStart)),
    db
      .select({ n: count() })
      .from(s.demoClasses)
      .innerJoin(s.students, eq(s.students.id, s.demoClasses.studentId))
      .where(
        and(
          inBranch,
          eq(s.demoClasses.status, "booked"),
          gte(s.demoClasses.scheduledAt, dayStart),
          lt(s.demoClasses.scheduledAt, dayEnd),
        ),
      ),
  ]);

  const byStatus = Object.fromEntries(students.map((r) => [r.status, r.n])) as Partial<Record<StudentStatus, number>>;
  const leads = (byStatus.lead ?? 0) + (byStatus.demo_booked ?? 0) + (byStatus.demo_attended ?? 0);

  return {
    activeStudents: byStatus.active ?? 0,
    leads,
    admissionPending: byStatus.admission_pending ?? 0,
    unpaidCount: dues[0].n,
    unpaidTotal: Number(dues[0].total ?? 0),
    overdueCount: overdue[0].n,
    overdueTotal: Number(overdue[0].total ?? 0),
    collectedThisMonth: Number(collected[0].total ?? 0),
    demosToday: demos[0].n,
  };
}
