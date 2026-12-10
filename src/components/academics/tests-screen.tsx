import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import type { CurrentUser } from "@/lib/auth";
import { canManageBatch, getTest, getTestStats, listStaffBatches, listSubjectsForCourses, listTestMarks, listTests, staffScope } from "@/lib/queries";
import { formatDate } from "@/lib/format";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { uuid } from "@/lib/validation";
import { Button, LinkButton } from "@/components/ui/button";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";
import { batchLabel, formatMarks, textParam, uuidParam, type SearchParams } from "./helpers";
import { DeleteTestForm, MarksForm, TestForm } from "./test-forms";

type Base = "/teacher" | "/admin";

async function formOptions(user: CurrentUser) {
  const batches = await listStaffBatches(user);
  const subjects = await listSubjectsForCourses([...new Set(batches.map((b) => b.courseId))]);
  return { batches, subjects };
}

// The tests list with its Add form. Teachers see their own batches, admins their branch.
export async function TestsScreen({ user, base, sp }: { user: CurrentUser; base: Base; sp: SearchParams }) {
  const [scope, { batches, subjects }] = await Promise.all([staffScope(user), formOptions(user)]);
  const q = textParam(sp.q);
  const batchId = batches.find((b) => b.id === uuidParam(sp.batch))?.id;
  const page = parsePage(sp.page);
  const { rows, total } = await listTests(scope, { batchId, q, page });

  const href = (n: number) => {
    const p = new URLSearchParams();
    if (batchId) p.set("batch", batchId);
    if (q) p.set("q", q);
    if (n > 1) p.set("page", String(n));
    return `${base}/tests?${p}`;
  };

  return (
    <>
      <PageHeader title="Tests & marks" description="Add a test, then open it to enter marks for the whole batch on one screen." />
      {batches.length ? (
        <Card className="mb-6">
          <details>
            <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-indigo-600 hover:text-indigo-700">Add a test</summary>
            <TestForm batches={batches.filter((b) => b.isActive).map((b) => ({ id: b.id, label: batchLabel(b), courseId: b.courseId }))} subjects={subjects} />
          </details>
        </Card>
      ) : null}

      <Card>
        <form key={`${batchId}-${q}`} className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4" role="search">
          <Input name="q" defaultValue={q} placeholder="Search test name" className="w-full sm:w-64" aria-label="Search" />
          <Select name="batch" defaultValue={batchId ?? ""} className="w-full sm:w-auto" aria-label="Batch">
            <option value="">All batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{batchLabel(b)}</option>
            ))}
          </Select>
          <Button type="submit" variant="secondary">Show</Button>
          {q || batchId ? <Link href={`${base}/tests`} className="text-sm text-slate-500 hover:text-slate-900">Clear</Link> : null}
        </form>

        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Test</Th>
                <Th>Batch</Th>
                <Th>Date</Th>
                <Th className="text-right">Max</Th>
                <Th className="text-right">Average</Th>
                <Th>Marks entered</Th>
                <Th className="text-right">Action</Th>
              </tr>
            </thead>
            <TBody>
              {rows.map((t) => (
                <Tr key={t.id}>
                  <Td className="min-w-48">
                    <Link href={`${base}/tests/${t.id}`} className="font-medium text-slate-900 hover:text-indigo-600">{t.title}</Link>
                    {t.subjectName ? <p className="text-xs text-slate-500">{t.subjectName}</p> : null}
                  </Td>
                  <Td>
                    {t.batchName}
                    <p className="text-xs text-slate-500">{t.courseName}</p>
                  </Td>
                  <Td className="whitespace-nowrap">{formatDate(t.testDate)}</Td>
                  <Td className="text-right">{t.maxMarks}</Td>
                  <Td className="text-right">{formatMarks(t.average)}</Td>
                  <Td className="whitespace-nowrap">{t.entered} of {t.students}</Td>
                  <Td className="text-right">
                    <LinkButton href={`${base}/tests/${t.id}`} variant="secondary" size="sm">Open</LinkButton>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No tests found">
            {q || batchId ? "Try a different search or batch." : batches.length ? "Add the first one above." : "No batches are assigned to you yet."}
          </EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={href} />
      </Card>
    </>
  );
}

// One test: its marks, the class figures and the edit and delete controls.
export async function TestScreen({ user, base, testId }: { user: CurrentUser; base: Base; testId: string }) {
  if (!uuid.safeParse(testId).success) notFound();
  const test = await getTest(testId);
  if (!test || !(await canManageBatch(user, test.batchId))) notFound();

  const [students, stats, { batches, subjects }] = await Promise.all([
    listTestMarks(test.id, test.batchId),
    getTestStats(test.id),
    formOptions(user),
  ]);
  const hasMarks = students.some((st) => st.marks !== null || st.remarks !== null);

  return (
    <>
      <Link href={`${base}/tests`} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Tests &amp; marks
      </Link>
      <PageHeader
        title={test.title}
        description={[test.batchName, test.courseName, test.subjectName, formatDate(test.testDate), `Out of ${test.maxMarks}`].filter(Boolean).join(" · ")}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 lg:grid-cols-4">
        <StatCard label="Class average" value={formatMarks(stats.average)} tone="indigo" hint={`Out of ${test.maxMarks}`} />
        <StatCard label="Highest" value={formatMarks(stats.highest)} tone="emerald" />
        <StatCard label="Lowest" value={formatMarks(stats.lowest)} tone="amber" />
        <StatCard label="Marks entered" value={`${stats.entered} of ${students.length}`} tone="slate" />
      </div>

      <Card className="mt-6">
        <CardHeader title="Marks" description="Save as many times as you need. Saving again corrects what is there." />
        {students.length ? (
          <MarksForm key={test.maxMarks} testId={test.id} maxMarks={test.maxMarks} students={students} />
        ) : (
          <EmptyState title="No students in this batch" />
        )}
      </Card>

      <Card className="mt-6">
        <CardHeader title="Test details" />
        <TestForm
          test={{
            id: test.id,
            batchId: test.batchId,
            subjectId: test.subjectId ?? "",
            title: test.title,
            testDate: test.testDate,
            maxMarks: String(test.maxMarks),
          }}
          batches={batches.map((b) => ({ id: b.id, label: batchLabel(b), courseId: b.courseId }))}
          subjects={subjects}
          batchLocked={hasMarks}
        />
      </Card>

      <Card className="mt-6 p-5">
        <DeleteTestForm testId={test.id} title={test.title} />
      </Card>
    </>
  );
}
