import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { ADMIN_ROLES, getCurrentUser, type CurrentUser } from "@/lib/auth";
import { getUploadedFile, readUpload } from "@/lib/files";
import { studentCanOpenMaterial } from "@/lib/queries";

type StoredFile = NonNullable<Awaited<ReturnType<typeof getUploadedFile>>>;

async function isParentOf(user: CurrentUser, studentUserId: string) {
  const [row] = await db
    .select({ id: s.parents.id })
    .from(s.parents)
    .innerJoin(s.studentParents, eq(s.studentParents.parentId, s.parents.id))
    .innerJoin(s.students, eq(s.students.id, s.studentParents.studentId))
    .where(
      and(
        eq(s.parents.userId, user.id),
        eq(s.students.userId, studentUserId),
        eq(s.studentParents.verified, true),
      ),
    )
    .limit(1);
  return Boolean(row);
}

// A question paper opens for staff, and for a student once they have started its test.
async function canReadQuestionPaper(file: StoredFile, user: CurrentUser) {
  if (user.role !== "student") return user.role !== "parent";
  const [row] = await db
    .select({ id: s.mockAttempts.id })
    .from(s.mockAttempts)
    .innerJoin(s.mockTests, eq(s.mockTests.id, s.mockAttempts.testId))
    .innerJoin(s.students, eq(s.students.id, s.mockAttempts.studentId))
    .where(and(eq(s.students.userId, user.id), eq(s.mockTests.paperUrl, `/files/${file.id}`)))
    .limit(1);
  return Boolean(row);
}

// Answer pages are seen by the student and the one checker the paper went to. Once it is
// marked, the student's admins may look too. Webcam photos are for the checker and admins.
async function canReadSittingFile(file: StoredFile, user: CurrentUser) {
  const [row] = await db
    .select({ checkerId: s.mockAttempts.checkerId, checkedAt: s.mockAttempts.checkedAt, studentUserId: s.students.userId, branchId: s.students.branchId })
    .from(s.mockAttemptFiles)
    .innerJoin(s.mockAttempts, eq(s.mockAttempts.id, s.mockAttemptFiles.attemptId))
    .innerJoin(s.students, eq(s.students.id, s.mockAttempts.studentId))
    .where(eq(s.mockAttemptFiles.fileId, file.id))
    .limit(1);
  if (!row) return false;
  if (row.checkerId === user.id) return true;
  if (file.kind === "answer_sheet" && row.studentUserId === user.id) return true;
  const isAdmin = user.role === "super_admin" || (user.role === "branch_admin" && row.branchId !== null && row.branchId === user.branchId);
  if (!isAdmin) return false;
  return file.kind === "webcam" || row.checkedAt !== null;
}

// Who may open a file. The logo is public; everything else needs a login.
async function canRead(file: StoredFile, user: CurrentUser | null) {
  if (file.kind === "logo") return true;
  if (!user) return false;
  if (file.kind === "ebook") return true;
  if (file.kind === "question_paper") return canReadQuestionPaper(file, user);
  if (file.kind === "answer_sheet" || file.kind === "webcam") return canReadSittingFile(file, user);
  if (file.kind === "study_material") {
    if (user.role === "student") return studentCanOpenMaterial(user.id, `/files/${file.id}`);
    return user.role !== "parent";
  }

  // Photos and resumes are personal.
  if (ADMIN_ROLES.includes(user.role)) return true;
  if (file.ownerUserId === user.id) return true;
  if (file.kind === "photo") {
    if (user.role === "teacher") return true;
    if (user.role === "parent" && file.ownerUserId) return isParentOf(user, file.ownerUserId);
  }
  return false;
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const notFound = new Response("Not found", { status: 404 });
  if (!z.uuid().safeParse(id).success) return notFound;

  const user = await getCurrentUser();
  const file = await getUploadedFile(id);
  // Same answer whether the file is missing or off limits, so ids can't be probed.
  if (!file || !(await canRead(file, user))) return notFound;

  const bytes = await readUpload(file.storageKey).catch(() => null);
  if (!bytes) return notFound;

  const inline = file.mimeType.startsWith("image/") || file.mimeType === "application/pdf";
  const safeName = file.originalName.replace(/[^\w.\- ]+/g, "_");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(bytes.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safeName}"`,
      "Cache-Control": file.kind === "logo" ? "public, max-age=3600" : "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
