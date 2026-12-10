import "server-only";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { CurrentUser } from "@/lib/auth";

// Matches nothing, so a branch admin with no branch sees no records.
const NO_BRANCH = "00000000-0000-0000-0000-000000000000";

// Branch to filter lists by. Undefined means every branch (super admin).
export function branchScope(user: CurrentUser): string | undefined {
  return user.role === "branch_admin" ? (user.branchId ?? NO_BRANCH) : undefined;
}

export function canAccessBranch(user: CurrentUser, branchId: string | null) {
  return user.role !== "branch_admin" || (branchId !== null && branchId === user.branchId);
}

// Use in actions and pages that take a student id, so a branch admin can't reach another branch.
export async function assertStudentAccess(user: CurrentUser, studentId: string) {
  const [row] = await db
    .select({ branchId: s.students.branchId })
    .from(s.students)
    .where(eq(s.students.id, studentId))
    .limit(1);
  if (!row || !canAccessBranch(user, row.branchId)) throw new Error("Student not found");
}
