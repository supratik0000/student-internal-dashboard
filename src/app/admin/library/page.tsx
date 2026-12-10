import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { branchScope } from "@/lib/access";
import { requireAdmin, type CurrentUser } from "@/lib/auth";
import { getLibraryTotals, listBooks, listIssues } from "@/lib/data/library";
import { formatDate, todayIST } from "@/lib/format";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { BookForm } from "./forms";
import { ReturnButton } from "./return-button";
import { Card, StatCard } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";
import { TabLinks } from "@/components/ui/tabs";

export const metadata: Metadata = { title: "Library" };

type SearchParams = Awaited<PageProps<"/admin/library">["searchParams"]>;

export default function LibraryPage(props: PageProps<"/admin/library">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Library searchParams={props.searchParams} />
    </Suspense>
  );
}

function param(v: string | string[] | undefined) {
  return typeof v === "string" && v ? v : undefined;
}

async function Library({ searchParams }: { searchParams: PageProps<"/admin/library">["searchParams"] }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const tab = sp.tab === "issued" || sp.tab === "overdue" ? sp.tab : "books";
  const totals = await getLibraryTotals(branchScope(user));

  return (
    <>
      <PageHeader title="Library" description="Books, who has them and when they are due back." />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 lg:grid-cols-4">
        <StatCard label="Book titles" value={totals.titles} tone="slate" />
        <StatCard label="Copies available" value={totals.available} tone="emerald" hint={`of ${totals.copies} copies`} />
        <StatCard label="Out on loan" value={totals.onLoan} tone="indigo" />
        <StatCard label="Overdue" value={totals.overdue} tone={totals.overdue ? "red" : "slate"} />
      </div>
      <TabLinks
        active={tab}
        tabs={[
          { key: "books", label: "Books", href: "/admin/library" },
          { key: "issued", label: `Issued (${totals.onLoan})`, href: "/admin/library?tab=issued" },
          { key: "overdue", label: `Overdue (${totals.overdue})`, href: "/admin/library?tab=overdue" },
        ]}
      />
      {tab === "books" ? <BooksTab sp={sp} /> : <IssuesTab user={user} sp={sp} overdueOnly={tab === "overdue"} />}
    </>
  );
}

async function BooksTab({ sp }: { sp: SearchParams }) {
  const q = param(sp.q);
  const category = sp.category === "govt" || sp.category === "technical" ? sp.category : undefined;
  const page = parsePage(sp.page);
  const { rows, total } = await listBooks({ q, category, page });

  const href = (cat: string | undefined, n = 1, term = q) => {
    const p = new URLSearchParams();
    if (cat) p.set("category", cat);
    if (term) p.set("q", term);
    if (n > 1) p.set("page", String(n));
    return `/admin/library?${p}`;
  };

  return (
    <>
      <Card className="mb-6">
        <details>
          <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-indigo-600 hover:text-indigo-700">Add a book</summary>
          <BookForm />
        </details>
      </Card>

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
          <Input name="q" defaultValue={q} placeholder="Search title, author, publisher, ISBN or shelf" className="w-full sm:w-96" aria-label="Search" />
          <Button type="submit" variant="secondary">Search</Button>
          {q ? <Link href={href(category, 1, "")} className="text-sm text-slate-500 hover:text-slate-900">Clear</Link> : null}
        </form>

        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Book</Th>
                <Th>Category</Th>
                <Th>Shelf</Th>
                <Th>Available</Th>
                <Th>E-book</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <TBody>
              {rows.map((b) => (
                <Tr key={b.id}>
                  <Td className="min-w-56">
                    <Link href={`/admin/library/${b.id}`} className="font-medium text-slate-900 hover:text-indigo-600">{b.title}</Link>
                    {b.author ? <p className="text-xs text-slate-500">{b.author}</p> : null}
                  </Td>
                  <Td><Badge tone={b.category === "govt" ? "indigo" : "slate"}>{b.category === "govt" ? "Govt" : "Technical"}</Badge></Td>
                  <Td>{b.shelf ?? "—"}</Td>
                  <Td className={b.available ? "whitespace-nowrap" : "whitespace-nowrap font-medium text-amber-700"}>
                    {b.available} of {b.copiesTotal}
                  </Td>
                  <Td>
                    {b.fileUrl ? (
                      <a href={b.fileUrl} target="_blank" rel="noreferrer" className="font-medium text-indigo-600 hover:text-indigo-700">Open</a>
                    ) : (
                      "—"
                    )}
                  </Td>
                  <Td className="text-right">
                    <LinkButton href={`/admin/library/${b.id}`} variant="secondary" size="sm">Issue or edit</LinkButton>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No books found">{q || category ? "Try a different search or filter." : "Add the first one above."}</EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(n) => href(category, n)} />
      </Card>
    </>
  );
}

async function IssuesTab({ user, sp, overdueOnly }: { user: CurrentUser; sp: SearchParams; overdueOnly: boolean }) {
  const q = param(sp.q);
  const page = parsePage(sp.page);
  const { rows, total } = await listIssues({ q, branchId: branchScope(user), overdueOnly, page });
  const today = todayIST();
  const tab = overdueOnly ? "overdue" : "issued";

  const href = (n: number) => {
    const p = new URLSearchParams({ tab });
    if (q) p.set("q", q);
    if (n > 1) p.set("page", String(n));
    return `/admin/library?${p}`;
  };

  return (
    <Card>
      <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4" role="search">
        <input type="hidden" name="tab" value={tab} />
        <Input name="q" defaultValue={q} placeholder="Search book, student, mobile or ID" className="w-full sm:w-80" aria-label="Search" />
        <Button type="submit" variant="secondary">Search</Button>
        {q ? <Link href={`/admin/library?tab=${tab}`} className="text-sm text-slate-500 hover:text-slate-900">Clear</Link> : null}
      </form>

      {rows.length ? (
        <Table>
          <thead>
            <tr>
              <Th>Book</Th>
              <Th>Student</Th>
              <Th>Issued on</Th>
              <Th>Due on</Th>
              <Th className="text-right">Action</Th>
            </tr>
          </thead>
          <TBody>
            {rows.map((i) => (
              <Tr key={i.id}>
                <Td className="min-w-56">
                  <Link href={`/admin/library/${i.bookId}`} className="font-medium text-slate-900 hover:text-indigo-600">{i.title}</Link>
                </Td>
                <Td>
                  <Link href={`/admin/students/${i.studentId}`} className="text-slate-900 hover:text-indigo-600">{i.studentName}</Link>
                  {i.studentCode ? <p className="text-xs text-slate-500">{i.studentCode}</p> : null}
                </Td>
                <Td className="whitespace-nowrap">{formatDate(i.issuedOn)}</Td>
                <Td className="whitespace-nowrap">
                  {formatDate(i.dueOn)}
                  {i.dueOn && i.dueOn < today ? <span className="ml-2"><Badge tone="red">Overdue</Badge></span> : null}
                </Td>
                <Td><ReturnButton issueId={i.id} title={i.title} studentName={i.studentName} /></Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      ) : (
        <EmptyState title={overdueOnly ? "No overdue books" : "No books out on loan"}>{q ? "Try a different search." : null}</EmptyState>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={href} />
    </Card>
  );
}
