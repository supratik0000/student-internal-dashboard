import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { z } from "zod";
import { canAccessBranch } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { getStudentDetail, listBranches } from "@/lib/queries";
import { todayIST } from "@/lib/format";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";
import { EditStudentForm } from "./edit-student-form";

export const metadata: Metadata = { title: "Edit student" };

export default function EditStudentPage(props: PageProps<"/admin/students/[id]/edit">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditStudent params={props.params} />
    </Suspense>
  );
}

async function EditStudent({ params }: { params: PageProps<"/admin/students/[id]/edit">["params"] }) {
  const user = await requireUser(ADMIN_ROLES);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [detail, branches] = await Promise.all([getStudentDetail(id), listBranches()]);
  if (!detail || !canAccessBranch(user, detail.student.branchId)) notFound();
  const { student, enrollments } = detail;

  return (
    <div className="mx-auto max-w-4xl">
      <Link href={`/admin/students/${student.id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> {student.name}
      </Link>
      <PageHeader title="Edit student" description="Correct any detail. Changing the mobile number also changes the login." />
      <EditStudentForm
        today={todayIST()}
        student={student}
        canChangeBranch={user.role !== "branch_admin"}
        branches={branches.filter((b) => b.isActive || b.id === student.branchId).map((b) => ({ id: b.id, name: b.name }))}
        activeBatches={enrollments.filter((e) => e.status === "active").map((e) => ({ name: e.batchName, mode: e.mode }))}
      />
    </div>
  );
}
