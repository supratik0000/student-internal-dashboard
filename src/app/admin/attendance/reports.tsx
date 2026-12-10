import type { ReactNode } from "react";
import Link from "next/link";
import { getBatchAttendanceReport, listAbsences, listLowAttendance, type listBatches } from "@/lib/queries";
import { formatDate } from "@/lib/format";
import { PAGE_SIZE } from "@/lib/pagination";
import { AttendanceRegister, MonthPicker } from "@/components/academics/attendance-panel";
import { attendedPercent, batchLabel, monthLabel, weekdayLabel, type readAttendanceParams } from "@/components/academics/helpers";
import { PrintFrame } from "@/components/academics/print-frame";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { PrintButton } from "@/components/ui/print-button";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";

type Batch = Awaited<ReturnType<typeof listBatches>>[number];
type Filters = ReturnType<typeof readAttendanceParams>;

function query(filters: Filters, extra: Record<string, string | number | undefined>) {
  const p = new URLSearchParams({ tab: filters.tab });
  for (const [name, value] of Object.entries(extra)) if (value !== undefined) p.set(name, String(value));
  return p;
}

function studentLink(id: string, name: string) {
  return <Link href={`/admin/attendance/student/${id}`} className="font-medium text-slate-900 hover:text-indigo-600">{name}</Link>;
}

function Toolbar({ download }: { download: string }) {
  return (
    <div className="flex flex-wrap justify-end gap-2 print:hidden">
      <a href={download} className={buttonClass("secondary")}>Download for Excel (CSV)</a>
      <PrintButton />
    </div>
  );
}

function FilterForm({
  filters,
  batches,
  allBatches,
  children,
}: {
  filters: Filters;
  batches: Batch[];
  allBatches?: boolean;
  children?: ReactNode;
}) {
  return (
    <Card className="mb-4 print:hidden">
      <form key={`${filters.batchId}-${filters.from}-${filters.to}-${filters.below}`} className="flex flex-wrap items-end gap-3 p-4">
        <input type="hidden" name="tab" value={filters.tab} />
        <Field label="Batch" htmlFor="rp-batch" className="w-full sm:w-auto">
          <Select id="rp-batch" name="batch" defaultValue={filters.batchId ?? ""}>
            {allBatches ? <option value="">All batches</option> : <option value="">Choose a batch</option>}
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{batchLabel(b)}</option>
            ))}
          </Select>
        </Field>
        <Field label="From" htmlFor="rp-from">
          <Input id="rp-from" type="date" name="from" defaultValue={filters.from} className="sm:w-auto" />
        </Field>
        <Field label="To" htmlFor="rp-to">
          <Input id="rp-to" type="date" name="to" defaultValue={filters.to} className="sm:w-auto" />
        </Field>
        {children}
        <Button type="submit" variant="secondary">Show</Button>
      </form>
    </Card>
  );
}

function RangeHeading({ title, from, to }: { title: string; from: string; to: string }) {
  return (
    <h2 className="mb-3 hidden text-lg font-semibold text-slate-900 print:block">
      {title}: {formatDate(from)} to {formatDate(to)}
    </h2>
  );
}

export async function BatchReport({ batches, filters }: { batches: Batch[]; filters: Filters }) {
  const batch = batches.find((b) => b.id === filters.batchId);
  const { from, to } = filters;
  if (!batch) {
    return (
      <>
        <FilterForm filters={filters} batches={batches} />
        <Card>
          <EmptyState title="Choose a batch to see its report" />
        </Card>
      </>
    );
  }

  const { students, days } = await getBatchAttendanceReport(batch.id, from, to);
  const totals = days.reduce(
    (a, d) => ({ present: a.present + d.present, late: a.late + d.late, total: a.total + d.total, absent: a.absent + d.absent }),
    { present: 0, late: 0, total: 0, absent: 0 },
  );
  const percent = attendedPercent(totals);
  const download = `/admin/attendance/export?${query(filters, { batch: batch.id, from, to })}`;

  return (
    <>
      <PrintFrame />
      <FilterForm filters={filters} batches={batches} />
      <RangeHeading title={batch.name} from={from} to={to} />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3">
        <StatCard label="Classes marked" value={days.length} tone="slate" />
        <StatCard label="Attendance" value={percent === null ? "—" : `${percent}%`} tone="indigo" hint="Late counts as attended" />
        <StatCard label="Absences" value={totals.absent} tone={totals.absent ? "red" : "slate"} />
      </div>
      <Toolbar download={download} />

      <Card className="mt-4">
        <CardHeader title="By student" description={`${batch.name} · ${formatDate(from)} to ${formatDate(to)}`} />
        {students.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Student</Th>
                <Th className="text-right">Present</Th>
                <Th className="text-right">Late</Th>
                <Th className="text-right">Absent</Th>
                <Th className="text-right">Leave</Th>
                <Th className="text-right">Classes</Th>
                <Th className="text-right">Attendance</Th>
              </tr>
            </thead>
            <TBody>
              {students.map((st) => (
                <Tr key={st.id}>
                  <Td className="min-w-44">
                    {studentLink(st.id, st.name)}
                    {st.studentCode ? <p className="font-mono text-xs text-slate-500">{st.studentCode}</p> : null}
                  </Td>
                  <Td className="text-right">{st.present}</Td>
                  <Td className="text-right">{st.late}</Td>
                  <Td className="text-right">{st.absent}</Td>
                  <Td className="text-right">{st.leave}</Td>
                  <Td className="text-right">{st.total}</Td>
                  <Td className="text-right font-medium">{attendedPercent(st)}%</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No attendance marked in these dates" />
        )}
      </Card>

      {days.length ? (
        <Card className="mt-6">
          <CardHeader title="By day" description="Open a day to correct it." />
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th className="text-right">Present</Th>
                <Th className="text-right">Late</Th>
                <Th className="text-right">Absent</Th>
                <Th className="text-right">Leave</Th>
              </tr>
            </thead>
            <TBody>
              {days.map((d) => (
                <Tr key={d.date}>
                  <Td className="whitespace-nowrap">
                    <Link href={`/admin/attendance?tab=mark&batch=${batch.id}&date=${d.date}`} className="font-medium text-slate-900 hover:text-indigo-600">
                      {weekdayLabel(d.date)}, {formatDate(d.date)}
                    </Link>
                  </Td>
                  <Td className="text-right">{d.present}</Td>
                  <Td className="text-right">{d.late}</Td>
                  <Td className="text-right">{d.absent}</Td>
                  <Td className="text-right">{d.leave}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </Card>
      ) : null}
    </>
  );
}

export function MonthlyRegister({ batches, filters, today }: { batches: Batch[]; filters: Filters; today: string }) {
  const batch = batches.find((b) => b.id === filters.batchId) ?? batches[0];
  if (!batch) {
    return (
      <Card>
        <EmptyState title="No batches yet" />
      </Card>
    );
  }
  const { month } = filters;
  const href = (m: string) => `/admin/attendance?tab=register&batch=${batch.id}&month=${m}`;

  return (
    <>
      <PrintFrame landscape />
      <h2 className="mb-3 hidden text-lg font-semibold text-slate-900 print:block">
        {batch.name} ({batch.courseName}): {monthLabel(month)}
      </h2>
      <Toolbar download={`/admin/attendance/export?${query(filters, { batch: batch.id, month })}`} />
      <Card className="mt-4">
        <MonthPicker month={month} today={today} href={href} hidden={{ tab: "register" }} batchSelect={{ batches, batchId: batch.id }} />
        <AttendanceRegister batchId={batch.id} month={month} dayHref={(d) => `/admin/attendance?tab=mark&batch=${batch.id}&date=${d}`} />
      </Card>
    </>
  );
}

export async function LowAttendanceReport({ batches, filters, branchId }: { batches: Batch[]; filters: Filters; branchId?: string }) {
  const { from, to, below, page, batchId } = filters;
  const { rows, total } = await listLowAttendance({ from, to, below, batchId, branchId, page });
  const params = { batch: batchId, from, to, below };

  return (
    <>
      <PrintFrame />
      <FilterForm filters={filters} batches={batches} allBatches>
        <Field label="Below (%)" htmlFor="rp-below">
          <Input id="rp-below" type="number" name="below" min={1} max={100} defaultValue={below} className="sm:w-24" />
        </Field>
      </FilterForm>
      <RangeHeading title={`Attendance below ${below}%`} from={from} to={to} />
      <Toolbar download={`/admin/attendance/export?${query(filters, params)}`} />
      <Card className="mt-4">
        <CardHeader
          title={`${total} ${total === 1 ? "student" : "students"} below ${below}%`}
          description={`${formatDate(from)} to ${formatDate(to)}. A student in two batches is counted once for each.`}
        />
        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Student</Th>
                <Th>Mobile</Th>
                <Th>Batch</Th>
                <Th className="text-right">Attended</Th>
                <Th className="text-right">Absent</Th>
                <Th className="text-right">Attendance</Th>
              </tr>
            </thead>
            <TBody>
              {rows.map((r) => (
                <Tr key={`${r.studentId}-${r.batchId}`}>
                  <Td className="min-w-44">
                    {studentLink(r.studentId, r.name)}
                    {r.studentCode ? <p className="font-mono text-xs text-slate-500">{r.studentCode}</p> : null}
                  </Td>
                  <Td className="whitespace-nowrap">{r.phone}</Td>
                  <Td>{r.batchName}</Td>
                  <Td className="whitespace-nowrap text-right">{r.present + r.late} of {r.total}</Td>
                  <Td className="text-right">{r.absent}</Td>
                  <Td className="text-right"><Badge tone="red">{r.percent}%</Badge></Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No one is below this figure">Try a wider date range or a higher figure.</EmptyState>
        )}
        <div className="print:hidden">
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(n) => `/admin/attendance?${query(filters, { ...params, page: n })}`} />
        </div>
      </Card>
    </>
  );
}

export async function AbsentReport({ batches, filters, branchId }: { batches: Batch[]; filters: Filters; branchId?: string }) {
  const { from, to, page, batchId } = filters;
  const { rows, total } = await listAbsences({ from, to, batchId, branchId, page });
  const params = { batch: batchId, from, to };

  return (
    <>
      <PrintFrame />
      <FilterForm filters={filters} batches={batches} allBatches />
      <RangeHeading title="Absent students" from={from} to={to} />
      <Toolbar download={`/admin/attendance/export?${query(filters, params)}`} />
      <Card className="mt-4">
        <CardHeader title={`${total} ${total === 1 ? "absence" : "absences"}`} description={`${formatDate(from)} to ${formatDate(to)}`} />
        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Student</Th>
                <Th>Mobile</Th>
                <Th>Batch</Th>
              </tr>
            </thead>
            <TBody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td className="whitespace-nowrap">{weekdayLabel(r.date)}, {formatDate(r.date)}</Td>
                  <Td className="min-w-44">
                    {studentLink(r.studentId, r.name)}
                    {r.studentCode ? <p className="font-mono text-xs text-slate-500">{r.studentCode}</p> : null}
                  </Td>
                  <Td className="whitespace-nowrap">{r.phone}</Td>
                  <Td>{r.batchName}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No absences in these dates" />
        )}
        <div className="print:hidden">
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(n) => `/admin/attendance?${query(filters, { ...params, page: n })}`} />
        </div>
      </Card>
    </>
  );
}
