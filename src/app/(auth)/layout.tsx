import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, CheckCircle2, Laptop, Target } from "lucide-react";
import { CentreBrand, CentreBrandFallback } from "@/components/shell/centre-brand";

const POINTS = [
  { icon: Target, text: "Placement preparation with real company papers" },
  { icon: Laptop, text: "Offline at a branch or live online" },
  { icon: CalendarDays, text: "Weekend and weekday batches" },
  { icon: CheckCircle2, text: "Fees, attendance and marks in one place" },
];

// Login and sign-up: a brand panel beside the form on large screens, the form alone on phones.
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-navy-950 via-navy-800 to-indigo-700 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-indigo-500/30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-16 size-96 rounded-full bg-accent-400/20 blur-3xl" />
        <Link href="/" className="relative max-w-full">
          <Suspense fallback={<CentreBrandFallback />}>
            <CentreBrand onDark />
          </Suspense>
        </Link>
        <div className="relative">
          <h2 className="text-4xl font-extrabold leading-tight tracking-tight">
            Learn today.
            <span className="block text-accent-300">Lead tomorrow.</span>
          </h2>
          <ul className="mt-8 space-y-4">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-indigo-100">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/15">
                  <Icon className="size-4 text-accent-300" aria-hidden />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm font-semibold uppercase tracking-[0.2em] text-indigo-200">Learn · Prepare · Get placed</p>
      </aside>

      <div className="flex flex-col items-center justify-center bg-gradient-to-b from-indigo-50 via-slate-50 to-slate-50 px-4 py-10">
        <Link href="/" className="mb-6 max-w-full lg:hidden">
          <Suspense fallback={<CentreBrandFallback />}>
            <CentreBrand />
          </Suspense>
        </Link>
        <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl shadow-slate-200/60 ring-1 ring-slate-200/80 sm:p-8">
          {children}
        </div>
      </div>
    </div>
  );
}
