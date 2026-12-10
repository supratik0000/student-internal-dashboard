import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { listStaffBatches, teacherNoticeContext } from "@/lib/queries";
import { NoticesScreen } from "@/components/academics/notice-list";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Notices" };

export default function TeacherNoticesPage(props: PageProps<"/teacher/notices">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Notices searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Notices({ searchParams }: { searchParams: PageProps<"/teacher/notices">["searchParams"] }) {
  const user = await requireUser(["teacher"]);
  const batches = await listStaffBatches(user, { activeOnly: true });
  return <NoticesScreen audiences={["teachers"]} context={teacherNoticeContext(user, batches)} sp={await searchParams} path="/teacher/notices" />;
}
