import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { canAccessBranch } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { getStudentProfile } from "@/lib/queries";
import { todayIST } from "@/lib/format";
import { uuid } from "@/lib/validation";
import { AttendanceHistory } from "@/components/academics/attendance-history";
import { monthParam } from "@/components/academics/helpers";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Student attendance" };

export default function StudentAttendancePage(props: PageProps<"/admin/attendance/student/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({
  params,
  searchParams,
}: {
  params: PageProps<"/admin/attendance/student/[id]">["params"];
  searchParams: PageProps<"/admin/attendance/student/[id]">["searchParams"];
}) {
  const user = await requireAdmin();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const student = await getStudentProfile(id);
  if (!student || !canAccessBranch(user, student.branchId)) notFound();
  const { month } = await searchParams;

  return (
    <>
      <Link href={`/admin/students/${student.id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> {student.name}
      </Link>
      <PageHeader title={`${student.name}: attendance`} description="Day by day. To correct a day, open it from the Attendance page." />
      <AttendanceHistory
        studentId={student.id}
        month={monthParam(month, todayIST().slice(0, 7))}
        monthHref={(m) => `/admin/attendance/student/${student.id}?month=${m}`}
      />
    </>
  );
}
