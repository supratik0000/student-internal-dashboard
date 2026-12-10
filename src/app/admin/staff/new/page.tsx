import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { todayIST } from "@/lib/format";
import { listBranches } from "@/lib/queries";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";
import { StaffForm } from "../forms";

export const metadata: Metadata = { title: "Add staff" };

export default function NewStaffPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewStaff />
    </Suspense>
  );
}

async function NewStaff() {
  await requireUser(["super_admin"]);
  const branches = await listBranches();

  return (
    <>
      <Link href="/admin/staff" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Staff
      </Link>
      <PageHeader title="Add staff" description="Creates a login. They sign in with their mobile number." />
      <StaffForm
        branches={branches.filter((b) => b.isActive).map((b) => ({ id: b.id, name: b.name }))}
        today={todayIST()}
      />
    </>
  );
}
