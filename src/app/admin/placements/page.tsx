import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { schema as s } from "@/db";
import { branchScope } from "@/lib/access";
import { requireAdmin, type CurrentUser } from "@/lib/auth";
import { listNoticesForAdmin, listPlacements } from "@/lib/data/jobs";
import { formatDate } from "@/lib/format";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { deleteNotice, deletePlacement } from "./actions";
import { NoticeForm, NoticeStageForm, PlacementForm } from "./forms";
import { JOB_STAGES, JOB_TYPES } from "./stages";
import { Card } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";
import { TabLinks } from "@/components/ui/tabs";

export const metadata: Metadata = { title: "Placements & jobs" };

type SearchParams = Awaited<PageProps<"/admin/placements">["searchParams"]>;

export default function PlacementsPage(props: PageProps<"/admin/placements">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Placements searchParams={props.searchParams} />
    </Suspense>
  );
}

function param(v: string | string[] | undefined) {
  return typeof v === "string" && v ? v : undefined;
}

async function Placements({ searchParams }: { searchParams: PageProps<"/admin/placements">["searchParams"] }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const tab = sp.tab === "notices" ? "notices" : "placed";

  return (
    <>
      <PageHeader title="Placements & jobs" description="Students placed by the centre, and the job notices students see." />
      <TabLinks
        active={tab}
        tabs={[
          { key: "placed", label: "Placed students", href: "/admin/placements" },
          { key: "notices", label: "Job notices", href: "/admin/placements?tab=notices" },
        ]}
      />
      {tab === "placed" ? <PlacedTab user={user} sp={sp} /> : <NoticesTab sp={sp} />}
    </>
  );
}

async function PlacedTab({ user, sp }: { user: CurrentUser; sp: SearchParams }) {
  const q = param(sp.q);
  const page = parsePage(sp.page);
  const { rows, total } = await listPlacements({ q, branchId: branchScope(user), page });

  const href = (n: number) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (n > 1) p.set("page", String(n));
    return `/admin/placements?${p}`;
  };

  return (
    <>
      <Card className="mb-6">
        <details>
          <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-indigo-600 hover:text-indigo-700">Add a placed student</summary>
          <PlacementForm />
        </details>
      </Card>

      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4" role="search">
          <Input name="q" defaultValue={q} placeholder="Search student, mobile, ID or company" className="w-full sm:w-80" aria-label="Search" />
          <Button type="submit" variant="secondary">Search</Button>
          {q ? <Link href="/admin/placements" className="text-sm text-slate-500 hover:text-slate-900">Clear</Link> : null}
        </form>

        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Student</Th>
                <Th>Company</Th>
                <Th>Role</Th>
                <Th>Package</Th>
                <Th>Date placed</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <TBody>
              {rows.map((p) => (
                <Tr key={p.id}>
                  <Td>
                    <Link href={`/admin/students/${p.studentId}`} className="font-medium text-slate-900 hover:text-indigo-600">{p.name}</Link>
                    <p className="text-xs text-slate-500">{p.studentCode ?? p.phone}</p>
                  </Td>
                  <Td>{p.companyName}</Td>
                  <Td>{p.jobRole ?? "—"}</Td>
                  <Td className="whitespace-nowrap">{p.packageLpa ? `${Number(p.packageLpa)} LPA` : "—"}</Td>
                  <Td className="whitespace-nowrap">{formatDate(p.placedOn)}</Td>
                  <Td>
                    <div className="flex justify-end gap-2">
                      <LinkButton href={`/admin/placements/placed/${p.id}`} variant="secondary" size="sm">Edit</LinkButton>
                      <ConfirmForm action={deletePlacement} confirmText={`Remove ${p.name}'s placement at ${p.companyName}?`}>
                        <input type="hidden" name="id" value={p.id} />
                        <Button type="submit" variant="danger" size="sm">Remove</Button>
                      </ConfirmForm>
                    </div>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No placed students found">{q ? "Try a different search." : "Add the first one above."}</EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={href} />
      </Card>
    </>
  );
}

function typeLabel(type: string) {
  return JOB_TYPES.find((t) => t.value === type)?.label ?? type;
}

function NoticeDates({ dates }: { dates: Array<[string, string | null]> }) {
  const filled = dates.filter(([, date]) => date);
  if (!filled.length) return <>—</>;
  return (
    <ul className="space-y-0.5 whitespace-nowrap text-xs">
      {filled.map(([label, date]) => (
        <li key={label}>
          <span className="text-slate-500">{label}:</span> {formatDate(date)}
        </li>
      ))}
    </ul>
  );
}

async function NoticesTab({ sp }: { sp: SearchParams }) {
  const q = param(sp.q);
  const type = s.jobType.enumValues.find((v) => v === sp.type);
  const stage = s.jobStatus.enumValues.find((v) => v === sp.stage);
  const page = parsePage(sp.page);
  const { rows, total } = await listNoticesForAdmin({ q, type, stage, page });

  const href = (n: number) => {
    const p = new URLSearchParams({ tab: "notices" });
    if (q) p.set("q", q);
    if (type) p.set("type", type);
    if (stage) p.set("stage", stage);
    if (n > 1) p.set("page", String(n));
    return `/admin/placements?${p}`;
  };

  return (
    <>
      <Card className="mb-6">
        <details>
          <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-indigo-600 hover:text-indigo-700">Add a job notice</summary>
          <NoticeForm />
        </details>
      </Card>

      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4" role="search">
          <input type="hidden" name="tab" value="notices" />
          <Input name="q" defaultValue={q} placeholder="Search title, organisation or location" className="w-full sm:w-72" aria-label="Search" />
          <Select name="type" defaultValue={type ?? ""} className="sm:w-auto" aria-label="Type">
            <option value="">Company & government</option>
            {JOB_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </Select>
          <Select name="stage" defaultValue={stage ?? ""} className="sm:w-auto" aria-label="Stage">
            <option value="">All stages</option>
            {JOB_STAGES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </Select>
          <Button type="submit" variant="secondary">Filter</Button>
          {q || type || stage ? (
            <Link href="/admin/placements?tab=notices" className="text-sm text-slate-500 hover:text-slate-900">Clear</Link>
          ) : null}
        </form>

        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Notice</Th>
                <Th>Type</Th>
                <Th>Students see</Th>
                <Th>Move to stage</Th>
                <Th>Dates</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <TBody>
              {rows.map((n) => (
                <Tr key={n.id}>
                  <Td className="min-w-52">
                    <p className="font-medium text-slate-900">{n.title}</p>
                    <p className="text-xs text-slate-500">{n.organisation}{n.location ? ` · ${n.location}` : ""}</p>
                    {n.interested ? (
                      <Link href={`/admin/placements/notices/${n.id}`} className="mt-1 inline-block text-xs font-semibold text-emerald-700 hover:text-emerald-800">
                        {n.interested} {n.interested === 1 ? "student wants" : "students want"} to apply
                      </Link>
                    ) : null}
                  </Td>
                  <Td><Badge tone={n.type === "govt" ? "indigo" : "slate"}>{typeLabel(n.type)}</Badge></Td>
                  <Td>
                    <StatusBadge status={n.shownStatus} />
                    {n.shownStatus !== n.status ? <p className="mt-1 whitespace-nowrap text-xs text-slate-500">Last date passed</p> : null}
                  </Td>
                  <Td><NoticeStageForm id={n.id} status={n.status} /></Td>
                  <Td>
                    <NoticeDates
                      dates={[
                        ["Last date", n.lastDate],
                        ["Admit card", n.admitCardDate],
                        ["Exam", n.examDate],
                        ["Result", n.resultDate],
                      ]}
                    />
                  </Td>
                  <Td>
                    <div className="flex justify-end gap-2">
                      <LinkButton href={`/admin/placements/notices/${n.id}`} variant="secondary" size="sm">Edit</LinkButton>
                      <ConfirmForm action={deleteNotice} confirmText={`Remove the notice "${n.title}"? Students will no longer see it.`}>
                        <input type="hidden" name="id" value={n.id} />
                        <Button type="submit" variant="danger" size="sm">Remove</Button>
                      </ConfirmForm>
                    </div>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No job notices found">{q || type || stage ? "Try a different search or filter." : "Add the first one above."}</EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={href} />
      </Card>
    </>
  );
}
