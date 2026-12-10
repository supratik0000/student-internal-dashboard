import "server-only";
import { and, asc, count, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";

// Callers must check the user's role with requireUser() before calling these.

export const STAFF_ROLES = ["super_admin", "branch_admin", "teacher"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(role: string): role is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(role);
}

const staffColumns = {
  id: s.users.id,
  name: s.users.name,
  phone: s.users.phone,
  email: s.users.email,
  role: s.users.role,
  branchId: s.users.branchId,
  isActive: s.users.isActive,
  mustChangePassword: s.users.mustChangePassword,
  lastLoginAt: s.users.lastLoginAt,
  createdAt: s.users.createdAt,
  branchName: s.branches.name,
  teacherId: s.teachers.id,
  qualification: s.teachers.qualification,
  specialization: s.teachers.specialization,
  joinedOn: s.teachers.joinedOn,
};

export async function listStaff(filters: { role?: StaffRole; q?: string; limit: number; offset: number }) {
  const q = filters.q ? `%${filters.q}%` : undefined;
  const where = and(
    filters.role ? eq(s.users.role, filters.role) : inArray(s.users.role, [...STAFF_ROLES]),
    q ? or(ilike(s.users.name, q), ilike(s.users.phone, q)) : undefined,
  );

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        ...staffColumns,
        batchCount: sql<number>`(select count(*)::int from ${s.batches} b where b.teacher_id = ${s.teachers.id} and b.is_active)`,
      })
      .from(s.users)
      .leftJoin(s.branches, eq(s.branches.id, s.users.branchId))
      .leftJoin(s.teachers, eq(s.teachers.userId, s.users.id))
      .where(where)
      .orderBy(asc(s.users.name), asc(s.users.id))
      .limit(filters.limit)
      .offset(filters.offset),
    db.select({ total: count() }).from(s.users).where(where),
  ]);
  return { rows, total };
}

export async function getStaff(userId: string) {
  const [row] = await db
    .select(staffColumns)
    .from(s.users)
    .leftJoin(s.branches, eq(s.branches.id, s.users.branchId))
    .leftJoin(s.teachers, eq(s.teachers.userId, s.users.id))
    .where(and(eq(s.users.id, userId), inArray(s.users.role, [...STAFF_ROLES])))
    .limit(1);
  return row ?? null;
}
