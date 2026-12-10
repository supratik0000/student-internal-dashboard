import { branchScope } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { canManageBatch, getBatch, getBatchAttendanceReport, getMonthlyRegister, listAbsences, listLowAttendance } from "@/lib/queries";
import { formatDate, todayIST } from "@/lib/format";
import { attendedPercent, monthDays, monthRange, readAttendanceParams } from "@/components/academics/helpers";

type Cell = string | number | null;

function csvCell(value: Cell) {
  if (typeof value === "number") return String(value);
  let text = value ?? "";
  // Excel would run a cell starting with one of these as a formula.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvResponse(rows: Cell[][], fileName: string) {
  // The leading mark tells Excel the file is UTF-8, so names and dashes stay intact.
  const body = `﻿${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}

const STUDENT_TOTALS = ["Present", "Late", "Absent", "Leave", "Classes", "Attendance %"];

export async function GET(request: Request) {
  const user = await requireAdmin();
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const filters = readAttendanceParams(sp, todayIST());
  const { tab, batchId, from, to, month, below } = filters;
  const branchId = branchScope(user);
  const notFound = new Response("Not found", { status: 404 });

  // A branch admin can't reach another branch's batch by changing the address.
  if (batchId && !(await canManageBatch(user, batchId))) return notFound;

  if (tab === "low") {
    const { rows } = await listLowAttendance({ from, to, below, batchId, branchId });
    return csvResponse(
      [
        ["Student", "Student ID", "Mobile", "Batch", ...STUDENT_TOTALS],
        ...rows.map((r) => [r.name, r.studentCode, r.phone, r.batchName, r.present, r.late, r.absent, r.leave, r.total, r.percent]),
      ],
      `low-attendance-${from}-to-${to}.csv`,
    );
  }

  if (tab === "absent") {
    const { rows } = await listAbsences({ from, to, batchId, branchId });
    return csvResponse(
      [["Date", "Student", "Student ID", "Mobile", "Batch"], ...rows.map((r) => [formatDate(r.date), r.name, r.studentCode, r.phone, r.batchName])],
      `absent-list-${from}-to-${to}.csv`,
    );
  }

  const batch = batchId ? await getBatch(batchId) : null;
  if (!batch) return notFound;

  if (tab === "register") {
    const range = monthRange(month);
    const { students, marks } = await getMonthlyRegister(batch.id, range.from, range.to);
    const days = monthDays(month);
    const status = new Map(marks.map((m) => [`${m.studentId}:${m.date}`, m.status]));
    return csvResponse(
      [
        ["Student", "Student ID", ...days.map((d) => formatDate(d))],
        ...students.map((st) => [st.name, st.studentCode, ...days.map((d) => status.get(`${st.id}:${d}`) ?? "")]),
      ],
      `attendance-register-${month}.csv`,
    );
  }

  if (tab === "report") {
    const { students } = await getBatchAttendanceReport(batch.id, from, to);
    return csvResponse(
      [
        ["Student", "Student ID", ...STUDENT_TOTALS],
        ...students.map((st) => [st.name, st.studentCode, st.present, st.late, st.absent, st.leave, st.total, attendedPercent(st)]),
      ],
      `attendance-report-${from}-to-${to}.csv`,
    );
  }

  return notFound;
}
