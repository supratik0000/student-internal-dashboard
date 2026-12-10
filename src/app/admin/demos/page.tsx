import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { branchScope } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { countDemos, listDemos } from "@/lib/queries";
import { formatDateTime } from "@/lib/format";
import { PAGE_SIZE, pageOffset, parsePage } from "@/lib/pagination";
import { updateDemo } from "./actions";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { TabLinks } from "@/components/ui/tabs";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";

export const metadata: Metadata = { title: "Demo classes" };

const TABS = [
  { key: "booked", label: "Booked" },
  { key: "attended", label: "Attended" },
  { key: "no_show", label: "No-show" },
  { key: "cancelled", label: "Cancelled" },
  { key: "all", label: "All" },
];

export default function DemosPage(props: PageProps<"/admin/demos">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Demos searchParams={props.searchParams} />
    </Suspense>
  );
}

function DemoAction({ demoId, status, label, variant }: { demoId: string; status: string; label: string; variant: "success" | "danger" | "ghost" }) {
  return (
    <form action={updateDemo}>
      <input type="hidden" name="demoId" value={demoId} />
      <input type="hidden" name="status" value={status} />
      <Button type="submit" size="sm" variant={variant}>{label}</Button>
    </form>
  );
}

async function Demos({ searchParams }: { searchParams: PageProps<"/admin/demos">["searchParams"] }) {
  const user = await requireUser(ADMIN_ROLES);
  const sp = await searchParams;
  const status = TABS.find((t) => t.key === sp.status)?.key ?? "booked";
  const page = parsePage(sp.page);
  const filters = { status: status === "all" ? undefined : status, branchId: branchScope(user) };
  const [demos, total] = await Promise.all([
    listDemos({ ...filters, limit: PAGE_SIZE, offset: pageOffset(page) }),
    countDemos(filters),
  ]);

  return (
    <>
      <PageHeader title="Demo classes" description="Free demo classes booked by new students during sign-up." />

      <TabLinks active={status} tabs={TABS.map((t) => ({ ...t, href: `/admin/demos?status=${t.key}` }))} />

      <Card>
        {demos.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Student</Th>
                <Th>Course</Th>
                <Th>When</Th>
                <Th>Mode</Th>
                <Th>Teacher</Th>
                <Th>Status</Th>
                <Th className="text-right">Action</Th>
              </tr>
            </thead>
            <TBody>
              {demos.map((d) => (
                <Tr key={d.id}>
                  <Td>
                    <Link href={`/admin/students/${d.studentId}`} className="font-medium text-slate-900 hover:text-indigo-600">{d.studentName}</Link>
                    <p className="text-xs text-slate-500">{d.studentPhone}</p>
                  </Td>
                  <Td>
                    {d.courseName}
                    {d.batchName ? <p className="text-xs text-slate-500">{d.batchName}</p> : null}
                  </Td>
                  <Td className="whitespace-nowrap">{formatDateTime(d.scheduledAt)}</Td>
                  <Td>
                    <StatusBadge status={d.mode} />
                    {d.mode === "offline" && d.branchName ? <p className="mt-1 text-xs text-slate-500">{d.branchName}</p> : null}
                    {d.mode === "online" && d.meetLink ? (
                      <a href={d.meetLink} target="_blank" rel="noreferrer" className="mt-1 block text-xs text-indigo-600 hover:underline">Meet link</a>
                    ) : null}
                    {d.mode === "online" && !d.meetLink && d.status === "booked" ? (
                      <p className="mt-1 text-xs text-amber-700">No Meet link yet</p>
                    ) : null}
                  </Td>
                  <Td>{d.teacherName ?? "—"}</Td>
                  <Td>
                    <StatusBadge status={d.status} />
                    {d.feedback ? <p className="mt-1 text-xs text-slate-500">Has feedback</p> : null}
                  </Td>
                  <Td>
                    <div className="flex justify-end gap-1">
                      {d.status === "booked" ? (
                        <>
                          <DemoAction demoId={d.id} status="attended" label="Attended" variant="success" />
                          <DemoAction demoId={d.id} status="no_show" label="No-show" variant="ghost" />
                          <DemoAction demoId={d.id} status="cancelled" label="Cancel" variant="danger" />
                        </>
                      ) : (
                        <DemoAction demoId={d.id} status="booked" label="Reopen" variant="ghost" />
                      )}
                      <LinkButton href={`/admin/demos/${d.id}`} variant="secondary" size="sm">Edit</LinkButton>
                    </div>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No demo classes here" />
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(n) => `/admin/demos?status=${status}${n > 1 ? `&page=${n}` : ""}`} />
      </Card>
    </>
  );
}
