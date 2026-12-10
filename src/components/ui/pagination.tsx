import Link from "next/link";

// Previous / next links for long lists. `href` builds the link for a page number.
export function Pagination({
  page,
  pageSize,
  total,
  href,
}: {
  page: number;
  pageSize: number;
  total: number;
  href: (page: number) => string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const first = total ? (page - 1) * pageSize + 1 : 0;
  const last = Math.min(page * pageSize, total);
  const link = "rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 ring-1 ring-inset ring-slate-300 hover:bg-slate-50";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
      <p>
        Showing {first}–{last} of {total}
      </p>
      {pages > 1 ? (
        <div className="flex items-center gap-2">
          {page > 1 ? <Link href={href(page - 1)} className={link}>Previous</Link> : null}
          <span>Page {page} of {pages}</span>
          {page < pages ? <Link href={href(page + 1)} className={link}>Next</Link> : null}
        </div>
      ) : null}
    </div>
  );
}
