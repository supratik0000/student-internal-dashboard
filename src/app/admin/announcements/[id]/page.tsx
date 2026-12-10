import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { canAccessBranch } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { getNotice } from "@/lib/queries";
import { formatDateTime } from "@/lib/format";
import { uuid } from "@/lib/validation";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";
import { DeleteNoticeForm, NoticeForm } from "../forms";
import { noticeTargets } from "../targets";

export const metadata: Metadata = { title: "Notice" };

export default function NoticePage(props: PageProps<"/admin/announcements/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Notice params={props.params} />
    </Suspense>
  );
}

async function Notice({ params }: { params: PageProps<"/admin/announcements/[id]">["params"] }) {
  const user = await requireAdmin();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const notice = await getNotice(id);
  if (!notice || !canAccessBranch(user, notice.branchId)) notFound();
  const targets = await noticeTargets(user);

  const target = notice.batchId ? `batch:${notice.batchId}` : notice.branchId ? `branch:${notice.branchId}` : "all";

  return (
    <>
      <Link href="/admin/announcements" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Announcements
      </Link>
      <PageHeader title={notice.title} description={`Published ${formatDateTime(notice.publishedAt)}`} />
      <Card>
        <CardHeader title="Notice" />
        <NoticeForm
          {...targets}
          notice={{ id: notice.id, title: notice.title, body: notice.body, audience: notice.audience, target }}
        />
      </Card>
      <Card className="mt-6 p-5">
        <DeleteNoticeForm noticeId={notice.id} title={notice.title} />
      </Card>
    </>
  );
}
