import "server-only";
import { eq, like, sql, type AnyColumn } from "drizzle-orm";
import { db, schema as s } from "@/db";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function currentSessionName(tx: Tx) {
  const [row] = await tx
    .select({ name: s.academicSessions.name })
    .from(s.academicSessions)
    .where(eq(s.academicSessions.isCurrent, true))
    .limit(1);
  return row?.name ?? String(new Date().getFullYear());
}

// "Main Branch" -> "MAIN"
function branchPrefix(name: string | null | undefined) {
  const word = (name ?? "CTR").split(/\s+/)[0].replace(/[^a-z0-9]/gi, "");
  return (word || "CTR").slice(0, 4).toUpperCase();
}

// The highest number used after this prefix. Compared as numbers, and anything else after
// the prefix (an imported or hand-typed value) is ignored, so one odd value can't stop
// new numbers being issued.
async function highestNumber(tx: Tx, table: typeof s.feeDues | typeof s.students, column: AnyColumn, prefix: string) {
  const suffix = sql`substr(${column}, ${prefix.length + 1})`;
  const [row] = await tx
    .select({ n: sql<string | null>`max(${suffix}::bigint)` })
    .from(table)
    .where(sql`${like(column, `${prefix}%`)} and ${suffix} ~ '^[0-9]{1,15}$'`);
  return Number(row.n ?? 0);
}

// Next receipt number for a branch in the current session, e.g. MAIN/2026-27/00042.
// Must run inside a transaction; the advisory lock stops two staff members from
// getting the same number at the same moment.
export async function nextReceiptNo(tx: Tx, branchName: string | null | undefined) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('receipt_no'))`);
  const prefix = `${branchPrefix(branchName)}/${await currentSessionName(tx)}/`;
  const n = (await highestNumber(tx, s.feeDues, s.feeDues.receiptNo, prefix)) + 1;
  return `${prefix}${String(n).padStart(5, "0")}`;
}

// Next student ID for the current session's start year, e.g. STU-2026-0007.
export async function nextStudentCode(tx: Tx) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('student_code'))`);
  const year = (await currentSessionName(tx)).slice(0, 4);
  const prefix = `STU-${year}-`;
  const n = (await highestNumber(tx, s.students, s.students.studentCode, prefix)) + 1;
  return `${prefix}${String(n).padStart(4, "0")}`;
}

// Splits a total into `count` whole-rupee parts that add up exactly.
export function splitAmount(total: number, count: number) {
  const base = Math.floor(total / count);
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? total - base * (count - 1) : base));
}

// Shares a discount across dues in proportion to their amounts. The shares add up
// exactly and no due gets more discount than its own amount.
export function shareDiscount(amounts: number[], discount: number) {
  const total = amounts.reduce((a, n) => a + n, 0);
  let running = 0;
  let given = 0;
  return amounts.map((amount) => {
    running += amount;
    const upToHere = total ? Math.floor((discount * running) / total) : 0;
    const share = upToHere - given;
    given = upToHere;
    return share;
  });
}

// Adds days to a YYYY-MM-DD date. Use a negative number to go back.
export function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Adds whole months to a YYYY-MM-DD date, clamping to the month's last day.
export function addMonths(isoDate: string, months: number) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}
