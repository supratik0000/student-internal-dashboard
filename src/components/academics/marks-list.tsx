import { listStudentMarks } from "@/lib/queries";
import { formatDate } from "@/lib/format";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { Card, StatCard } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { formatMarks, type SearchParams } from "./helpers";

// One student's marks, newest first. Students and parents share this. Callers must have
// checked this person may see this student.
export async function MarksList({ studentId, sp, pageHref }: { studentId: string; sp: SearchParams; pageHref: (page: number) => string }) {
  const page = parsePage(sp.page);
  const { rows, total, scored, percent } = await listStudentMarks(studentId, page);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <StatCard label="Tests with marks" value={scored} tone="slate" />
        <StatCard label="Average score" value={percent === null ? "—" : `${percent}%`} tone="indigo" hint="Across all tests" />
      </div>
      <Card className="mt-6">
        {rows.length ? (
          <ul className="divide-y divide-slate-100">
            {rows.map((m) => (
              <li key={m.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{m.title}</p>
                  <p className="text-xs text-slate-500">
                    {[m.batchName, m.subjectName, formatDate(m.testDate)].filter(Boolean).join(" · ")}
                  </p>
                  {m.remarks ? <p className="mt-1 text-sm text-slate-600">{m.remarks}</p> : null}
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-slate-900">
                    {formatMarks(m.marks)} <span className="font-normal text-slate-400">/ {m.maxMarks}</span>
                  </p>
                  <p className="text-xs text-slate-500">Class average {formatMarks(m.classAverage)}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No marks yet">Marks show here once a teacher enters them.</EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={pageHref} />
      </Card>
    </>
  );
}
