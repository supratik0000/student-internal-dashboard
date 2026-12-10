import type { ComponentProps, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.08)] ring-1 ring-slate-200/80",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
      <div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-slate-500">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

const STAT_TONES = {
  slate: { bar: "from-slate-300 to-slate-400", icon: "bg-slate-100 text-slate-600" },
  indigo: { bar: "from-indigo-400 to-indigo-600", icon: "bg-indigo-50 text-indigo-600" },
  emerald: { bar: "from-emerald-400 to-emerald-600", icon: "bg-emerald-50 text-emerald-600" },
  amber: { bar: "from-accent-300 to-accent-500", icon: "bg-accent-50 text-accent-600" },
  red: { bar: "from-rose-400 to-red-600", icon: "bg-red-50 text-red-600" },
  sky: { bar: "from-sky-400 to-sky-600", icon: "bg-sky-50 text-sky-600" },
};

export function StatCard({
  label,
  value,
  hint,
  tone = "slate",
  icon: Icon,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: keyof typeof STAT_TONES;
  icon?: LucideIcon;
}) {
  const style = STAT_TONES[tone];
  return (
    <Card className="relative min-w-0 overflow-hidden p-4 sm:p-5">
      <span className={cn("absolute inset-x-0 top-0 h-1 bg-gradient-to-r", style.bar)} aria-hidden />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 sm:text-sm">{label}</p>
          <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{value}</p>
        </div>
        {Icon ? (
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl sm:size-11", style.icon)}>
            <Icon className="size-5" aria-hidden />
          </span>
        ) : null}
      </div>
      {hint ? <p className="mt-2 text-xs text-slate-500">{hint}</p> : null}
    </Card>
  );
}
