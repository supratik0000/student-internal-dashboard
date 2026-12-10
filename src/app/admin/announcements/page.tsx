import { Suspense } from "react";
import type { Metadata } from "next";
import { branchScope, canAccessBranch } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { listAdminNotices } from "@/lib/queries";
import { formatDateTime } from "@/lib/format";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { TabLinks } from "@/components/ui/tabs";
import { NoticeForm } from "./forms";
import { noticeTargets } from "./targets";

export const metadata: Metadata = { title: "Announcements" };

const AUDIENCES = { all: "Everyone", students: "Students", parents: "Parents", teachers: "Teachers" } as const;
type Audience = keyof typeof AUDIENCES;

export default function AnnouncementsPage(props: PageProps<"/admin/announcements">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Announcements searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Announcements({ searchParams }: { searchParams: PageProps<"/admin/announcements">["searchParams"] }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const audience = typeof sp.audience === "string" && sp.audience in AUDIENCES ? (sp.audience as Audience) : undefined;
  const page = parsePage(sp.page);

  const [{ rows, total }, targets] = await Promise.all([
    listAdminNotices({ branchId: branchScope(user), audience, page }),
    noticeTargets(user),
  ]);

  const href = (n: number, key = audience) => {
    const p = new URLSearchParams();
    if (key) p.set("audience", key);
    if (n > 1) p.set("page", String(n));
    return `/admin/announcements?${p}`;
  };

  return (
    <>
      <PageHeader title="Announcements" description="Notices for students, parents and teachers, shown on their dashboards and Notices pages." />
      <Card className="mb-6">
        <details>
          <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-indigo-600 hover:text-indigo-700">Post a notice</summary>
          <NoticeForm {...targets} />
        </details>
      </Card>

      <TabLinks
        active={audience ?? "any"}
        tabs={[
          { key: "any", label: "All notices", href: href(1, undefined) },
          ...(Object.keys(AUDIENCES) as Audience[]).map((key) => ({ key, label: `For ${AUDIENCES[key].toLowerCase()}`, href: href(1, key) })),
        ]}
      />

      <Card>
        {rows.length ? (
          <ul className="divide-y divide-slate-100">
            {rows.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-slate-900">{a.title}</p>
                    <Badge tone="indigo">{AUDIENCES[a.audience]}</Badge>
                    <Badge>{a.batchName ? `Batch: ${a.batchName}` : a.branchName ? `Branch: ${a.branchName}` : "Whole centre"}</Badge>
                  </div>
                  <p className="mt-1 text-sm whitespace-pre-line text-slate-600">{a.body}</p>
                  <p className="mt-1 text-xs text-slate-400">{formatDateTime(a.publishedAt)}</p>
                </div>
                {canAccessBranch(user, a.branchId) ? (
                  <LinkButton href={`/admin/announcements/${a.id}`} variant="secondary" size="sm">Edit</LinkButton>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No notices here">Post the first one above.</EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(n) => href(n)} />
      </Card>
    </>
  );
}
