import { requireAdmin } from "@/lib/auth";
import { addTemplate, excelResponse, newWorkbook } from "@/lib/excel";
import { FEE_COLUMNS, FEE_NOTES, FEE_SHEET } from "../../import-fees";

export async function GET() {
  await requireAdmin();
  const workbook = newWorkbook();
  addTemplate(workbook, FEE_SHEET, FEE_COLUMNS, FEE_NOTES);
  return excelResponse(workbook, "fee-import-template.xlsx");
}
