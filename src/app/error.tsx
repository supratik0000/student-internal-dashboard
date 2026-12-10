"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Something went wrong</h1>
        <p className="mt-2 text-sm text-slate-500">Nothing you saved is lost. Please try again. If this keeps happening, contact the centre.</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
          <Button type="button" onClick={() => retry()}>Try again</Button>
          <Link href="/" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">Go to the home page</Link>
        </div>
      </div>
    </main>
  );
}
