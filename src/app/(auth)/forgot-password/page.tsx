import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { codeChannels } from "@/lib/domain/password-reset";
import { Skeleton } from "@/components/ui/misc";
import { CentrePhones } from "../centre-phones";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Forgot your password?</h1>
      <p className="mt-1 text-sm text-slate-500">
        Enter the mobile number you log in with. We&apos;ll send you a code to choose a new password, and let the centre know.
      </p>
      <Suspense fallback={<Skeleton className="mt-6 h-48" />}>
        <Form />
      </Suspense>
      <Suspense fallback={<Skeleton className="mt-4 h-14" />}>
        <CentrePhones lead="In a hurry?" />
      </Suspense>
      <p className="mt-6 text-center text-sm text-slate-500">
        Remembered it?{" "}
        <Link href="/login" className="font-semibold text-indigo-600 hover:text-indigo-700">
          Back to log in
        </Link>
      </p>
    </>
  );
}

// Read when the page is opened, not when the app is built, so newly added email or SMS
// settings show up after a restart.
async function Form() {
  await connection();
  return <ForgotPasswordForm channels={codeChannels()} />;
}
