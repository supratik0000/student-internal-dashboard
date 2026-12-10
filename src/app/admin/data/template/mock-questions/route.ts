import { requireUser } from "@/lib/auth";
import { addTemplate, excelResponse, newWorkbook } from "@/lib/excel";
import { MOCK_COLUMNS, MOCK_NOTES, MOCK_SHEET } from "@/app/admin/mock-tests/columns";

export async function GET() {
  await requireUser(["super_admin"]);
  const workbook = newWorkbook();
  addTemplate(workbook, MOCK_SHEET, MOCK_COLUMNS, MOCK_NOTES);
  return excelResponse(workbook, "mock-test-questions.xlsx");
}
