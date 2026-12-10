import { Suspense } from "react";
import type { Metadata } from "next";
import { requireOnboardedStudent } from "@/lib/domain/student";
import { MarksList } from "@/components/academics/marks-list";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "My marks" };

export default function StudentMarksPage(props: PageProps<"/student/marks">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Marks searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Marks({ searchParams }: { searchParams: PageProps<"/student/marks">["searchParams"] }) {
  const { student } = await requireOnboardedStudent();
  const sp = await searchParams;

  return (
    <>
      <PageHeader title="My marks" description="All your test marks, newest first." />
      <MarksList studentId={student.id} sp={sp} pageHref={(n) => `/student/marks?page=${n}`} />
    </>
  );
}
