import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth";
import { formatDateTime, titleCase, todayIST } from "@/lib/format";
import { listBatches, listBranches } from "@/lib/queries";
import { AccountActiveForm } from "@/components/account/account-active-form";
import { ResetPasswordForm } from "@/components/account/reset-password-form";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { DescriptionList, EmptyState, PageSkeleton } from "@/components/ui/misc";
import { getStaff } from "@/lib/data/staff";
import { StaffForm } from "../forms";

export const metadata: Metadata = { title: "Staff member" };

export default function StaffMemberPage(props: PageProps<"/admin/staff/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StaffMember params={props.params} />
    </Suspense>
  );
}

async function StaffMember({ params }: { params: PageProps<"/admin/staff/[id]">["params"] }) {
  const admin = await requireSuperAdmin();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [staff, branches] = await Promise.all([getStaff(id), listBranches()]);
  if (!staff) notFound();
  const batches = staff.teacherId ? await listBatches({ teacherId: staff.teacherId, activeOnly: true }) : [];
  const isSelf = staff.id === admin.id;

  return (
    <>
      <Link href="/admin/staff" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Staff
      </Link>

      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{staff.name}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
          <Badge tone="indigo">{titleCase(staff.role)}</Badge>
          {staff.isActive ? <Badge tone="emerald">Active</Badge> : <Badge tone="red">Disabled</Badge>}
          {staff.mustChangePassword ? <Badge tone="amber">Must change password</Badge> : null}
          <span>· {staff.phone}</span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <StaffForm
            staff={staff}
            branches={branches
              .filter((b) => b.isActive || b.id === staff.branchId)
              .map((b) => ({ id: b.id, name: b.name }))}
            today={todayIST()}
          />
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Login" />
            <div className="p-5">
              <DescriptionList
                items={[
                  ["Last login", formatDateTime(staff.lastLoginAt)],
                  ["Added", formatDateTime(staff.createdAt)],
                ]}
              />
            </div>
          </Card>

          <Card>
            <CardHeader title="Password" />
            <div className="p-5">
              {isSelf ? (
                <LinkButton href="/account/password" variant="secondary" size="sm">Change your password</LinkButton>
              ) : (
                <ResetPasswordForm userId={staff.id} />
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Access" description={staff.isActive ? "A disabled login cannot sign in. Their records stay." : "This login is disabled."} />
            <div className="p-5">
              {isSelf ? (
                <p className="text-sm text-slate-500">You cannot disable your own login.</p>
              ) : (
                <AccountActiveForm userId={staff.id} isActive={staff.isActive} />
              )}
            </div>
          </Card>

          {staff.role === "teacher" ? (
            <Card>
              <CardHeader title="Batches" description="Stay with this teacher until changed under Courses & Batches." />
              {batches.length ? (
                <ul className="divide-y divide-slate-100">
                  {batches.map((b) => (
                    <li key={b.id} className="px-5 py-3">
                      <p className="text-sm font-medium text-slate-900">{b.name}</p>
                      <p className="text-xs text-slate-500">{b.courseName}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No active batches" />
              )}
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
