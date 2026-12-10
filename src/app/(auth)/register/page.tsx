import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { listBranches } from "@/lib/queries";
import { Skeleton } from "@/components/ui/misc";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <>
      <h1 className="text-xl font-semibold text-slate-900">Create your student account</h1>
      <p className="mt-1 text-sm text-slate-500">
        Next, you&apos;ll choose offline or online classes and book a free demo class.
      </p>
      <Suspense fallback={<Skeleton className="mt-6 h-96" />}>
        <RegisterContent />
      </Suspense>
      <p className="mt-6 text-center text-sm text-slate-500">
        Already registered?{" "}
        <Link href="/login" className="font-medium text-indigo-600 hover:text-indigo-700">
          Log in
        </Link>
      </p>
    </>
  );
}

async function RegisterContent() {
  await connection();
  const branches = (await listBranches()).filter((b) => b.isActive).map((b) => ({ id: b.id, name: b.name }));
  // With a single branch there is nothing to choose.
  return <RegisterForm branches={branches.length > 1 ? branches : []} />;
}
