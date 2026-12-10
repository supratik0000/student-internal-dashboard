import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Skeleton } from "@/components/ui/misc";
import { CentrePhones } from "../centre-phones";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Welcome back</h1>
      <p className="mt-1 text-sm text-slate-500">
        Log in with your mobile number. For students, parents, teachers and staff.
      </p>
      <LoginForm />
      <Suspense fallback={<Skeleton className="mt-4 h-14" />}>
        <CentrePhones lead="Need help logging in?" />
      </Suspense>
      <p className="mt-6 text-center text-sm text-slate-500">
        New student?{" "}
        <Link href="/register" className="font-semibold text-indigo-600 hover:text-indigo-700">
          Create an account
        </Link>
      </p>
    </>
  );
}
