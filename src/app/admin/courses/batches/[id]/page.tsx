import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { z } from "zod";
import { canAccessBranch } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { countBatchRecords, getBatch } from "@/lib/queries";
import { ActionButton } from "@/components/ui/action-button";
import { deleteBatch, setBatchActive } from "../../actions";
import { batchFormOptions } from "../../batch-options";
import { BatchForm } from "../../forms";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Batch" };

export default function BatchDetailPage(props: PageProps<"/admin/courses/batches/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BatchDetail params={props.params} />
    </Suspense>
  );
}

async function BatchDetail({ params }: { params: PageProps<"/admin/courses/batches/[id]">["params"] }) {
  const user = await requireUser(ADMIN_ROLES);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const batch = await getBatch(id);
  if (!batch || !canAccessBranch(user, batch.branchId)) notFound();
  const [records, options] = await Promise.all([countBatchRecords(batch.id), batchFormOptions(user, batch)]);

  return (
    <>
      <Link href="/admin/courses/batches" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Batches
      </Link>
      <PageHeader
        title={batch.name}
        description={batch.isActive ? batch.courseName : `${batch.courseName}. Closed: not offered for enrollment or attendance.`}
        actions={
          <>
            {batch.isActive ? null : <Badge tone="amber">Closed</Badge>}
            <LinkButton href={`/admin/students?batch=${batch.id}`} variant="secondary" size="sm">
              {batch.enrolled} {batch.enrolled === 1 ? "student" : "students"}
            </LinkButton>
            <ActionButton
              action={setBatchActive}
              fields={{ id: batch.id, active: String(!batch.isActive) }}
              confirmText={batch.isActive ? "Close this batch? It leaves the enrollment lists and the teacher's attendance screen. Its students and records stay, and you can reopen it." : undefined}
            >
              {batch.isActive ? "Close batch" : "Reopen batch"}
            </ActionButton>
            <ActionButton
              action={deleteBatch}
              fields={{ id: batch.id }}
              confirmText={records ? undefined : `Delete ${batch.name}? This can't be undone.`}
              variant="danger"
            >
              Delete
            </ActionButton>
          </>
        }
      />
      <Card>
        <CardHeader title="Batch details" />
        <BatchForm batch={batch} options={options} />
      </Card>
    </>
  );
}
