import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { listChildrenForParentUser } from "@/lib/queries";
import { todayIST } from "@/lib/format";
import { AttendanceHistory } from "@/components/academics/attendance-history";
import { ChildTabs, NoChildren, pickChild } from "@/components/academics/child-picker";
import { monthParam } from "@/components/academics/helpers";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Attendance" };

export default function ParentAttendancePage(props: PageProps<"/parent/attendance">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Attendance searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Attendance({ searchParams }: { searchParams: PageProps<"/parent/attendance">["searchParams"] }) {
  const user = await requireUser(["parent"]);
  const children = await listChildrenForParentUser(user.id);
  const sp = await searchParams;
  const child = pickChild(children, sp);
  const month = monthParam(sp.month, todayIST().slice(0, 7));

  return (
    <>
      <PageHeader title="Attendance" description={child ? `${child.name}, day by day.` : undefined} />
      {child ? (
        <>
          <ChildTabs items={children} active={child.studentId} href={(id) => `/parent/attendance?child=${id}&month=${month}`} />
          <AttendanceHistory studentId={child.studentId} month={month} monthHref={(m) => `/parent/attendance?child=${child.studentId}&month=${m}`} />
        </>
      ) : (
        <NoChildren />
      )}
    </>
  );
}
