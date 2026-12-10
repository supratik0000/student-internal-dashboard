import { formatDateTime } from "@/lib/format";
import { listNotices, type NoticeContext } from "@/lib/queries";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import type { SearchParams } from "./helpers";

export function NoticeList({ notices }: { notices: Array<{ id: string; title: string; body: string; publishedAt: Date }> }) {
  return (
    <ul className="divide-y divide-slate-100">
      {notices.map((a) => (
        <li key={a.id} className="px-5 py-3">
          <p className="text-sm font-medium text-slate-900">{a.title}</p>
          <p className="mt-0.5 text-sm whitespace-pre-line text-slate-600">{a.body}</p>
          <p className="mt-1 text-xs text-slate-400">{formatDateTime(a.publishedAt)}</p>
        </li>
      ))}
    </ul>
  );
}

// The full notices page for a role. The caller has already worked out who this person is.
export async function NoticesScreen({
  audiences,
  context,
  sp,
  path,
}: {
  audiences: Array<"students" | "parents" | "teachers">;
  context: NoticeContext;
  sp: SearchParams;
  path: string;
}) {
  const page = parsePage(sp.page);
  const { rows, total } = await listNotices(audiences, context, page);
  return (
    <>
      <PageHeader title="Notices" description="Everything the centre has posted for you, newest first." />
      <Card>
        {rows.length ? <NoticeList notices={rows} /> : <EmptyState title="No notices yet" />}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(n) => `${path}?page=${n}`} />
      </Card>
    </>
  );
}
