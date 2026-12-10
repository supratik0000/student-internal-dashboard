import "server-only";
import { and, asc, count, desc, eq, getTableColumns, gte, ilike, inArray, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { branchScope, canAccessBranch } from "@/lib/access";
import type { CurrentUser } from "@/lib/auth";
import { PAGE_SIZE, pageOffset } from "@/lib/pagination";
import { countBatches, getCourse, getTeacherByUserId, listBatches } from "./catalog";

// Callers must check the user's role with requireUser() before calling these.

type Audience = (typeof s.audience.enumValues)[number];

// Matches nothing, so a teacher account with no teacher record reaches no batches.
const NO_TEACHER = "00000000-0000-0000-0000-000000000000";

// ---------------------------------------------------------------- who can work on what

// What a staff member may work on: a teacher their own batches, a branch admin their
// branch. Empty means the whole centre (super admin).
export type StaffScope = { teacherId?: string; branchId?: string };

export async function staffScope(user: CurrentUser): Promise<StaffScope> {
  if (user.role !== "teacher") return { branchId: branchScope(user) };
  const teacher = await getTeacherByUserId(user.id);
  return { teacherId: teacher?.id ?? NO_TEACHER };
}

export async function listStaffBatches(user: CurrentUser, opts: { activeOnly?: boolean } = {}) {
  return listBatches({ ...(await staffScope(user)), ...opts });
}

// Use in actions and pages that take a batch id. Call only after requiring a staff role.
export async function canManageBatch(user: CurrentUser, batchId: string) {
  const [batch] = await db
    .select({ branchId: s.batches.branchId, teacherId: s.batches.teacherId })
    .from(s.batches)
    .where(eq(s.batches.id, batchId))
    .limit(1);
  if (!batch) return false;
  if (user.role !== "teacher") return canAccessBranch(user, batch.branchId);
  const teacher = await getTeacherByUserId(user.id);
  return teacher !== null && batch.teacherId === teacher.id;
}

// A course reaches every batch in it, so anyone below super admin needs a batch in that
// course of their own.
export async function canTargetCourse(user: CurrentUser, courseId: string) {
  if (user.role === "super_admin") return (await getCourse(courseId)) !== null;
  return (await countBatches({ ...(await staffScope(user)), courseId })) > 0;
}

// Today's weekday in India as stored on batches, e.g. "Mon".
export function todayWeekdayIST() {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Asia/Kolkata" }).format(new Date());
}

// Subject names per batch, for showing what a batch covers.
export async function listBatchSubjects(batchIds: string[]) {
  if (!batchIds.length) return {};
  const rows = await db
    .select({ batchId: s.batches.id, name: s.subjects.name })
    .from(s.batches)
    .innerJoin(s.subjects, eq(s.subjects.courseId, s.batches.courseId))
    .where(inArray(s.batches.id, batchIds))
    .orderBy(asc(s.subjects.name));
  const byBatch: Record<string, string[]> = {};
  for (const row of rows) (byBatch[row.batchId] ??= []).push(row.name);
  return byBatch;
}

export async function listSubjectsForCourses(courseIds: string[]) {
  if (!courseIds.length) return [];
  return db
    .select({ id: s.subjects.id, name: s.subjects.name, courseId: s.subjects.courseId })
    .from(s.subjects)
    .where(inArray(s.subjects.courseId, courseIds))
    .orderBy(asc(s.subjects.name));
}

// ---------------------------------------------------------------- attendance

export async function getAttendanceForDay(batchId: string, date: string) {
  return db
    .select({ studentId: s.attendance.studentId, status: s.attendance.status })
    .from(s.attendance)
    .where(and(eq(s.attendance.batchId, batchId), eq(s.attendance.date, date)));
}

// Who belongs on the sheet for a day: students in the batch by that date, plus anyone
// already marked that day, so a record can still be corrected after they leave. Leaving
// a batch can delete the enrollment, so marked students come from the attendance rows.
export async function listAttendanceRoster(batchId: string, date: string) {
  const enrolled = db
    .select({ id: s.enrollments.studentId })
    .from(s.enrollments)
    .where(and(eq(s.enrollments.batchId, batchId), eq(s.enrollments.status, "active"), lte(s.enrollments.enrolledOn, date)));
  const marked = db
    .select({ id: s.attendance.studentId })
    .from(s.attendance)
    .where(and(eq(s.attendance.batchId, batchId), eq(s.attendance.date, date)));
  return db
    .select({ id: s.students.id, name: s.users.name, studentCode: s.students.studentCode })
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(or(inArray(s.students.id, enrolled), inArray(s.students.id, marked)))
    .orderBy(asc(s.users.name));
}

const tally = {
  present: sql<number>`(count(*) filter (where ${s.attendance.status} = 'present'))::int`,
  late: sql<number>`(count(*) filter (where ${s.attendance.status} = 'late'))::int`,
  absent: sql<number>`(count(*) filter (where ${s.attendance.status} = 'absent'))::int`,
  leave: sql<number>`(count(*) filter (where ${s.attendance.status} = 'leave'))::int`,
  total: sql<number>`count(*)::int`,
};

// One batch over a date range: a row per student and a row per class day.
export async function getBatchAttendanceReport(batchId: string, from: string, to: string) {
  const where = and(eq(s.attendance.batchId, batchId), gte(s.attendance.date, from), lte(s.attendance.date, to));
  const [students, days] = await Promise.all([
    db
      .select({ id: s.students.id, name: s.users.name, studentCode: s.students.studentCode, ...tally })
      .from(s.attendance)
      .innerJoin(s.students, eq(s.students.id, s.attendance.studentId))
      .innerJoin(s.users, eq(s.users.id, s.students.userId))
      .where(where)
      .groupBy(s.students.id, s.users.name, s.students.studentCode)
      .orderBy(asc(s.users.name)),
    db
      .select({ date: s.attendance.date, ...tally })
      .from(s.attendance)
      .where(where)
      .groupBy(s.attendance.date)
      .orderBy(desc(s.attendance.date)),
  ]);
  return { students, days };
}

// One batch over a month, as a student list and their marks, for a register grid.
export async function getMonthlyRegister(batchId: string, from: string, to: string) {
  const inMonth = and(eq(s.attendance.batchId, batchId), gte(s.attendance.date, from), lte(s.attendance.date, to));
  const enrolled = db
    .select({ id: s.enrollments.studentId })
    .from(s.enrollments)
    .where(and(eq(s.enrollments.batchId, batchId), eq(s.enrollments.status, "active"), lte(s.enrollments.enrolledOn, to)));
  const marked = db.select({ id: s.attendance.studentId }).from(s.attendance).where(inMonth);

  const [students, marks] = await Promise.all([
    db
      .select({ id: s.students.id, name: s.users.name, studentCode: s.students.studentCode })
      .from(s.students)
      .innerJoin(s.users, eq(s.users.id, s.students.userId))
      .where(or(inArray(s.students.id, enrolled), inArray(s.students.id, marked)))
      .orderBy(asc(s.users.name)),
    db
      .select({ studentId: s.attendance.studentId, date: s.attendance.date, status: s.attendance.status })
      .from(s.attendance)
      .where(inMonth),
  ]);
  return { students, marks };
}

// Leave `page` out to get every row, for a download.
type AttendanceFilters = { from: string; to: string; batchId?: string; branchId?: string; page?: number };

function attendanceConditions(f: AttendanceFilters) {
  return and(
    gte(s.attendance.date, f.from),
    lte(s.attendance.date, f.to),
    f.batchId ? eq(s.attendance.batchId, f.batchId) : undefined,
    f.branchId ? eq(s.batches.branchId, f.branchId) : undefined,
  );
}

// One row per student per batch, lowest first. Late counts as attended, as it does on the
// student's own attendance figure.
export async function listLowAttendance(filters: AttendanceFilters & { below: number }) {
  const percent = sql`round(100.0 * count(*) filter (where ${s.attendance.status} in ('present', 'late')) / count(*))`;
  const low = db
    .select({
      studentId: s.attendance.studentId,
      batchId: s.attendance.batchId,
      present: tally.present.as("present"),
      late: tally.late.as("late"),
      absent: tally.absent.as("absent"),
      leave: tally.leave.as("leave"),
      total: tally.total.as("total"),
      percent: sql<number>`${percent}::int`.as("percent"),
    })
    .from(s.attendance)
    .innerJoin(s.batches, eq(s.batches.id, s.attendance.batchId))
    .where(attendanceConditions(filters))
    .groupBy(s.attendance.studentId, s.attendance.batchId)
    .having(sql`${percent} < ${filters.below}`)
    .as("low");

  const query = db
    .select({
      studentId: low.studentId,
      name: s.users.name,
      phone: s.users.phone,
      studentCode: s.students.studentCode,
      batchId: low.batchId,
      batchName: s.batches.name,
      present: low.present,
      late: low.late,
      absent: low.absent,
      leave: low.leave,
      total: low.total,
      percent: low.percent,
    })
    .from(low)
    .innerJoin(s.students, eq(s.students.id, low.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .innerJoin(s.batches, eq(s.batches.id, low.batchId))
    .orderBy(asc(low.percent), asc(s.users.name), asc(low.batchId))
    .$dynamic();

  const [rows, [{ total }]] = await Promise.all([
    filters.page ? query.limit(PAGE_SIZE).offset(pageOffset(filters.page)) : query,
    db.select({ total: count() }).from(low),
  ]);
  return { rows, total };
}

export async function listAbsences(filters: AttendanceFilters) {
  const where = and(eq(s.attendance.status, "absent"), attendanceConditions(filters));
  const query = db
    .select({
      id: s.attendance.id,
      date: s.attendance.date,
      studentId: s.students.id,
      name: s.users.name,
      phone: s.users.phone,
      studentCode: s.students.studentCode,
      batchName: s.batches.name,
    })
    .from(s.attendance)
    .innerJoin(s.batches, eq(s.batches.id, s.attendance.batchId))
    .innerJoin(s.students, eq(s.students.id, s.attendance.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(where)
    .orderBy(desc(s.attendance.date), asc(s.batches.name), asc(s.users.name), asc(s.attendance.id))
    .$dynamic();

  const [rows, [{ total }]] = await Promise.all([
    filters.page ? query.limit(PAGE_SIZE).offset(pageOffset(filters.page)) : query,
    db
      .select({ total: count() })
      .from(s.attendance)
      .innerJoin(s.batches, eq(s.batches.id, s.attendance.batchId))
      .where(where),
  ]);
  return { rows, total };
}

// A student's classes in a date range, newest first.
export async function listStudentAttendance(studentId: string, from: string, to: string) {
  return db
    .select({ id: s.attendance.id, date: s.attendance.date, status: s.attendance.status, batchName: s.batches.name })
    .from(s.attendance)
    .innerJoin(s.batches, eq(s.batches.id, s.attendance.batchId))
    .where(and(eq(s.attendance.studentId, studentId), gte(s.attendance.date, from), lte(s.attendance.date, to)))
    .orderBy(desc(s.attendance.date), asc(s.batches.name));
}

export async function getStudentAttendanceTotals(studentId: string) {
  const [row] = await db.select(tally).from(s.attendance).where(eq(s.attendance.studentId, studentId));
  return row;
}

// ---------------------------------------------------------------- tests and marks

// Marks entered and class average, per test. A blank mark doesn't count towards the average.
const markTotals = db
  .select({
    testId: s.testMarks.testId,
    entered: sql<number>`count(${s.testMarks.marksObtained})::int`.as("entered"),
    average: sql<string | null>`avg(${s.testMarks.marksObtained})`.as("average"),
  })
  .from(s.testMarks)
  .groupBy(s.testMarks.testId)
  .as("mark_totals");

export async function listTests(scope: StaffScope, filters: { batchId?: string; q?: string; page: number }) {
  const where = and(
    scope.teacherId ? eq(s.batches.teacherId, scope.teacherId) : undefined,
    scope.branchId ? eq(s.batches.branchId, scope.branchId) : undefined,
    filters.batchId ? eq(s.tests.batchId, filters.batchId) : undefined,
    filters.q ? ilike(s.tests.title, `%${filters.q.trim()}%`) : undefined,
  );

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: s.tests.id,
        title: s.tests.title,
        testDate: s.tests.testDate,
        maxMarks: s.tests.maxMarks,
        batchName: s.batches.name,
        courseName: s.courses.name,
        subjectName: s.subjects.name,
        entered: sql<number>`coalesce(${markTotals.entered}, 0)::int`,
        average: markTotals.average,
        students: sql<number>`(select count(*)::int from ${s.enrollments} e where e.batch_id = ${s.tests.batchId} and e.status = 'active')`,
      })
      .from(s.tests)
      .innerJoin(s.batches, eq(s.batches.id, s.tests.batchId))
      .innerJoin(s.courses, eq(s.courses.id, s.batches.courseId))
      .leftJoin(s.subjects, eq(s.subjects.id, s.tests.subjectId))
      .leftJoin(markTotals, eq(markTotals.testId, s.tests.id))
      .where(where)
      .orderBy(desc(s.tests.testDate), asc(s.tests.id))
      .limit(PAGE_SIZE)
      .offset(pageOffset(filters.page)),
    db
      .select({ total: count() })
      .from(s.tests)
      .innerJoin(s.batches, eq(s.batches.id, s.tests.batchId))
      .where(where),
  ]);
  return { rows, total };
}

export async function getTest(id: string) {
  const [test] = await db
    .select({
      ...getTableColumns(s.tests),
      batchName: s.batches.name,
      courseId: s.batches.courseId,
      courseName: s.courses.name,
      subjectName: s.subjects.name,
    })
    .from(s.tests)
    .innerJoin(s.batches, eq(s.batches.id, s.tests.batchId))
    .innerJoin(s.courses, eq(s.courses.id, s.batches.courseId))
    .leftJoin(s.subjects, eq(s.subjects.id, s.tests.subjectId))
    .where(eq(s.tests.id, id))
    .limit(1);
  return test ?? null;
}

// Everyone now in the batch plus anyone already marked, with what they have so far.
export async function listTestMarks(testId: string, batchId: string) {
  const enrolled = db
    .select({ id: s.enrollments.studentId })
    .from(s.enrollments)
    .where(and(eq(s.enrollments.batchId, batchId), eq(s.enrollments.status, "active")));
  const marked = db.select({ id: s.testMarks.studentId }).from(s.testMarks).where(eq(s.testMarks.testId, testId));
  return db
    .select({
      id: s.students.id,
      name: s.users.name,
      studentCode: s.students.studentCode,
      marks: s.testMarks.marksObtained,
      remarks: s.testMarks.remarks,
    })
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .leftJoin(s.testMarks, and(eq(s.testMarks.studentId, s.students.id), eq(s.testMarks.testId, testId)))
    .where(or(inArray(s.students.id, enrolled), inArray(s.students.id, marked)))
    .orderBy(asc(s.users.name));
}

export async function getTestStats(testId: string) {
  const [row] = await db
    .select({
      entered: sql<number>`count(${s.testMarks.marksObtained})::int`,
      average: sql<string | null>`avg(${s.testMarks.marksObtained})`,
      highest: sql<string | null>`max(${s.testMarks.marksObtained})`,
      lowest: sql<string | null>`min(${s.testMarks.marksObtained})`,
    })
    .from(s.testMarks)
    .where(eq(s.testMarks.testId, testId));
  return row;
}

// The latest few marks, for a dashboard card. listStudentMarks has all of them.
export async function listRecentMarks(studentId: string, limit = 10) {
  return db
    .select({
      title: s.tests.title,
      testDate: s.tests.testDate,
      maxMarks: s.tests.maxMarks,
      marks: s.testMarks.marksObtained,
      batchName: s.batches.name,
    })
    .from(s.testMarks)
    .innerJoin(s.tests, eq(s.tests.id, s.testMarks.testId))
    .innerJoin(s.batches, eq(s.batches.id, s.tests.batchId))
    .where(eq(s.testMarks.studentId, studentId))
    .orderBy(desc(s.tests.testDate))
    .limit(limit);
}

export async function listStudentMarks(studentId: string, page: number) {
  const where = eq(s.testMarks.studentId, studentId);
  const [rows, [summary]] = await Promise.all([
    db
      .select({
        id: s.tests.id,
        title: s.tests.title,
        testDate: s.tests.testDate,
        maxMarks: s.tests.maxMarks,
        marks: s.testMarks.marksObtained,
        remarks: s.testMarks.remarks,
        batchName: s.batches.name,
        subjectName: s.subjects.name,
        classAverage: sql<string | null>`(select avg(m.marks_obtained) from ${s.testMarks} m where m.test_id = ${s.tests.id})`,
      })
      .from(s.testMarks)
      .innerJoin(s.tests, eq(s.tests.id, s.testMarks.testId))
      .innerJoin(s.batches, eq(s.batches.id, s.tests.batchId))
      .leftJoin(s.subjects, eq(s.subjects.id, s.tests.subjectId))
      .where(where)
      .orderBy(desc(s.tests.testDate), asc(s.tests.id))
      .limit(PAGE_SIZE)
      .offset(pageOffset(page)),
    db
      .select({
        total: count(),
        scored: sql<number>`count(${s.testMarks.marksObtained})::int`,
        percent: sql<string | null>`avg(${s.testMarks.marksObtained} * 100.0 / ${s.tests.maxMarks})`,
      })
      .from(s.testMarks)
      .innerJoin(s.tests, eq(s.tests.id, s.testMarks.testId))
      .where(where),
  ]);
  return { rows, total: summary.total, scored: summary.scored, percent: summary.percent === null ? null : Math.round(Number(summary.percent)) };
}

// ---------------------------------------------------------------- study material

const materialColumns = {
  id: s.studyMaterials.id,
  title: s.studyMaterials.title,
  description: s.studyMaterials.description,
  fileUrl: s.studyMaterials.fileUrl,
  linkUrl: s.studyMaterials.linkUrl,
  batchId: s.studyMaterials.batchId,
  courseId: s.studyMaterials.courseId,
  uploadedBy: s.studyMaterials.uploadedBy,
  createdAt: s.studyMaterials.createdAt,
  batchName: s.batches.name,
  courseName: s.courses.name,
  uploaderName: s.users.name,
};

function materialQuery() {
  return db
    .select(materialColumns)
    .from(s.studyMaterials)
    .leftJoin(s.batches, eq(s.batches.id, s.studyMaterials.batchId))
    .leftJoin(s.courses, sql`${s.courses.id} = coalesce(${s.studyMaterials.courseId}, ${s.batches.courseId})`)
    .leftJoin(s.users, eq(s.users.id, s.studyMaterials.uploadedBy));
}

async function pagedMaterials(where: SQL | undefined, page: number) {
  const [rows, [{ total }]] = await Promise.all([
    materialQuery()
      .where(where)
      .orderBy(desc(s.studyMaterials.createdAt), asc(s.studyMaterials.id))
      .limit(PAGE_SIZE)
      .offset(pageOffset(page)),
    db.select({ total: count() }).from(s.studyMaterials).where(where),
  ]);
  return { rows, total };
}

// Everything a staff member can see: their batches and the courses those batches belong to.
export async function listMaterials(scope: StaffScope, page: number) {
  if (!scope.teacherId && !scope.branchId) return pagedMaterials(undefined, page);
  const theirs = and(
    scope.teacherId ? eq(s.batches.teacherId, scope.teacherId) : undefined,
    scope.branchId ? eq(s.batches.branchId, scope.branchId) : undefined,
  );
  return pagedMaterials(
    or(
      inArray(s.studyMaterials.batchId, db.select({ id: s.batches.id }).from(s.batches).where(theirs)),
      inArray(s.studyMaterials.courseId, db.select({ id: s.batches.courseId }).from(s.batches).where(theirs)),
    ),
    page,
  );
}

// A dropped student loses access. A student who finished a batch keeps its notes.
function studentMaterials(studentId: string) {
  const batches = db
    .select({ id: s.enrollments.batchId })
    .from(s.enrollments)
    .where(and(eq(s.enrollments.studentId, studentId), ne(s.enrollments.status, "dropped")));
  const courses = db.select({ id: s.batches.courseId }).from(s.batches).where(inArray(s.batches.id, batches));
  return or(inArray(s.studyMaterials.batchId, batches), inArray(s.studyMaterials.courseId, courses));
}

export async function listMaterialsForStudent(studentId: string, page: number) {
  return pagedMaterials(studentMaterials(studentId), page);
}

// The file route's check, so a shared link only opens for students who can see the material.
export async function studentCanOpenMaterial(userId: string, fileUrl: string) {
  const [student] = await db.select({ id: s.students.id }).from(s.students).where(eq(s.students.userId, userId)).limit(1);
  if (!student) return false;
  const [row] = await db
    .select({ id: s.studyMaterials.id })
    .from(s.studyMaterials)
    .where(and(eq(s.studyMaterials.fileUrl, fileUrl), studentMaterials(student.id)))
    .limit(1);
  return Boolean(row);
}

export async function getMaterial(id: string) {
  const [row] = await materialQuery().where(eq(s.studyMaterials.id, id)).limit(1);
  return row ?? null;
}

// Whoever runs the batch can change batch material. Course material can reach other
// people's batches, so below super admin only the person who added it can change it.
export async function canManageMaterial(user: CurrentUser, material: { batchId: string | null; uploadedBy: string | null }) {
  if (user.role === "super_admin") return true;
  if (material.batchId) return canManageBatch(user, material.batchId);
  return material.uploadedBy === user.id;
}

// ---------------------------------------------------------------- notices

// Who a notice is being fetched for. Leave it out and only whole-centre notices come
// back, so a batch or branch notice never reaches someone by accident.
export type NoticeContext = {
  studentId?: string;
  // A parent's children.
  studentIds?: string[];
  batchIds?: string[];
  branchId?: string | null;
  branchIds?: string[];
};

function noticeConditions(audiences: Audience[], context: NoticeContext) {
  const batchMatches: SQL[] = [];
  const branchMatches: SQL[] = [];

  if (context.batchIds?.length) batchMatches.push(inArray(s.announcements.batchId, context.batchIds));
  const branchIds = [...(context.branchIds ?? []), ...(context.branchId ? [context.branchId] : [])];
  if (branchIds.length) branchMatches.push(inArray(s.announcements.branchId, branchIds));

  const studentIds = [...(context.studentIds ?? []), ...(context.studentId ? [context.studentId] : [])];
  if (studentIds.length) {
    const batches = db
      .select({ id: s.enrollments.batchId })
      .from(s.enrollments)
      .where(and(inArray(s.enrollments.studentId, studentIds), eq(s.enrollments.status, "active")));
    batchMatches.push(inArray(s.announcements.batchId, batches));
    branchMatches.push(
      inArray(s.announcements.branchId, db.select({ id: s.students.branchId }).from(s.students).where(inArray(s.students.id, studentIds))),
      inArray(s.announcements.branchId, db.select({ id: s.batches.branchId }).from(s.batches).where(inArray(s.batches.id, batches))),
    );
  }

  const reach: SQL[] = [and(isNull(s.announcements.batchId), isNull(s.announcements.branchId)) as SQL, ...batchMatches];
  // Without a branch to match, this stays out entirely: and() would otherwise drop the
  // empty test and let every branch's notice through.
  if (branchMatches.length) reach.push(and(isNull(s.announcements.batchId), or(...branchMatches)) as SQL);
  return and(inArray(s.announcements.audience, ["all", ...audiences]), or(...reach));
}

export async function listAnnouncements(audiences: Audience[], limit = 5, context: NoticeContext = {}) {
  return db
    .select()
    .from(s.announcements)
    .where(noticeConditions(audiences, context))
    .orderBy(desc(s.announcements.publishedAt), asc(s.announcements.id))
    .limit(limit);
}

// The full list for a role's Notices page.
export async function listNotices(audiences: Audience[], context: NoticeContext, page: number) {
  const where = noticeConditions(audiences, context);
  const [rows, [{ total }]] = await Promise.all([
    db
      .select()
      .from(s.announcements)
      .where(where)
      .orderBy(desc(s.announcements.publishedAt), asc(s.announcements.id))
      .limit(PAGE_SIZE)
      .offset(pageOffset(page)),
    db.select({ total: count() }).from(s.announcements).where(where),
  ]);
  return { rows, total };
}

// What a teacher's notices depend on: the batches they run and the branches those are in.
export function teacherNoticeContext(user: CurrentUser, batches: Array<{ id: string; branchId: string | null }>): NoticeContext {
  const branchIds = batches.flatMap((b) => (b.branchId ? [b.branchId] : []));
  return { batchIds: batches.map((b) => b.id), branchIds: user.branchId ? [...branchIds, user.branchId] : branchIds };
}

// For the admin list. A branch admin sees their branch's notices and whole-centre ones.
export async function listAdminNotices(filters: { branchId?: string; audience?: Audience; page: number }) {
  const where = and(
    filters.audience ? eq(s.announcements.audience, filters.audience) : undefined,
    filters.branchId
      ? or(
          eq(s.announcements.branchId, filters.branchId),
          and(isNull(s.announcements.branchId), isNull(s.announcements.batchId)),
        )
      : undefined,
  );
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: s.announcements.id,
        title: s.announcements.title,
        body: s.announcements.body,
        audience: s.announcements.audience,
        branchId: s.announcements.branchId,
        batchId: s.announcements.batchId,
        publishedAt: s.announcements.publishedAt,
        branchName: s.branches.name,
        batchName: s.batches.name,
      })
      .from(s.announcements)
      .leftJoin(s.branches, eq(s.branches.id, s.announcements.branchId))
      .leftJoin(s.batches, eq(s.batches.id, s.announcements.batchId))
      .where(where)
      .orderBy(desc(s.announcements.publishedAt), asc(s.announcements.id))
      .limit(PAGE_SIZE)
      .offset(pageOffset(filters.page)),
    db.select({ total: count() }).from(s.announcements).where(where),
  ]);
  return { rows, total };
}

export async function getNotice(id: string) {
  const [notice] = await db.select().from(s.announcements).where(eq(s.announcements.id, id)).limit(1);
  return notice ?? null;
}

// ---------------------------------------------------------------- parents

// Only links an admin has confirmed. A link a student typed in stays hidden until then.
export async function listChildrenForParentUser(userId: string) {
  return db
    .select({ studentId: s.students.id, name: s.users.name, studentCode: s.students.studentCode, relation: s.studentParents.relation, status: s.students.status })
    .from(s.parents)
    .innerJoin(s.studentParents, eq(s.studentParents.parentId, s.parents.id))
    .innerJoin(s.students, eq(s.students.id, s.studentParents.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(and(eq(s.parents.userId, userId), eq(s.studentParents.verified, true)))
    .orderBy(asc(s.users.name));
}
