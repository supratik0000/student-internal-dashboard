import "server-only";
import { and, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { branchScope } from "@/lib/access";
import type { CurrentUser } from "@/lib/auth";
import { nextReceiptNo } from "@/lib/domain/codes";
import { cellDate, cellRupees, cellText, type ImportColumn, type SheetRow } from "@/lib/domain/excel";
import { formatDate, formatINR, titleCase, todayIST } from "@/lib/format";
import { errorState } from "@/lib/domain/student";
import { normalizePhone } from "@/lib/validation";
import type { Checked, ImportResult, RowNote } from "@/lib/domain/imports/types";

export const FEE_SHEET = "Fee records";

// There is deliberately no column for payment or transaction details. Fees are paid at
// the counter and only paid or unpaid, the date and the receipt number are kept.
export const FEE_COLUMNS: ImportColumn[] = [
  { key: "studentCode", header: "Student ID", aliases: ["ID", "Student code"], help: "The student's ID in the app. Give this or the mobile number.", example: "STU-2024-0012" },
  { key: "phone", header: "Mobile", aliases: ["Phone", "Mobile number", "Mobile no", "Phone number"], help: "The student's mobile number. Give this or the student ID.", example: "9830012345" },
  { key: "title", header: "Fee name", required: true, aliases: ["Fee", "Title", "Fee title"], width: 28, help: "What the fee is for.", example: "Instalment 1" },
  { key: "amount", header: "Amount", required: true, help: "Whole rupees, before any discount.", example: "5000" },
  { key: "discount", header: "Discount", help: "Whole rupees off the amount. Blank means none.", example: "500" },
  { key: "dueDate", header: "Due date", help: "DD-MM-YYYY. Needed for an unpaid fee. A paid fee with no due date uses the paid date.", example: "01-06-2024" },
  { key: "status", header: "Status", options: ["Paid", "Unpaid"], help: "Paid or Unpaid. Blank means Paid if a paid date is given, otherwise Unpaid.", example: "Paid" },
  { key: "paidOn", header: "Paid on", aliases: ["Paid date", "Payment date"], help: "DD-MM-YYYY. Needed for a paid fee.", example: "28-05-2024" },
  { key: "receiptNo", header: "Receipt number", aliases: ["Receipt", "Receipt no"], width: 22, help: "Your old receipt number, kept as it is. A paid fee left blank gets a new number.", example: "OLD/2024/0178" },
];

export const FEE_NOTES = [
  "Fill in the Fee records sheet, one fee on each row. Do not change the headings.",
  "Import your students first: each fee must match a student already in the app.",
  "Unpaid fees with a past due date count as overdue, so the centre's late fee rule and overdue reminders apply to them.",
];

const SHOWN = ["Student", "Fee", "Amount", "Discount", "Due date", "Status", "Paid on", "Receipt"];

const blank = (v: unknown) => (v === "" ? undefined : v);
const rupees = (message: string) => z.number(message).int(message).max(10_000_000, message);
const dateFormat = (label: string) => `${label} must look like 15-04-2024`;

const rowSchema = z.object({
  title: z.string().min(2, "Enter the fee name").max(120, "Keep the fee name under 120 characters"),
  amount: rupees("Enter the amount in whole rupees").min(1, "Enter the amount in whole rupees"),
  discount: rupees("Enter the discount in whole rupees"),
  dueDate: z.iso.date(dateFormat("Due date")).optional(),
  status: z.enum(["paid", "unpaid"], "Status must be Paid or Unpaid"),
  paidOn: z.iso.date(dateFormat("Paid on")).optional(),
  receiptNo: z.preprocess(blank, z.string().max(60, "Receipt number is too long").optional()),
});

type FeeData = z.infer<typeof rowSchema> & {
  dueDate: string;
  studentId: string;
  branchName: string | null;
};

function unique(values: string[]) {
  return [...new Set(values.filter(Boolean))];
}

function dueKey(studentId: string, title: string, amount: number, dueDate: string) {
  return [studentId, title.toLowerCase(), amount, dueDate].join("|");
}

// Everything already in the app that the rows are checked against. A student outside a
// branch admin's branch isn't loaded, so to them that student doesn't exist.
async function loadContext(rows: SheetRow[], admin: CurrentUser) {
  const column = (key: string) => rows.map((r) => cellText(r.cells[key]));
  const scope = branchScope(admin);
  const codes = unique(column("studentCode"));
  const phones = unique(column("phone").map(normalizePhone));
  const receipts = unique(column("receiptNo"));

  const students = await db
    .select({
      id: s.students.id,
      code: s.students.studentCode,
      phone: s.users.phone,
      name: s.users.name,
      branchName: s.branches.name,
    })
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .leftJoin(s.branches, eq(s.branches.id, s.students.branchId))
    .where(
      and(
        or(inArray(s.students.studentCode, codes), inArray(s.users.phone, phones)),
        scope ? eq(s.students.branchId, scope) : undefined,
      ),
    );

  const [dues, takenReceipts] = await Promise.all([
    db
      .select({ studentId: s.feeDues.studentId, title: s.feeDues.title, amount: s.feeDues.amount, dueDate: s.feeDues.dueDate })
      .from(s.feeDues)
      .where(inArray(s.feeDues.studentId, students.map((x) => x.id))),
    db.select({ receiptNo: s.feeDues.receiptNo }).from(s.feeDues).where(inArray(s.feeDues.receiptNo, receipts)),
  ]);

  return {
    byCode: new Map(students.filter((x) => x.code).map((x) => [x.code, x])),
    byPhone: new Map(students.map((x) => [x.phone, x])),
    existingDues: new Set(dues.map((d) => dueKey(d.studentId, d.title, d.amount, d.dueDate))),
    takenReceipts: new Set(takenReceipts.map((r) => r.receiptNo)),
  };
}

// Checks every row without saving anything. A fee already on record is skipped, so the
// same file can be uploaded again without doubling anyone's fees.
export async function checkFees(rows: SheetRow[], admin: CurrentUser): Promise<Checked<FeeData>> {
  const ctx = await loadContext(rows, admin);
  const today = todayIST();
  const seenDues = new Map<string, number>();
  const seenReceipts = new Map<string, number>();
  const result: Checked<FeeData> = { columns: SHOWN, valid: [], skipped: [], errors: [] };

  for (const { row, cells } of rows) {
    const value = (key: string) => cellText(cells[key]);
    const code = value("studentCode");
    const phone = normalizePhone(value("phone"));
    const paidOn = cellDate(cells.paidOn);
    const discount = cellRupees(cells.discount);

    const parsed = rowSchema.safeParse({
      title: value("title"),
      amount: cellRupees(cells.amount),
      discount: discount === undefined ? 0 : discount,
      dueDate: cellDate(cells.dueDate),
      status: value("status").toLowerCase() || (paidOn ? "paid" : "unpaid"),
      paidOn,
      receiptNo: value("receiptNo"),
    });
    const problems = parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
    const d = parsed.data;

    const byCode = code ? ctx.byCode.get(code) : undefined;
    const byPhone = phone ? ctx.byPhone.get(phone) : undefined;
    const student = code ? byCode : byPhone;
    if (!code && !phone) problems.push("Add the student ID or mobile number.");
    else if (!student) problems.push(code ? "No student has this student ID." : "No student has this mobile number.");
    else if (code && phone && byPhone?.id !== byCode?.id) problems.push("The student ID and mobile number belong to different students.");

    const who = student?.name ?? (code || phone || "No student");

    if (d) {
      if (d.discount > d.amount) problems.push("Discount can't be more than the amount.");
      if (d.status === "paid" && !d.paidOn) problems.push("Add the date this fee was paid.");
      if (d.status === "unpaid" && d.paidOn) problems.push("An unpaid fee can't have a paid date.");
      if (d.status === "unpaid" && d.receiptNo) problems.push("An unpaid fee can't have a receipt number.");
      if (d.status === "unpaid" && !d.dueDate) problems.push("Add the due date.");
      if (d.paidOn && d.paidOn > today) problems.push("The paid date can't be in the future.");
    }

    const dueDate = d?.dueDate ?? d?.paidOn;
    if (!student || !d || !dueDate) {
      result.errors.push({ row, who, note: problems.join(" ") });
      continue;
    }

    // Skipped before the receipt checks, because a fee imported earlier already holds
    // its own receipt number.
    const key = dueKey(student.id, d.title, d.amount, dueDate);
    if (ctx.existingDues.has(key)) {
      result.skipped.push({ row, who, note: "This fee is already on record." });
      continue;
    }
    const firstSeen = seenDues.get(key);
    if (firstSeen) {
      result.skipped.push({ row, who, note: `Same fee as row ${firstSeen}.` });
      continue;
    }

    if (d.receiptNo) {
      if (ctx.takenReceipts.has(d.receiptNo)) problems.push("This receipt number is already in use.");
      else if (seenReceipts.has(d.receiptNo)) problems.push(`Same receipt number as row ${seenReceipts.get(d.receiptNo)}.`);
      else seenReceipts.set(d.receiptNo, row);
      // New receipts carry on from the highest number, which needs these to end in five digits.
      if (/^[A-Z0-9]{1,4}\/\d{4}-\d{2}\//.test(d.receiptNo) && !/\/\d{5}$/.test(d.receiptNo)) {
        problems.push("A receipt number in the MAIN/2026-27/ style must end in five digits, such as MAIN/2026-27/00012.");
      }
    }

    if (problems.length) {
      result.errors.push({ row, who, note: problems.join(" ") });
      continue;
    }

    seenDues.set(key, row);
    result.valid.push({
      row,
      who,
      data: { ...d, dueDate, studentId: student.id, branchName: student.branchName },
      cells: [
        who,
        d.title,
        formatINR(d.amount),
        d.discount ? formatINR(d.discount) : "—",
        formatDate(dueDate),
        titleCase(d.status),
        formatDate(d.paidOn),
        d.receiptNo ?? (d.status === "paid" ? "New number" : "—"),
      ],
    });
  }
  return result;
}

// Saves each valid row on its own, so one bad row can't undo the others. The rows are
// checked again here, because anything can have changed since the preview.
export async function saveFees(rows: SheetRow[], admin: CurrentUser): Promise<ImportResult> {
  const check = await checkFees(rows, admin);
  const errors: RowNote[] = [...check.errors];
  let imported = 0;

  for (const { row, who, data: d } of check.valid) {
    try {
      await db.transaction(async (tx) => {
        const paid = d.status === "paid";
        await tx.insert(s.feeDues).values({
          studentId: d.studentId,
          title: d.title,
          amount: d.amount,
          discount: d.discount,
          dueDate: d.dueDate,
          status: d.status,
          paidOn: paid ? d.paidOn : null,
          receiptNo: paid ? (d.receiptNo ?? (await nextReceiptNo(tx, d.branchName))) : null,
          markedBy: paid ? admin.id : null,
        });
      });
      imported += 1;
    } catch (err) {
      errors.push({ row, who, note: errorState(err, "This row could not be saved.").message ?? "This row could not be saved." });
    }
  }

  return { imported, skipped: check.skipped, errors: errors.sort((a, b) => a.row - b.row), logins: [], loginsFile: null };
}
