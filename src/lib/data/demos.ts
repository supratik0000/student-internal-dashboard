import "server-only";
import { and, asc, count, desc, eq, gte, lte } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema as s } from "@/db";
import type { DemoStatus } from "./types";

// Callers must check the user's role with requireUser() before calling these.

const teacherUser = alias(s.users, "teacher_user");

type DemoFilters = {
  status?: string;
  studentId?: string;
  teacherId?: string;
  upcomingOnly?: boolean;
  // Only demos whose time has come, for the teacher to mark.
  pastOnly?: boolean;
  // Limits the list to students of one branch, for branch admins.
  branchId?: string;
};

function demoConditions(filters: DemoFilters) {
  const conditions = [];
  if (filters.status && (s.demoStatus.enumValues as readonly string[]).includes(filters.status)) {
    conditions.push(eq(s.demoClasses.status, filters.status as DemoStatus));
  }
  if (filters.studentId) conditions.push(eq(s.demoClasses.studentId, filters.studentId));
  if (filters.teacherId) conditions.push(eq(s.demoClasses.teacherId, filters.teacherId));
  if (filters.branchId) conditions.push(eq(s.students.branchId, filters.branchId));
  if (filters.pastOnly) conditions.push(lte(s.demoClasses.scheduledAt, new Date()));
  if (filters.upcomingOnly) {
    conditions.push(gte(s.demoClasses.scheduledAt, new Date(Date.now() - 2 * 60 * 60 * 1000)));
  }
  return conditions.length ? and(...conditions) : undefined;
}

function demoQuery() {
  return db
    .select({
      id: s.demoClasses.id,
      mode: s.demoClasses.mode,
      scheduledAt: s.demoClasses.scheduledAt,
      status: s.demoClasses.status,
      meetLink: s.demoClasses.meetLink,
      feedback: s.demoClasses.feedback,
      teacherId: s.demoClasses.teacherId,
      studentId: s.students.id,
      studentName: s.users.name,
      studentPhone: s.users.phone,
      studentBranchId: s.students.branchId,
      courseId: s.courses.id,
      courseName: s.courses.name,
      batchName: s.batches.name,
      branchName: s.branches.name,
      branchAddress: s.branches.address,
      teacherName: teacherUser.name,
    })
    .from(s.demoClasses)
    .innerJoin(s.students, eq(s.students.id, s.demoClasses.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .innerJoin(s.courses, eq(s.courses.id, s.demoClasses.courseId))
    .leftJoin(s.batches, eq(s.batches.id, s.demoClasses.batchId))
    .leftJoin(s.branches, eq(s.branches.id, s.demoClasses.branchId))
    .leftJoin(s.teachers, eq(s.teachers.id, s.demoClasses.teacherId))
    .leftJoin(teacherUser, eq(teacherUser.id, s.teachers.userId));
}

export async function listDemos(filters: DemoFilters & { limit?: number; offset?: number }) {
  const query = demoQuery()
    .where(demoConditions(filters))
    .orderBy(
      filters.upcomingOnly ? asc(s.demoClasses.scheduledAt) : desc(s.demoClasses.scheduledAt),
      asc(s.demoClasses.id),
    )
    .$dynamic();
  return filters.limit ? query.limit(filters.limit).offset(filters.offset ?? 0) : query;
}

export async function countDemos(filters: DemoFilters) {
  const [row] = await db
    .select({ n: count() })
    .from(s.demoClasses)
    .innerJoin(s.students, eq(s.students.id, s.demoClasses.studentId))
    .where(demoConditions(filters));
  return row.n;
}

export async function getDemo(demoId: string) {
  const [demo] = await demoQuery().where(eq(s.demoClasses.id, demoId)).limit(1);
  return demo ?? null;
}
