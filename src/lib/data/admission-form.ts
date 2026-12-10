import "server-only";
import { and, desc, eq, ne } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { AdmissionFormData } from "@/components/documents/admission-form";
import { formatTime } from "@/lib/format";
import { getDocumentCentre, imageSrc } from "@/lib/domain/id-card";
import { getCurrentSession } from "@/lib/queries";

// Callers must check the user's role with requireUser() before calling this.
// With no student id it returns the data for a blank form.
export async function getAdmissionForm(studentId?: string): Promise<AdmissionFormData | null> {
  const [centre, session] = await Promise.all([getDocumentCentre(), getCurrentSession()]);
  if (!centre) return null;
  if (!studentId) return { centre, sessionName: session?.name ?? null, student: null, parents: [], courses: [] };

  const [student] = await db
    .select({
      branchId: s.students.branchId,
      name: s.users.name,
      phone: s.users.phone,
      email: s.users.email,
      studentCode: s.students.studentCode,
      mode: s.students.mode,
      dateOfBirth: s.students.dateOfBirth,
      gender: s.students.gender,
      address: s.students.address,
      city: s.students.city,
      pincode: s.students.pincode,
      college: s.students.college,
      qualification: s.students.qualification,
      photoUrl: s.students.photoUrl,
      admissionDate: s.students.admissionDate,
    })
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(eq(s.students.id, studentId))
    .limit(1);
  if (!student) return null;

  const [parents, enrollments] = await Promise.all([
    // An unconfirmed link may be a stranger's mobile typed by the student, so it isn't printed.
    db
      .select({ name: s.parents.name, relation: s.studentParents.relation, phone: s.parents.phone, email: s.parents.email })
      .from(s.studentParents)
      .innerJoin(s.parents, eq(s.parents.id, s.studentParents.parentId))
      .where(and(eq(s.studentParents.studentId, studentId), eq(s.studentParents.verified, true))),
    db
      .select({
        courseName: s.courses.name,
        batchName: s.batches.name,
        days: s.batches.days,
        startTime: s.batches.startTime,
        endTime: s.batches.endTime,
        sessionName: s.academicSessions.name,
      })
      .from(s.enrollments)
      .innerJoin(s.batches, eq(s.batches.id, s.enrollments.batchId))
      .innerJoin(s.courses, eq(s.courses.id, s.batches.courseId))
      .leftJoin(s.academicSessions, eq(s.academicSessions.id, s.batches.sessionId))
      .where(and(eq(s.enrollments.studentId, studentId), ne(s.enrollments.status, "dropped")))
      .orderBy(desc(s.enrollments.enrolledOn)),
  ]);

  return {
    centre,
    sessionName: enrollments[0]?.sessionName ?? session?.name ?? null,
    student: { ...student, photoUrl: imageSrc(student.photoUrl) },
    parents,
    courses: enrollments.map((e) => ({
      courseName: e.courseName,
      batchName: e.batchName,
      timing: [e.days.join(", "), e.startTime ? `${formatTime(e.startTime)} to ${formatTime(e.endTime)}` : ""]
        .filter(Boolean)
        .join(" · "),
    })),
  };
}
