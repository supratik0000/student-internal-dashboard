import { Suspense } from "react";
import type { Metadata } from "next";
import { StudentNotices } from "@/components/academics/student-notices";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Notices" };

export default function StudentNoticesPage(props: PageProps<"/student/notices">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StudentNotices searchParams={props.searchParams} />
    </Suspense>
  );
}
