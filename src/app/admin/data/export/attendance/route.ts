import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { branchScope, canAccessBranch } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { addTable, excelDate, excelResponse, newWorkbook } from "@/lib/domain/excel";
import { titleCase, todayIST } from "@/lib/format";
import { optionalDate, optionalUuid } from "@/lib/validation";

const querySchema = z.object({ batchId: optionalUuid, from: optionalDate, to: optionalDate });

export async function GET(request: Request) {
  const admin = await requireAdmin();
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return new Response("Those filters are not valid.", { status: 400 });
  const { batchId, from, to } = query.data;
  const scope = branchScope(admin);

  if (batchId) {
    const [batch] = await db.select({ branchId: s.batches.branchId }).from(s.batches).where(eq(s.batches.id, batchId)).limit(1);
    // A batch with no branch is open to every branch.
    if (!batch || (batch.branchId && !canAccessBranch(admin, batch.branchId))) return new Response("Not found", { status: 404 });
  }

  const rows = await db
    .select({
      date: s.attendance.date,
      status: s.attendance.status,
      batch: s.batches.name,
      course: s.courses.name,
      studentCode: s.students.studentCode,
      student: s.users.name,
    })
    .from(s.attendance)
    .innerJoin(s.batches, eq(s.batches.id, s.attendance.batchId))
    .innerJoin(s.courses, eq(s.courses.id, s.batches.courseId))
    .innerJoin(s.students, eq(s.students.id, s.attendance.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(
      and(
        batchId ? eq(s.attendance.batchId, batchId) : undefined,
        from ? gte(s.attendance.date, from) : undefined,
        to ? lte(s.attendance.date, to) : undefined,
        scope ? eq(s.students.branchId, scope) : undefined,
      ),
    )
    .orderBy(desc(s.attendance.date), asc(s.batches.name), asc(s.users.name));

  const workbook = newWorkbook();
  addTable(
    workbook,
    "Attendance",
    [
      { header: "Date", width: 13, date: true },
      { header: "Course", width: 26 },
      { header: "Batch", width: 24 },
      { header: "Student ID", width: 18 },
      { header: "Student", width: 26 },
      { header: "Status", width: 11 },
    ],
    rows.map((r) => [excelDate(r.date), r.course, r.batch, r.studentCode, r.student, titleCase(r.status)]),
  );
  return excelResponse(workbook, `attendance-${todayIST()}.xlsx`);
}
