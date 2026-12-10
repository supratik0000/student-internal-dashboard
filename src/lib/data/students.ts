import "server-only";
import { and, asc, count, desc, eq, exists, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { listDemos } from "./demos";
import { listDuesForStudent } from "./fees";
import type { StudentStatus } from "./types";

// Callers must check the user's role with requireUser() before calling these.

type StudentFilters = {
  q?: string;
  status?: string;
  mode?: string;
  batchId?: string;
  // Students with a batch in this academic session.
  sessionId?: string;
  // Limits the list to one branch. Pass branchScope(user) for branch admins.
  branchId?: string;
  // Only students with a parent link waiting for an admin to confirm.
  pendingParents?: boolean;
};

function pendingParentLink() {
  return exists(
    db
      .select({ id: s.studentParents.parentId })
      .from(s.studentParents)
      .where(and(eq(s.studentParents.studentId, s.students.id), eq(s.studentParents.verified, false))),
  );
}

function studentConditions(filters: StudentFilters) {
  const conditions = [];
  if (filters.q) {
    const q = `%${filters.q.trim()}%`;
    conditions.push(or(ilike(s.users.name, q), ilike(s.users.phone, q), ilike(s.students.studentCode, q)));
  }
  if (filters.status && (s.studentStatus.enumValues as readonly string[]).includes(filters.status)) {
    conditions.push(eq(s.students.status, filters.status as StudentStatus));
  }
  if (filters.mode === "offline" || filters.mode === "online") {
    conditions.push(eq(s.students.mode, filters.mode));
  }
  if (filters.branchId) conditions.push(eq(s.students.branchId, filters.branchId));
  if (filters.batchId) {
    conditions.push(
      inArray(
        s.students.id,
        db
          .select({ id: s.enrollments.studentId })
          .from(s.enrollments)
          .where(and(eq(s.enrollments.batchId, filters.batchId), eq(s.enrollments.status, "active"))),
      ),
    );
  }
  if (filters.sessionId) {
    conditions.push(
      inArray(
        s.students.id,
        db
          .select({ id: s.enrollments.studentId })
          .from(s.enrollments)
          .innerJoin(s.batches, eq(s.batches.id, s.enrollments.batchId))
          .where(eq(s.batches.sessionId, filters.sessionId)),
      ),
    );
  }
  if (filters.pendingParents) conditions.push(pendingParentLink());
  return conditions.length ? and(...conditions) : undefined;
}

// Pass limit and offset for a paged list. Without them every match is returned.
export async function listStudents(filters: StudentFilters & { limit?: number; offset?: number }) {
  const query = db
    .select({
      id: s.students.id,
      name: s.users.name,
      phone: s.users.phone,
      studentCode: s.students.studentCode,
      status: s.students.status,
      mode: s.students.mode,
      college: s.students.college,
      createdAt: s.students.createdAt,
      wantedCourse: sql<string | null>`(select c.name from ${s.courses} c where c.id = ${s.students.wantedCourseId})`,
      batches: sql<string | null>`(
        select string_agg(b.name, ', ' order by b.name)
        from ${s.enrollments} e join ${s.batches} b on b.id = e.batch_id
        where e.student_id = ${s.students.id} and e.status = 'active'
      )`,
      unpaid: sql<number>`(
        select coalesce(sum(d.amount - d.discount + d.late_fee), 0)::int
        from ${s.feeDues} d where d.student_id = ${s.students.id} and d.status = 'unpaid'
      )`,
    })
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(studentConditions(filters))
    .orderBy(desc(s.students.createdAt), asc(s.students.id))
    .$dynamic();
  return filters.limit ? query.limit(filters.limit).offset(filters.offset ?? 0) : query;
}

export async function countStudents(filters: StudentFilters) {
  const [row] = await db
    .select({ n: count() })
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(studentConditions(filters));
  return row.n;
}

// Parent links a student entered that an admin still has to confirm.
export async function countPendingParentLinks(branchId?: string) {
  const [row] = await db
    .select({ n: count() })
    .from(s.studentParents)
    .innerJoin(s.students, eq(s.students.id, s.studentParents.studentId))
    .where(and(eq(s.studentParents.verified, false), branchId ? eq(s.students.branchId, branchId) : undefined));
  return row.n;
}

// One student's own record, without their fees, parents or classes.
export async function getStudentProfile(studentId: string) {
  const [student] = await db
    .select({
      id: s.students.id,
      userId: s.users.id,
      name: s.users.name,
      phone: s.users.phone,
      email: s.users.email,
      isActive: s.users.isActive,
      studentCode: s.students.studentCode,
      status: s.students.status,
      mode: s.students.mode,
      onboardingStep: s.students.onboardingStep,
      dateOfBirth: s.students.dateOfBirth,
      gender: s.students.gender,
      address: s.students.address,
      city: s.students.city,
      pincode: s.students.pincode,
      college: s.students.college,
      qualification: s.students.qualification,
      photoUrl: s.students.photoUrl,
      resumeUrl: s.students.resumeUrl,
      admissionDate: s.students.admissionDate,
      notes: s.students.notes,
      branchId: s.students.branchId,
      branchName: s.branches.name,
      wantedCourseName: s.courses.name,
      createdAt: s.students.createdAt,
    })
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .leftJoin(s.branches, eq(s.branches.id, s.students.branchId))
    .leftJoin(s.courses, eq(s.courses.id, s.students.wantedCourseId))
    .where(eq(s.students.id, studentId))
    .limit(1);
  return student ?? null;
}

export async function getStudentDetail(studentId: string) {
  const student = await getStudentProfile(studentId);
  if (!student) return null;

  const [enrollments, dues, parents, demos, attendanceRows] = await Promise.all([
    db
      .select({
        id: s.enrollments.id,
        status: s.enrollments.status,
        enrolledOn: s.enrollments.enrolledOn,
        batchId: s.batches.id,
        batchName: s.batches.name,
        batchActive: s.batches.isActive,
        mode: s.batches.mode,
        days: s.batches.days,
        startTime: s.batches.startTime,
        endTime: s.batches.endTime,
        meetLink: s.batches.meetLink,
        classroomUrl: s.batches.classroomUrl,
        courseName: s.courses.name,
        branchName: s.branches.name,
        branchAddress: s.branches.address,
      })
      .from(s.enrollments)
      .innerJoin(s.batches, eq(s.batches.id, s.enrollments.batchId))
      .innerJoin(s.courses, eq(s.courses.id, s.batches.courseId))
      .leftJoin(s.branches, eq(s.branches.id, s.batches.branchId))
      .where(eq(s.enrollments.studentId, studentId))
      .orderBy(desc(s.enrollments.enrolledOn)),
    listDuesForStudent(studentId),
    db
      .select({
        id: s.parents.id,
        userId: s.parents.userId,
        name: s.parents.name,
        phone: s.parents.phone,
        email: s.parents.email,
        relation: s.studentParents.relation,
        verified: s.studentParents.verified,
        hasLogin: sql<boolean>`${s.parents.userId} is not null`,
        loginActive: s.users.isActive,
        // The family's other children, so an admin can judge a pending link.
        otherChildren: sql<string | null>`(
          select string_agg(u.name, ', ' order by u.name)
          from ${s.studentParents} sp
          join ${s.students} st on st.id = sp.student_id
          join ${s.users} u on u.id = st.user_id
          where sp.parent_id = ${s.parents.id} and sp.student_id <> ${studentId} and sp.verified
        )`,
      })
      .from(s.studentParents)
      .innerJoin(s.parents, eq(s.parents.id, s.studentParents.parentId))
      .leftJoin(s.users, eq(s.users.id, s.parents.userId))
      .where(eq(s.studentParents.studentId, studentId))
      .orderBy(asc(s.parents.name)),
    listDemos({ studentId }),
    db
      .select({ status: s.attendance.status, n: count() })
      .from(s.attendance)
      .where(eq(s.attendance.studentId, studentId))
      .groupBy(s.attendance.status),
  ]);

  return { student, enrollments, dues, parents, demos, attendance: summariseAttendance(attendanceRows) };
}

function summariseAttendance(rows: Array<{ status: string; n: number }>) {
  const total = rows.reduce((a, r) => a + r.n, 0);
  const present = rows.filter((r) => r.status === "present" || r.status === "late").reduce((a, r) => a + r.n, 0);
  return { total, present, percent: total ? Math.round((present / total) * 100) : null };
}

export async function getStudentByUserId(userId: string) {
  const [row] = await db.select().from(s.students).where(eq(s.students.userId, userId)).limit(1);
  return row ?? null;
}

// Active batches a student can join. A batch with no branch is open to every branch.
export async function listBatchChoices(branchId?: string) {
  return db
    .select({
      id: s.batches.id,
      name: s.batches.name,
      mode: s.batches.mode,
      courseId: s.courses.id,
      courseName: s.courses.name,
    })
    .from(s.batches)
    .innerJoin(s.courses, eq(s.courses.id, s.batches.courseId))
    .where(
      and(
        eq(s.batches.isActive, true),
        branchId ? or(eq(s.batches.branchId, branchId), isNull(s.batches.branchId)) : undefined,
      ),
    )
    .orderBy(asc(s.courses.name), asc(s.batches.name));
}

// For the sign-up profile step: the login's email, and whether a parent is linked yet.
export async function getSignupContact(student: { id: string; userId: string }) {
  const [[user], parents] = await Promise.all([
    db.select({ email: s.users.email }).from(s.users).where(eq(s.users.id, student.userId)),
    db.select({ id: s.studentParents.parentId }).from(s.studentParents).where(eq(s.studentParents.studentId, student.id)).limit(1),
  ]);
  return { email: user?.email ?? null, hasParent: parents.length > 0 };
}

// Where a student should come for offline classes: their branch, or else the centre.
export async function getVisitDetails(branchId: string | null) {
  const [[centre], [branch]] = await Promise.all([
    db.select({ name: s.centres.name, address: s.centres.address, phone: s.centres.phone }).from(s.centres).limit(1),
    branchId
      ? db.select({ name: s.branches.name, address: s.branches.address, phone: s.branches.phone }).from(s.branches).where(eq(s.branches.id, branchId)).limit(1)
      : Promise.resolve([]),
  ]);
  return {
    name: branch?.name ?? centre?.name ?? null,
    address: branch?.address ?? centre?.address ?? null,
    phone: branch?.phone ?? centre?.phone ?? null,
  };
}
