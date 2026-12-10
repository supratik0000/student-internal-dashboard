import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { branchScope } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { countBatches, listBatches, listCourses, listSessions } from "@/lib/queries";
import { formatDate, formatTime } from "@/lib/format";
import { PAGE_SIZE, pageOffset, parsePage } from "@/lib/pagination";
import { batchFormOptions } from "../batch-options";
import { BatchForm } from "../forms";
import { CatalogTabs } from "../tabs";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";

export const metadata: Metadata = { title: "Batches" };

export default function BatchesPage(props: PageProps<"/admin/courses/batches">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Batches searchParams={props.searchParams} />
    </Suspense>
  );
}

function uuidParam(v: string | string[] | undefined) {
  return z.uuid().safeParse(v).data;
}

async function Batches({ searchParams }: { searchParams: PageProps<"/admin/courses/batches">["searchParams"] }) {
  const user = await requireUser(ADMIN_ROLES);
  const sp = await searchParams;
  const page = parsePage(sp.page);
  const show = sp.show === "closed" || sp.show === "all" ? sp.show : "open";
  const courseId = uuidParam(sp.course);
  const sessionId = uuidParam(sp.session);
  const filters = {
    courseId,
    sessionId,
    branchId: branchScope(user),
    activeOnly: show === "open",
    closedOnly: show === "closed",
  };

  const [batches, total, courses, sessions, options] = await Promise.all([
    listBatches({ ...filters, limit: PAGE_SIZE, offset: pageOffset(page) }),
    countBatches(filters),
    listCourses(),
    listSessions(),
    batchFormOptions(user),
  ]);

  const link = (n: number) => {
    const query = new URLSearchParams();
    if (show !== "open") query.set("show", show);
    if (courseId) query.set("course", courseId);
    if (sessionId) query.set("session", sessionId);
    if (n > 1) query.set("page", String(n));
    const text = query.toString();
    return text ? `/admin/courses/batches?${text}` : "/admin/courses/batches";
  };

  return (
    <>
      <PageHeader title="Courses & batches" description="Timings, dates, teacher and seats for each batch." />
      <CatalogTabs active="batches" />

      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4" role="search">
          <Select name="show" defaultValue={show} className="w-auto" aria-label="Status">
            <option value="open">Open batches</option>
            <option value="closed">Closed batches</option>
            <option value="all">Open and closed</option>
          </Select>
          <Select name="course" defaultValue={courseId ?? ""} className="w-auto max-w-full" aria-label="Course">
            <option value="">All courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
          <Select name="session" defaultValue={sessionId ?? ""} className="w-auto" aria-label="Session">
            <option value="">All sessions</option>
            {sessions.map((sess) => (
              <option key={sess.id} value={sess.id}>{sess.name}</option>
            ))}
          </Select>
          <Button type="submit" variant="secondary">Filter</Button>
          {show !== "open" || courseId || sessionId ? (
            <Link href="/admin/courses/batches" className="text-sm text-slate-500 hover:text-slate-900">Clear</Link>
          ) : null}
        </form>

        {batches.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Batch</Th>
                <Th>Course</Th>
                <Th>Mode</Th>
                <Th>Schedule</Th>
                <Th>Dates</Th>
                <Th>Session</Th>
                <Th>Teacher</Th>
                <Th className="text-right">Students</Th>
              </tr>
            </thead>
            <TBody>
              {batches.map((b) => (
                <Tr key={b.id}>
                  <Td>
                    <Link href={`/admin/courses/batches/${b.id}`} className="font-medium text-slate-900 hover:text-indigo-600">{b.name}</Link>
                    {b.branchName ? <p className="text-xs text-slate-500">{b.branchName}</p> : null}
                    {b.isActive ? null : <p className="mt-1"><Badge tone="amber">Closed</Badge></p>}
                  </Td>
                  <Td>{b.courseName}</Td>
                  <Td>
                    <StatusBadge status={b.mode} />
                    {b.mode === "online" && !b.meetLink ? <p className="mt-1 text-xs text-amber-700">No Meet link</p> : null}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {b.days.join(", ") || "—"}
                    {b.startTime ? <p className="text-xs text-slate-500">{formatTime(b.startTime)} – {formatTime(b.endTime)}</p> : null}
                  </Td>
                  <Td className="whitespace-nowrap text-xs">
                    <p>Starts {formatDate(b.startDate)}</p>
                    <p className="text-slate-500">Ends {formatDate(b.endDate)}</p>
                  </Td>
                  <Td className="whitespace-nowrap">{b.sessionName ?? "—"}</Td>
                  <Td>{b.teacherName ?? "—"}</Td>
                  <Td className="text-right">
                    <Link href={`/admin/students?batch=${b.id}`} className="hover:text-indigo-600">
                      {b.enrolled}
                      {b.capacity ? <span className="text-slate-400"> / {b.capacity}</span> : null}
                    </Link>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No batches found">Try a different filter, or add a batch below.</EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={link} />

        {options.courses.length ? (
          <details className="border-t border-slate-100">
            <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-indigo-600 hover:text-indigo-700">Add a batch</summary>
            <BatchForm options={options} courseId={courseId} />
          </details>
        ) : null}
      </Card>
    </>
  );
}
