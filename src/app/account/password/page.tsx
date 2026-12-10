import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { homeFor, requireSession } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Change password" };

export default function ChangePasswordPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ChangePassword />
    </Suspense>
  );
}

async function ChangePassword() {
  const user = await requireSession();

  return (
    <>
      {user.mustChangePassword ? null : (
        <Link href={homeFor(user.role)} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
          <ChevronLeft className="size-4" /> Back
        </Link>
      )}
      <PageHeader title="Change password" description="You log in with your mobile number and this password." />
      {user.mustChangePassword ? (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          The centre set this password for you. Choose your own to continue. Your current password is the one the centre gave you.
        </p>
      ) : null}
      <Card className="p-5">
        <PasswordForm />
      </Card>
    </>
  );
}
