import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { PageSkeleton } from "@/components/ui/misc";
import { PrintButton } from "@/components/ui/print-button";

// Frame for printed pages: controls on screen, only the document on paper.
export function PrintShell({
  backHref,
  backLabel,
  hint,
  margin = "10mm",
  children,
}: {
  backHref: string;
  backLabel: string;
  hint?: string;
  margin?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-100 px-4 py-6 print:min-h-0 print:bg-white print:p-0">
      <style>{`@page { size: A4; margin: ${margin}; }`}</style>
      <div className="mx-auto mb-6 max-w-[210mm] print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={backHref} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
            <ChevronLeft className="size-4" aria-hidden /> {backLabel}
          </Link>
          <PrintButton />
        </div>
        {hint ? <p className="mt-3 text-sm text-slate-500">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

export function PrintSkeleton() {
  return (
    <div className="mx-auto max-w-[210mm] p-6">
      <PageSkeleton />
    </div>
  );
}
