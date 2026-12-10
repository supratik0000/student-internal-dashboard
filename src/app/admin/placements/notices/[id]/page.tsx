import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { branchScope } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { getJobNotice, listInterestedStudents } from "@/lib/data/jobs";
import { formatDateTime } from "@/lib/format";
import { uuid } from "@/lib/validation";
import { NoticeForm } from "../../forms";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";

export const metadata: Metadata = { title: "Edit job notice" };

export default function EditNoticePage(props: PageProps<"/admin/placements/notices/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditNotice params={props.params} />
    </Suspense>
  );
}

async function EditNotice({ params }: { params: PageProps<"/admin/placements/notices/[id]">["params"] }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();

  const [notice, interested] = await Promise.all([getJobNotice(id), listInterestedStudents(id, branchScope(admin))]);
  if (!notice) notFound();

  return (
    <>
      <Link href="/admin/placements?tab=notices" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Job notices
      </Link>
      <PageHeader title="Edit job notice" description={notice.title} />
      {notice.shownStatus !== notice.status ? (
        <p className="mb-4 max-w-3xl rounded-xl bg-amber-50 px-5 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          The last date has passed, so students see this notice as closed. Change the last date or move it to a later stage to show it again.
        </p>
      ) : null}
      <Card className="max-w-3xl">
        <NoticeForm
          notice={{
            id: notice.id,
            type: notice.type,
            title: notice.title,
            organisation: notice.organisation,
            description: notice.description ?? "",
            location: notice.location ?? "",
            applyLink: notice.applyLink ?? "",
            status: notice.status,
            lastDate: notice.lastDate ?? "",
            admitCardDate: notice.admitCardDate ?? "",
            admitCardLink: notice.admitCardLink ?? "",
            examDate: notice.examDate ?? "",
            resultDate: notice.resultDate ?? "",
          }}
        />
      </Card>

      {notice.type === "private" ? (
        <Card className="mt-6 max-w-3xl">
          <CardHeader title={`Students who want to apply (${interested.length})`} description="Admitted students who pressed I want to apply on this notice." />
          {interested.length ? (
            <Table>
              <thead>
                <tr>
                  <Th>Student</Th>
                  <Th>Batch</Th>
                  <Th>Resume</Th>
                  <Th>Asked</Th>
                </tr>
              </thead>
              <TBody>
                {interested.map((st) => (
                  <Tr key={st.studentId}>
                    <Td>
                      <Link href={`/admin/students/${st.studentId}`} className="font-medium text-slate-900 hover:text-indigo-600">{st.name}</Link>
                      <p className="text-xs text-slate-500">{[st.studentCode, st.phone, st.college].filter(Boolean).join(" · ")}</p>
                    </Td>
                    <Td className="text-xs">{st.batches ?? "—"}</Td>
                    <Td>
                      {st.resumeUrl ? (
                        <a href={st.resumeUrl} target="_blank" rel="noreferrer" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">Open</a>
                      ) : (
                        <span className="text-xs text-slate-500">None</span>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap text-xs">{formatDateTime(st.createdAt)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          ) : (
            <EmptyState title="No students yet" />
          )}
        </Card>
      ) : null}
    </>
  );
}
