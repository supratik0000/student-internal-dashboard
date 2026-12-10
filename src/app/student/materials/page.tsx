import { Suspense } from "react";
import type { Metadata } from "next";
import { listMaterialsForStudent } from "@/lib/queries";
import { formatDateTime } from "@/lib/format";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { requireOnboardedStudent } from "@/lib/domain/student";
import { MaterialLinks, MaterialTarget } from "@/components/academics/materials-screen";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";

export const metadata: Metadata = { title: "Study material" };

export default function StudentMaterialsPage(props: PageProps<"/student/materials">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Materials searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Materials({ searchParams }: { searchParams: PageProps<"/student/materials">["searchParams"] }) {
  const { student } = await requireOnboardedStudent();
  const sp = await searchParams;
  const page = parsePage(sp.page);
  const { rows, total } = await listMaterialsForStudent(student.id, page);

  return (
    <>
      <PageHeader title="Study material" description="Notes and links for your batches and courses. Files open only while you are signed in to this app." />
      <Card>
        {rows.length ? (
          <ul className="divide-y divide-slate-100">
            {rows.map((m) => (
              <li key={m.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium text-slate-900">{m.title}</p>
                  <MaterialTarget batchName={m.batchName} courseName={m.courseName} />
                </div>
                {m.description ? <p className="mt-0.5 text-sm whitespace-pre-line text-slate-600">{m.description}</p> : null}
                <MaterialLinks fileUrl={m.fileUrl} linkUrl={m.linkUrl} />
                <p className="mt-1 text-xs text-slate-400">{formatDateTime(m.createdAt)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No study material yet">Material for your batches and courses shows here once your teacher adds it.</EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(n) => `/student/materials?page=${n}`} />
      </Card>
    </>
  );
}
