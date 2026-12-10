import "server-only";
import { and, asc, count, desc, eq, getTableColumns, isNull, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema as s } from "@/db";

// Callers must check the user's role with requireUser() before calling these.
// listCoursesForSignup and listOpenBatchTimes are the exceptions: they back the
// public home page, so they return nothing private.
//
// A subquery in a select with no joins must name its outer column as ${s.courses}.id.
// Drizzle drops the table from ${s.courses.id} there, which leaves a bare "id" that
// matches the subquery's own table, so the count silently comes out wrong.

const teacherUser = alias(s.users, "teacher_user");

export async function listCourses(filters: { branchId?: string } = {}) {
  const inBranch = filters.branchId ? sql`and b.branch_id = ${filters.branchId}` : sql``;
  return db
    .select({
      id: s.courses.id,
      name: s.courses.name,
      code: s.courses.code,
      description: s.courses.description,
      durationMonths: s.courses.durationMonths,
      totalFee: s.courses.totalFee,
      isActive: s.courses.isActive,
      batchCount: sql<number>`(select count(*)::int from ${s.batches} b where b.course_id = ${s.courses}.id ${inBranch})`,
      subjects: sql<string | null>`(select string_agg(sub.name, ', ' order by sub.name) from ${s.subjects} sub where sub.course_id = ${s.courses}.id)`,
    })
    .from(s.courses)
    .orderBy(desc(s.courses.isActive), asc(s.courses.name));
}

export async function getCourse(id: string) {
  const [course] = await db.select().from(s.courses).where(eq(s.courses.id, id)).limit(1);
  return course ?? null;
}

// Records that would be lost with the course, so they block deleting it.
// Subjects and fee plans belong to the course and are removed with it.
export async function countCourseRecords(courseId: string) {
  const counts = await Promise.all([
    db.$count(s.batches, eq(s.batches.courseId, courseId)),
    db.$count(s.demoClasses, eq(s.demoClasses.courseId, courseId)),
    db.$count(s.studyMaterials, eq(s.studyMaterials.courseId, courseId)),
  ]);
  return counts.reduce((total, n) => total + n, 0);
}

export async function listSubjects(courseId: string) {
  return db
    .select({
      id: s.subjects.id,
      name: s.subjects.name,
      testCount: sql<number>`(select count(*)::int from ${s.tests} t where t.subject_id = ${s.subjects}.id)`,
    })
    .from(s.subjects)
    .where(eq(s.subjects.courseId, courseId))
    .orderBy(asc(s.subjects.name));
}

// Every plan, retired ones included. Enrollment forms use listFeePlans, which hides them.
export async function listCourseFeePlans(courseId?: string) {
  return db
    .select()
    .from(s.feePlans)
    .where(courseId ? eq(s.feePlans.courseId, courseId) : undefined)
    .orderBy(desc(s.feePlans.isActive), asc(s.feePlans.totalAmount));
}

type BatchFilters = {
  teacherId?: string;
  branchId?: string;
  courseId?: string;
  sessionId?: string;
  activeOnly?: boolean;
  closedOnly?: boolean;
};

function batchWhere(filters: BatchFilters) {
  const conditions: SQL[] = [];
  if (filters.teacherId) conditions.push(eq(s.batches.teacherId, filters.teacherId));
  if (filters.branchId) conditions.push(eq(s.batches.branchId, filters.branchId));
  if (filters.courseId) conditions.push(eq(s.batches.courseId, filters.courseId));
  if (filters.sessionId) conditions.push(eq(s.batches.sessionId, filters.sessionId));
  if (filters.activeOnly) conditions.push(eq(s.batches.isActive, true));
  if (filters.closedOnly) conditions.push(eq(s.batches.isActive, false));
  return conditions.length ? and(...conditions) : undefined;
}

// Returns every matching batch unless a limit is passed for a paged list.
export async function listBatches(filters: BatchFilters & { limit?: number; offset?: number } = {}) {
  const query = db
    .select({
      id: s.batches.id,
      name: s.batches.name,
      mode: s.batches.mode,
      days: s.batches.days,
      startTime: s.batches.startTime,
      endTime: s.batches.endTime,
      startDate: s.batches.startDate,
      endDate: s.batches.endDate,
      capacity: s.batches.capacity,
      meetLink: s.batches.meetLink,
      classroomUrl: s.batches.classroomUrl,
      isActive: s.batches.isActive,
      courseId: s.courses.id,
      courseName: s.courses.name,
      branchId: s.batches.branchId,
      branchName: s.branches.name,
      sessionId: s.batches.sessionId,
      sessionName: s.academicSessions.name,
      teacherId: s.batches.teacherId,
      teacherName: teacherUser.name,
      enrolled: sql<number>`(select count(*)::int from ${s.enrollments} e where e.batch_id = ${s.batches.id} and e.status = 'active')`,
    })
    .from(s.batches)
    .innerJoin(s.courses, eq(s.courses.id, s.batches.courseId))
    .leftJoin(s.branches, eq(s.branches.id, s.batches.branchId))
    .leftJoin(s.academicSessions, eq(s.academicSessions.id, s.batches.sessionId))
    .leftJoin(s.teachers, eq(s.teachers.id, s.batches.teacherId))
    .leftJoin(teacherUser, eq(teacherUser.id, s.teachers.userId))
    .where(batchWhere(filters))
    .orderBy(asc(s.courses.name), asc(s.batches.name))
    .$dynamic();
  if (filters.limit) query.limit(filters.limit).offset(filters.offset ?? 0);
  return query;
}

export async function countBatches(filters: BatchFilters = {}) {
  const [row] = await db.select({ total: count() }).from(s.batches).where(batchWhere(filters));
  return row.total;
}

export async function getBatch(id: string) {
  const [batch] = await db
    .select({
      ...getTableColumns(s.batches),
      courseName: s.courses.name,
      enrolled: sql<number>`(select count(*)::int from ${s.enrollments} e where e.batch_id = ${s.batches.id} and e.status = 'active')`,
    })
    .from(s.batches)
    .innerJoin(s.courses, eq(s.courses.id, s.batches.courseId))
    .where(eq(s.batches.id, id))
    .limit(1);
  return batch ?? null;
}

// Records tied to a batch. Any of these means it must be closed, not deleted.
export async function countBatchRecords(batchId: string) {
  const counts = await Promise.all([
    db.$count(s.enrollments, eq(s.enrollments.batchId, batchId)),
    db.$count(s.attendance, eq(s.attendance.batchId, batchId)),
    db.$count(s.tests, eq(s.tests.batchId, batchId)),
    db.$count(s.demoClasses, eq(s.demoClasses.batchId, batchId)),
    db.$count(s.studyMaterials, eq(s.studyMaterials.batchId, batchId)),
    db.$count(s.announcements, eq(s.announcements.batchId, batchId)),
  ]);
  return counts.reduce((total, n) => total + n, 0);
}

// With a branch, returns that branch's teachers plus those not tied to any branch.
export async function listTeachers(filters: { branchId?: string } = {}) {
  return db
    .select({
      id: s.teachers.id,
      name: s.users.name,
      phone: s.users.phone,
      specialization: s.teachers.specialization,
      isActive: s.users.isActive,
    })
    .from(s.teachers)
    .innerJoin(s.users, eq(s.users.id, s.teachers.userId))
    .where(filters.branchId ? or(isNull(s.users.branchId), eq(s.users.branchId, filters.branchId)) : undefined)
    .orderBy(asc(s.users.name));
}

export async function getTeacherByUserId(userId: string) {
  const [row] = await db.select().from(s.teachers).where(eq(s.teachers.userId, userId)).limit(1);
  return row ?? null;
}

export async function listCoursesForSignup() {
  return db
    .select({
      id: s.courses.id,
      name: s.courses.name,
      description: s.courses.description,
      durationMonths: s.courses.durationMonths,
      totalFee: s.courses.totalFee,
      subjects: sql<string[]>`(select coalesce(array_agg(sub.name order by sub.name), '{}') from ${s.subjects} sub where sub.course_id = ${s.courses}.id)`,
    })
    .from(s.courses)
    .where(eq(s.courses.isActive, true))
    .orderBy(asc(s.courses.name));
}

// Timings of batches still running, for people who have not joined one yet.
export async function listOpenBatchTimes() {
  return db
    .select({
      id: s.batches.id,
      courseId: s.batches.courseId,
      name: s.batches.name,
      mode: s.batches.mode,
      days: s.batches.days,
      startTime: s.batches.startTime,
      endTime: s.batches.endTime,
      branchName: s.branches.name,
    })
    .from(s.batches)
    .innerJoin(s.courses, eq(s.courses.id, s.batches.courseId))
    .leftJoin(s.branches, eq(s.branches.id, s.batches.branchId))
    .where(
      and(
        eq(s.batches.isActive, true),
        eq(s.courses.isActive, true),
        or(isNull(s.batches.endDate), sql`${s.batches.endDate} >= (now() at time zone 'Asia/Kolkata')::date`),
        or(isNull(s.batches.branchId), eq(s.branches.isActive, true)),
      ),
    )
    .orderBy(asc(s.batches.startTime), asc(s.batches.name));
}
