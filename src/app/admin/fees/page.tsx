import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { branchScope } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { getCentre, listBatches, listFeeDues, listSessions, type DueFilter } from "@/lib/queries";
import { formatINR } from "@/lib/format";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { TabLinks } from "@/components/ui/tabs";
import { uuidParam } from "@/components/academics/helpers";
import { ApplyLateFeesButton } from "@/components/fees/fee-actions";
import { lateFeeRule } from "@/components/fees/fee-rules";
import { FeeTable } from "@/components/fees/fee-table";

export const metadata: Metadata = { title: "Fees" };

const TABS: Array<{ key: DueFilter; label: string }> = [
  { key: "unpaid", label: "All unpaid" },
  { key: "overdue", label: "Overdue" },
  { key: "upcoming", label: "Upcoming" },
  { key: "paid", label: "Paid" },
  { key: "all", label: "Everything" },
];

export default function FeesPage(props: PageProps<"/admin/fees">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Fees searchParams={props.searchParams} />
    </Suspense>
  );
}

function param(v: string | string[] | undefined) {
  return typeof v === "string" && v ? v : undefined;
}

async function Fees({ searchParams }: { searchParams: PageProps<"/admin/fees">["searchParams"] }) {
  const user = await requireUser(ADMIN_ROLES);
  const sp = await searchParams;
  const status = (TABS.find((t) => t.key === sp.status)?.key ?? "unpaid") as DueFilter;
  const q = param(sp.q);
  const from = param(sp.from);
  const to = param(sp.to);
  const courseId = uuidParam(sp.course);
  const batchId = uuidParam(sp.batch);
  const sessionId = uuidParam(sp.session);
  const page = parsePage(sp.page);
  const branchId = branchScope(user);
  const [{ rows, count, total }, centre, batches, sessions] = await Promise.all([
    listFeeDues({ status, q, from, to, branchId, courseId, batchId, sessionId, page }),
    getCentre(),
    listBatches({ branchId }),
    listSessions(),
  ]);
  const courses = [...new Map(batches.map((b) => [b.courseId, b.courseName])).entries()];

  const tabHref = (key: DueFilter) => {
    const p = new URLSearchParams();
    p.set("status", key);
    if (q) p.set("q", q);
    if (courseId) p.set("course", courseId);
    if (batchId) p.set("batch", batchId);
    if (sessionId) p.set("session", sessionId);
    return `/admin/fees?${p}`;
  };
  const pageHref = (n: number) => {
    const p = new URLSearchParams({ status });
    if (q) p.set("q", q);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (courseId) p.set("course", courseId);
    if (batchId) p.set("batch", batchId);
    if (sessionId) p.set("session", sessionId);
    if (n > 1) p.set("page", String(n));
    return `/admin/fees?${p}`;
  };

  // Marking the last due on the last page paid leaves that page empty.
  if (!rows.length && count) redirect(pageHref(Math.ceil(count / PAGE_SIZE)));

  const confirmText = centre?.lateFeeAmount ? `${lateFeeRule(centre)} Apply it now?` : "Apply late fees now?";

  return (
    <>
      <PageHeader
        title="Fees"
        description="All payments are collected at the centre. Mark each due as paid with the date it was received."
        actions={<ApplyLateFeesButton confirmText={confirmText} />}
      />

      <TabLinks tabs={TABS.map((t) => ({ key: t.key, label: t.label, href: tabHref(t.key) }))} active={status} />

      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          <input type="hidden" name="status" value={status} />
          <Input name="q" defaultValue={q} placeholder="Search student, mobile or ID" className="w-full sm:w-64" aria-label="Search" />
          <Select name="course" defaultValue={courseId ?? ""} className="w-full sm:w-52" aria-label="Course">
            <option value="">All courses</option>
            {courses.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </Select>
          <Select name="session" defaultValue={sessionId ?? ""} className="w-full sm:w-36" aria-label="Session">
            <option value="">All sessions</option>
            {sessions.map((sess) => (
              <option key={sess.id} value={sess.id}>{sess.name}</option>
            ))}
          </Select>
          <Select name="batch" defaultValue={batchId ?? ""} className="w-full sm:w-52" aria-label="Batch">
            <option value="">All batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
          <label className="text-xs text-slate-500">
            {status === "paid" ? "Paid from" : "Due from"}
            <Input type="date" name="from" defaultValue={from} className="mt-1 w-auto" />
          </label>
          <label className="text-xs text-slate-500">
            to
            <Input type="date" name="to" defaultValue={to} className="mt-1 w-auto" />
          </label>
          <Button type="submit" variant="secondary">Apply</Button>
          {q || from || to || courseId || batchId || sessionId ? (
            <Link href={`/admin/fees?status=${status}`} className="text-sm text-slate-500 hover:text-slate-900">Clear</Link>
          ) : null}
          <div className="ml-auto text-right">
            <p className="text-xs text-slate-500">{count} {count === 1 ? "due" : "dues"}</p>
            <p className="text-lg font-semibold text-slate-900">{formatINR(total)}</p>
          </div>
        </form>
        <FeeTable rows={rows} showStudent editable />
        {count ? <Pagination page={page} pageSize={PAGE_SIZE} total={count} href={pageHref} /> : null}
      </Card>
    </>
  );
}
