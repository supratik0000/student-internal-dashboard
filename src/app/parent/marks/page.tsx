import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { listChildrenForParentUser } from "@/lib/queries";
import { ChildTabs, NoChildren, pickChild } from "@/components/academics/child-picker";
import { MarksList } from "@/components/academics/marks-list";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Marks" };

export default function ParentMarksPage(props: PageProps<"/parent/marks">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Marks searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Marks({ searchParams }: { searchParams: PageProps<"/parent/marks">["searchParams"] }) {
  const user = await requireUser(["parent"]);
  const children = await listChildrenForParentUser(user.id);
  const sp = await searchParams;
  const child = pickChild(children, sp);

  return (
    <>
      <PageHeader title="Marks" description={child ? `All test marks for ${child.name}, newest first.` : undefined} />
      {child ? (
        <>
          <ChildTabs items={children} active={child.studentId} href={(id) => `/parent/marks?child=${id}`} />
          <MarksList studentId={child.studentId} sp={sp} pageHref={(n) => `/parent/marks?child=${child.studentId}&page=${n}`} />
        </>
      ) : (
        <NoChildren />
      )}
    </>
  );
}
