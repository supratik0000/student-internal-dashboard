import type { ReactNode } from "react";

// The coloured welcome strip at the top of each dashboard. Put LinkButtons with the
// light, glass or accent variant in children.
export function WelcomeBanner({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: ReactNode;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-navy-800 via-indigo-700 to-indigo-500 p-6 text-white shadow-lg shadow-indigo-900/15 sm:p-8">
      <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-white/10" />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 right-32 size-64 rounded-full bg-accent-400/30 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -left-10 bottom-0 size-40 rounded-full bg-sky-300/10 blur-2xl" />
      <div className="relative flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0 max-w-2xl">
          {eyebrow ? <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-200">{eyebrow}</p> : null}
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
          {description ? <div className="mt-2 text-sm text-indigo-100 sm:text-base">{description}</div> : null}
        </div>
        {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
      </div>
    </section>
  );
}
