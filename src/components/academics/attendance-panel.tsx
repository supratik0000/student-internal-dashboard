import Link from "next/link";
import { getAttendanceForDay, getMonthlyRegister, listAttendanceRoster, type listBatches } from "@/lib/queries";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/misc";
import { Table, TBody, Tr } from "@/components/ui/table";
import { clearAttendanceDay } from "@/app/actions/academics";
import { AttendanceForm } from "./attendance-form";
import { attendedPercent, batchLabel, monthDays, monthLabel, monthRange, shiftMonth } from "./helpers";

type Batch = Awaited<ReturnType<typeof listBatches>>[number];

// The batch and date picker with the marking sheet under it. `tab` keeps the admin screen
// on its Mark tab when the picker is submitted.
export async function AttendancePanel({
  batches,
  batchId,
  date,
  today,
  tab,
}: {
  batches: Batch[];
  batchId?: string;
  date: string;
  today: string;
  tab?: string;
}) {
  const batch = batches.find((b) => b.id === batchId) ?? batches[0];
  const [students, existingRows] = batch
    ? await Promise.all([listAttendanceRoster(batch.id, date), getAttendanceForDay(batch.id, date)])
    : [[], []];
  const existing = Object.fromEntries(existingRows.map((r) => [r.studentId, r.status]));

  if (!batch) {
    return (
      <Card>
        <EmptyState title="No batches to mark" />
      </Card>
    );
  }

  return (
    <Card>
      <form key={`picker-${batch.id}-${date}`} className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
        {tab ? <input type="hidden" name="tab" value={tab} /> : null}
        <Select name="batch" defaultValue={batch.id} className="w-full sm:w-auto" aria-label="Batch">
          {batches.map((b) => (
            <option key={b.id} value={b.id}>{batchLabel(b)}</option>
          ))}
        </Select>
        <Input type="date" name="date" defaultValue={date} max={today} className="sm:w-auto" aria-label="Date" />
        <Button type="submit" variant="secondary">Open</Button>
      </form>
      <CardHeader
        title={`${batch.name} · ${formatDate(date)}`}
        description={
          existingRows.length
            ? "Already marked. Saving again updates it."
            : "Not marked yet. Everyone starts as present."
        }
        action={
          existingRows.length ? (
            <ActionButton
              action={clearAttendanceDay}
              fields={{ batchId: batch.id, date }}
              variant="ghost"
              confirmText={`Clear all attendance for ${batch.name} on ${formatDate(date)}? Use this only if the day was marked by mistake.`}
            >
              Clear this day
            </ActionButton>
          ) : null
        }
      />
      {students.length ? (
        <AttendanceForm key={`sheet-${batch.id}-${date}`} batchId={batch.id} date={date} students={students} existing={existing} />
      ) : (
        <EmptyState title="No students on this day's list">Students show here from the date they joined the batch.</EmptyState>
      )}
    </Card>
  );
}

const cellTone: Record<string, string> = {
  present: "text-emerald-700",
  late: "text-amber-700",
  absent: "bg-red-50 font-semibold text-red-700",
  leave: "text-slate-500",
};
const cellLetter: Record<string, string> = { present: "P", late: "L", absent: "A", leave: "Lv" };

// Th and Td carry wide padding that a class can't override, so this tight grid has its own cells.
const headCell = "whitespace-nowrap bg-slate-50 px-1 py-2 text-center text-xs font-semibold text-slate-500";
const nameHead = "sticky left-0 z-10 min-w-36 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-500";
const nameCell = "sticky left-0 z-10 bg-white px-3 py-2 text-xs font-medium text-slate-900";
const dayCell = "px-1 py-2 text-center text-xs";

// Month grid for one batch. `dayHref` turns each date into a link for correcting that day.
export async function AttendanceRegister({
  batchId,
  month,
  dayHref,
}: {
  batchId: string;
  month: string;
  dayHref: (date: string) => string;
}) {
  const { from, to } = monthRange(month);
  const { students, marks } = await getMonthlyRegister(batchId, from, to);
  const days = monthDays(month);
  const held = new Set(marks.map((m) => m.date));

  const byStudent = new Map<string, Map<string, string>>();
  for (const mark of marks) {
    if (!byStudent.has(mark.studentId)) byStudent.set(mark.studentId, new Map());
    byStudent.get(mark.studentId)?.set(mark.date, mark.status);
  }

  if (!students.length) return <EmptyState title={`No students in this batch for ${monthLabel(month)}`} />;

  return (
    <>
      <Table>
        <thead>
          <tr>
            <th className={nameHead}>Student</th>
            {days.map((d) => (
              <th key={d} className={headCell}>
                <Link href={dayHref(d)} prefetch={false} className={held.has(d) ? "text-indigo-600 hover:underline" : "text-slate-400 hover:underline"} title={`Open ${formatDate(d)}`}>
                  {Number(d.slice(8))}
                </Link>
              </th>
            ))}
            <th className={headCell}>Attended</th>
            <th className={headCell}>Absent</th>
            <th className={headCell}>%</th>
          </tr>
        </thead>
        <TBody>
          {students.map((st) => {
            const statuses = byStudent.get(st.id) ?? new Map<string, string>();
            const values = [...statuses.values()];
            const counts = {
              present: values.filter((v) => v === "present").length,
              late: values.filter((v) => v === "late").length,
              total: values.length,
            };
            const percent = attendedPercent(counts);
            return (
              <Tr key={st.id}>
                <td className={nameCell}>{st.name}</td>
                {days.map((d) => {
                  const status = statuses.get(d);
                  return (
                    <td key={d} className={cn(dayCell, status ? cellTone[status] : undefined)}>
                      {status ? cellLetter[status] : ""}
                    </td>
                  );
                })}
                <td className={dayCell}>{counts.present + counts.late}</td>
                <td className={dayCell}>{values.filter((v) => v === "absent").length}</td>
                <td className={cn(dayCell, "font-medium")}>{percent === null ? "—" : percent}</td>
              </Tr>
            );
          })}
        </TBody>
      </Table>
      <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
        P present · L late · A absent · Lv leave. Late counts as attended. {held.size} {held.size === 1 ? "class" : "classes"} marked this month.
      </p>
    </>
  );
}

// Previous and next month links, plus the month picker for jumping further.
export function MonthPicker({
  month,
  today,
  href,
  hidden,
  batchSelect,
}: {
  month: string;
  today: string;
  href: (month: string) => string;
  hidden?: Record<string, string>;
  batchSelect?: { batches: Batch[]; batchId: string };
}) {
  const current = today.slice(0, 7);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 print:hidden">
      <form key={`${batchSelect?.batchId}-${month}`} className="flex flex-wrap items-end gap-3">
        {Object.entries(hidden ?? {}).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {batchSelect ? (
          <Select name="batch" defaultValue={batchSelect.batchId} className="w-full sm:w-auto" aria-label="Batch">
            {batchSelect.batches.map((b) => (
              <option key={b.id} value={b.id}>{batchLabel(b)}</option>
            ))}
          </Select>
        ) : null}
        <Input type="month" name="month" defaultValue={month} max={current} className="sm:w-auto" aria-label="Month" />
        <Button type="submit" variant="secondary">Show</Button>
      </form>
      <div className="flex items-center gap-3 text-sm font-medium">
        <Link href={href(shiftMonth(month, -1))} className="text-indigo-600 hover:text-indigo-700">Previous month</Link>
        {month < current ? <Link href={href(shiftMonth(month, 1))} className="text-indigo-600 hover:text-indigo-700">Next month</Link> : null}
      </div>
    </div>
  );
}
