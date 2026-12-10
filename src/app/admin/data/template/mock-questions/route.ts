import { requireSuperAdmin } from "@/lib/auth";
import { addTemplate, excelResponse, newWorkbook } from "@/lib/domain/excel";
import { MOCK_COLUMNS, MOCK_NOTES, MOCK_SHEET } from "@/lib/domain/imports/mock-questions";

export async function GET() {
  await requireSuperAdmin();
  const workbook = newWorkbook();
  addTemplate(workbook, MOCK_SHEET, MOCK_COLUMNS, MOCK_NOTES);
  return excelResponse(workbook, "mock-test-questions.xlsx");
}
