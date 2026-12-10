import { and, asc, eq, isNull, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { branchScope } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { addTemplate, excelResponse, newWorkbook } from "@/lib/domain/excel";
import { STUDENT_COLUMNS, STUDENT_NOTES, STUDENT_SHEET } from "@/lib/domain/imports/students";

export async function GET() {
  const admin = await requireAdmin();
  const scope = branchScope(admin);

  const [branches, batches] = await Promise.all([
    db
      .select({ name: s.branches.name })
      .from(s.branches)
      .where(and(eq(s.branches.isActive, true), scope ? eq(s.branches.id, scope) : undefined))
      .orderBy(asc(s.branches.name)),
    db
      .selectDistinct({ name: s.batches.name })
      .from(s.batches)
      .where(and(eq(s.batches.isActive, true), scope ? or(eq(s.batches.branchId, scope), isNull(s.batches.branchId)) : undefined))
      .orderBy(asc(s.batches.name)),
  ]);

  const workbook = newWorkbook();
  addTemplate(workbook, STUDENT_SHEET, STUDENT_COLUMNS, STUDENT_NOTES, [
    { name: "Branch", values: branches.map((b) => b.name) },
    { name: "Batch", values: batches.map((b) => b.name) },
  ]);
  return excelResponse(workbook, "student-import-template.xlsx");
}
