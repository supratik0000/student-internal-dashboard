import "server-only";
import { and, eq, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { canAccessBranch } from "@/lib/access";
import type { CurrentUser } from "@/lib/auth";
import { addDays } from "@/lib/domain/codes";
import { todayIST } from "@/lib/format";

// Adds the centre's late fee to overdue dues and returns how many changed. Pass a
// branch to limit it to that branch's students. A due is skipped once it has a late
// fee or the fee was waived, so running this again never charges twice. Students who
// have dropped are left out, as they are from reminders. So are dues with a receipt
// number: paid once and undone, they must keep the amount on that receipt.
export async function applyLateFees(branchId?: string): Promise<number> {
  const [centre] = await db
    .select({ amount: s.centres.lateFeeAmount, graceDays: s.centres.lateFeeGraceDays })
    .from(s.centres)
    .limit(1);
  if (!centre || centre.amount <= 0) return 0;

  const changed = await db
    .update(s.feeDues)
    .set({ lateFee: centre.amount })
    .where(
      and(
        eq(s.feeDues.status, "unpaid"),
        lt(s.feeDues.dueDate, addDays(todayIST(), -centre.graceDays)),
        eq(s.feeDues.lateFee, 0),
        eq(s.feeDues.lateFeeWaived, false),
        isNull(s.feeDues.receiptNo),
        // A fully discounted due has nothing to pay, so it can't be late.
        sql`${s.feeDues.amount} > ${s.feeDues.discount}`,
        inArray(
          s.feeDues.studentId,
          db
            .select({ id: s.students.id })
            .from(s.students)
            .where(and(ne(s.students.status, "dropped"), branchId ? eq(s.students.branchId, branchId) : undefined)),
        ),
      ),
    )
    .returning({ id: s.feeDues.id });
  return changed.length;
}

// Who may open a student's receipts: admins in scope, the student themself, and a
// parent whose link to the student has been verified.
export async function canViewStudentFees(
  user: CurrentUser,
  student: { id: string; userId: string; branchId: string | null },
) {
  switch (user.role) {
    case "super_admin":
    case "branch_admin":
      return canAccessBranch(user, student.branchId);
    case "student":
      return student.userId === user.id;
    case "parent": {
      const [link] = await db
        .select({ parentId: s.studentParents.parentId })
        .from(s.studentParents)
        .innerJoin(s.parents, eq(s.parents.id, s.studentParents.parentId))
        .where(
          and(
            eq(s.studentParents.studentId, student.id),
            eq(s.studentParents.verified, true),
            eq(s.parents.userId, user.id),
          ),
        )
        .limit(1);
      return Boolean(link);
    }
    default:
      return false;
  }
}
