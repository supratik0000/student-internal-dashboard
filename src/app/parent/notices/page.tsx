import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { listChildrenForParentUser } from "@/lib/queries";
import { NoticesScreen } from "@/components/academics/notice-list";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Notices" };

export default function ParentNoticesPage(props: PageProps<"/parent/notices">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Notices searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Notices({ searchParams }: { searchParams: PageProps<"/parent/notices">["searchParams"] }) {
  const user = await requireUser(["parent"]);
  const children = await listChildrenForParentUser(user.id);
  const context = { studentIds: children.map((c) => c.studentId) };
  return <NoticesScreen audiences={["parents"]} context={context} sp={await searchParams} path="/parent/notices" />;
}
