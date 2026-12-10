import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { listBooks, listStudentLoans } from "@/lib/data/library";
import { formatDate, todayIST } from "@/lib/format";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { requireOnboardedStudent } from "@/lib/domain/student";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { TabLinks } from "@/components/ui/tabs";

export const metadata: Metadata = { title: "Library" };

export default function StudentLibraryPage(props: PageProps<"/student/library">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Library searchParams={props.searchParams} />
    </Suspense>
  );
}

function EbookLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700">
      <BookOpen className="size-3.5" /> Open e-book
    </a>
  );
}

function Availability({ available, total, hasEbook }: { available: number; total: number; hasEbook: boolean }) {
  if (available) return <Badge tone="emerald">{available} of {total} available</Badge>;
  if (total) return <Badge tone="amber">All copies are out</Badge>;
  return <Badge>{hasEbook ? "E-book only" : "Not available"}</Badge>;
}

async function Library({ searchParams }: { searchParams: PageProps<"/student/library">["searchParams"] }) {
  const { student } = await requireOnboardedStudent();
  const sp = await searchParams;
  const q = typeof sp.q === "string" && sp.q ? sp.q : undefined;
  const category = sp.category === "govt" || sp.category === "technical" ? sp.category : undefined;
  const page = parsePage(sp.page);

  const [loans, { rows, total }] = await Promise.all([listStudentLoans(student.id), listBooks({ q, category, page })]);
  const today = todayIST();

  const href = (cat: string | undefined, n = 1, term = q) => {
    const p = new URLSearchParams();
    if (cat) p.set("category", cat);
    if (term) p.set("q", term);
    if (n > 1) p.set("page", String(n));
    return `/student/library?${p}`;
  };

  return (
    <>
      <PageHeader title="Library" description="Govt and technical books at the centre. Ask at the counter to borrow one." />

      {loans.length ? (
        <Card className="mb-6">
          <CardHeader title="Books with you" />
          <ul className="divide-y divide-slate-100">
            {loans.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">{l.title}</p>
                  <p className="text-xs text-slate-500">Issued {formatDate(l.issuedOn)} · Due {formatDate(l.dueOn)}</p>
                  {l.fileUrl ? <EbookLink href={l.fileUrl} /> : null}
                </div>
                {l.dueOn && l.dueOn < today ? <Badge tone="red">Overdue</Badge> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <TabLinks
        active={category ?? "all"}
        tabs={[
          { key: "all", label: "All books", href: href(undefined) },
          { key: "govt", label: "Govt", href: href("govt") },
          { key: "technical", label: "Technical", href: href("technical") },
        ]}
      />

      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4" role="search">
          {category ? <input type="hidden" name="category" value={category} /> : null}
          <Input name="q" defaultValue={q} placeholder="Search title, author or publisher" className="w-full sm:w-80" aria-label="Search" />
          <Button type="submit" variant="secondary">Search</Button>
          {q ? <Link href={href(category, 1, "")} className="text-sm text-slate-500 hover:text-slate-900">Clear</Link> : null}
        </form>

        {rows.length ? (
          <ul className="divide-y divide-slate-100">
            {rows.map((b) => (
              <li key={b.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{b.title}</p>
                    <p className="text-sm text-slate-500">{[b.author, b.publisher].filter(Boolean).join(" · ") || "Author not listed"}</p>
                  </div>
                  <Availability available={b.available} total={b.copiesTotal} hasEbook={Boolean(b.fileUrl)} />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <Badge tone={b.category === "govt" ? "indigo" : "slate"}>{b.category === "govt" ? "Govt" : "Technical"}</Badge>
                  {b.shelf ? <span>Shelf {b.shelf}</span> : null}
                  {b.fileUrl ? <EbookLink href={b.fileUrl} /> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No books found">{q || category ? "Try a different search or category." : "The centre has not added any books yet."}</EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(n) => href(category, n)} />
      </Card>
    </>
  );
}
