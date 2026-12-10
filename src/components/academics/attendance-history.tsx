import Link from "next/link";
import { getStudentAttendanceTotals, listStudentAttendance } from "@/lib/queries";
import { formatDate, todayIST } from "@/lib/format";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";
import { attendedPercent, monthLabel, monthRange, shiftMonth, weekdayLabel } from "./helpers";

// One student's attendance, class by class for a month. Students, parents and admins all see
// this. Callers must have checked this person may see this student.
export async function AttendanceHistory({
  studentId,
  month,
  monthHref,
}: {
  studentId: string;
  month: string;
  monthHref: (month: string) => string;
}) {
  const { from, to } = monthRange(month);
  const [overall, rows] = await Promise.all([getStudentAttendanceTotals(studentId), listStudentAttendance(studentId, from, to)]);

  const count = (status: string) => rows.filter((r) => r.status === status).length;
  const inMonth = { present: count("present"), late: count("late"), total: rows.length };
  const overallPercent = attendedPercent(overall);
  const monthPercent = attendedPercent(inMonth);
  const absent = count("absent");
  const current = todayIST().slice(0, 7);

  const nav = "text-sm font-medium text-indigo-600 hover:text-indigo-700";

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3">
        <StatCard
          label="Overall attendance"
          value={overallPercent === null ? "—" : `${overallPercent}%`}
          tone="indigo"
          hint={overall.total ? `${overall.present + overall.late} of ${overall.total} classes` : "No classes marked yet"}
        />
        <StatCard
          label={monthLabel(month)}
          value={monthPercent === null ? "—" : `${monthPercent}%`}
          tone="emerald"
          hint={rows.length ? `${inMonth.present + inMonth.late} of ${rows.length} classes` : "No classes marked"}
        />
        <StatCard label="Absent this month" value={absent} tone={absent ? "red" : "slate"} hint={`${count("late")} late · ${count("leave")} on leave`} />
      </div>

      <Card className="mt-6">
        <CardHeader
          title={monthLabel(month)}
          action={
            <div className="flex gap-4">
              <Link href={monthHref(shiftMonth(month, -1))} className={nav}>Previous month</Link>
              {month < current ? <Link href={monthHref(shiftMonth(month, 1))} className={nav}>Next month</Link> : null}
            </div>
          }
        />
        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Batch</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <TBody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td className="whitespace-nowrap">{weekdayLabel(r.date)}, {formatDate(r.date)}</Td>
                  <Td>{r.batchName}</Td>
                  <Td><StatusBadge status={r.status} /></Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No classes marked in this month" />
        )}
      </Card>
    </>
  );
}
