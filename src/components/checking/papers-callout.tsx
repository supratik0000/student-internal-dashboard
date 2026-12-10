import Link from "next/link";
import { FileCheck2 } from "lucide-react";
import { waitingPaperCount } from "@/lib/data/paper-checking";

// A reminder on the dashboard when written test papers are waiting for this person.
export async function PapersCallout({ userId, href }: { userId: string; href: string }) {
  const waiting = await waitingPaperCount(userId);
  if (!waiting) return null;
  return (
    <Link href={href} className="mt-6 flex items-center gap-4 rounded-2xl bg-sky-50 p-4 ring-1 ring-sky-200 transition hover:bg-sky-100">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky-600 text-white">
        <FileCheck2 className="size-5" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold text-slate-900">
          {waiting} written test {waiting === 1 ? "paper" : "papers"} to check
        </span>
        <span className="block text-sm text-slate-600">Shared out to you. Only you can see and mark them.</span>
      </span>
    </Link>
  );
}
