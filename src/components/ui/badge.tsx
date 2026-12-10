import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type Tone = "slate" | "indigo" | "emerald" | "amber" | "red" | "sky" | "violet";

const tones: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  indigo: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  sky: "bg-sky-50 text-sky-700 ring-sky-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
};

export function Badge({ tone = "slate", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

const statusTones: Record<string, Tone> = {
  paid: "emerald",
  unpaid: "amber",
  overdue: "red",
  active: "emerald",
  lead: "slate",
  demo_booked: "sky",
  demo_attended: "indigo",
  admission_pending: "amber",
  completed: "violet",
  dropped: "red",
  booked: "sky",
  attended: "emerald",
  no_show: "red",
  cancelled: "slate",
  offline: "slate",
  online: "indigo",
  present: "emerald",
  absent: "red",
  late: "amber",
  leave: "slate",
  live: "emerald",
  upcoming: "sky",
  admit_card: "amber",
  exam_scheduled: "violet",
  result: "indigo",
  closed: "slate",
};

export function StatusBadge({ status }: { status: string }) {
  const label = status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return <Badge tone={statusTones[status] ?? "slate"}>{label}</Badge>;
}
