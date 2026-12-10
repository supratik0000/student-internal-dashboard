import { Suspense } from "react";
import type { Metadata } from "next";
import { todayIST } from "@/lib/format";
import { requireOnboardedStudent } from "@/lib/domain/student";
import { AttendanceHistory } from "@/components/academics/attendance-history";
import { monthParam } from "@/components/academics/helpers";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "My attendance" };

export default function StudentAttendancePage(props: PageProps<"/student/attendance">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Attendance searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Attendance({ searchParams }: { searchParams: PageProps<"/student/attendance">["searchParams"] }) {
  const { student } = await requireOnboardedStudent();
  const { month } = await searchParams;

  return (
    <>
      <PageHeader title="My attendance" description="Every class your teacher has marked, day by day. Speak to your teacher if a day looks wrong." />
      <AttendanceHistory studentId={student.id} month={monthParam(month, todayIST().slice(0, 7))} monthHref={(m) => `/student/attendance?month=${m}`} />
    </>
  );
}
