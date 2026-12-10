import { z } from "zod";
import { branchScope } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { addTable, excelDate, excelResponse, newWorkbook } from "@/lib/domain/excel";
import { todayIST } from "@/lib/format";
import { listFeeDues } from "@/lib/queries";
import { optionalDate } from "@/lib/validation";

const querySchema = z.object({
  status: z.enum(["all", "unpaid", "overdue", "upcoming", "paid"]).catch("all"),
  from: optionalDate,
  to: optionalDate,
});

// The list is read in pages so the export can never quietly stop short.
const READ_SIZE = 1000;

async function allDues(filters: z.infer<typeof querySchema> & { branchId?: string }) {
  const rows = [];
  for (let page = 1; ; page++) {
    const { rows: chunk } = await listFeeDues({ ...filters, page, pageSize: READ_SIZE });
    rows.push(...chunk);
    if (chunk.length < READ_SIZE) return rows;
  }
}

export async function GET(request: Request) {
  const admin = await requireAdmin();
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return new Response("Those dates are not valid.", { status: 400 });

  const rows = await allDues({ ...query.data, branchId: branchScope(admin) });
  const today = todayIST();

  const workbook = newWorkbook();
  addTable(
    workbook,
    "Fee dues",
    [
      { header: "Student ID", width: 18 },
      { header: "Student", width: 26 },
      { header: "Mobile", width: 14 },
      { header: "Fee", width: 30 },
      { header: "Amount (Rs)", width: 13 },
      { header: "Discount (Rs)", width: 13 },
      { header: "Late fee (Rs)", width: 13 },
      { header: "Payable (Rs)", width: 13 },
      { header: "Due date", width: 13, date: true },
      { header: "Status", width: 11 },
      { header: "Paid on", width: 13, date: true },
      { header: "Receipt number", width: 22 },
    ],
    rows.map((d) => [
      d.studentCode,
      d.studentName,
      d.phone,
      d.title,
      d.amount,
      d.discount,
      d.lateFee,
      d.amount - d.discount + d.lateFee,
      excelDate(d.dueDate),
      d.status === "paid" ? "Paid" : d.dueDate < today ? "Overdue" : "Unpaid",
      excelDate(d.paidOn),
      d.receiptNo,
    ]),
  );
  return excelResponse(workbook, `fee-dues-${today}.xlsx`);
}
