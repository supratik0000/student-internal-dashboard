import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { branchScope } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { defaultDueDate, getBook, listBookBorrowers } from "@/lib/data/library";
import { formatDate, todayIST } from "@/lib/format";
import { uuid } from "@/lib/validation";
import { BookForm, DeleteBookForm, IssueForm } from "../forms";
import { ReturnButton } from "../return-button";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Book" };

export default function BookPage(props: PageProps<"/admin/library/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Book params={props.params} />
    </Suspense>
  );
}

async function Book({ params }: { params: PageProps<"/admin/library/[id]">["params"] }) {
  const user = await requireAdmin();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();

  const [book, borrowers] = await Promise.all([getBook(id), listBookBorrowers(id, branchScope(user))]);
  if (!book) notFound();

  const today = todayIST();
  const elsewhere = book.onLoan - borrowers.length;

  return (
    <>
      <Link href="/admin/library" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Library
      </Link>
      <PageHeader
        title={book.title}
        description={[book.author, `${book.available} of ${book.copiesTotal} copies available`].filter(Boolean).join(" · ")}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Issue this book" />
          {book.available ? (
            <IssueForm bookId={book.id} defaultDue={defaultDueDate()} today={today} />
          ) : (
            <EmptyState title="No copies are left to issue">A copy can be issued again once one is returned.</EmptyState>
          )}
        </Card>

        <Card>
          <CardHeader title="Out on loan" description={`${book.onLoan} of ${book.copiesTotal} copies`} />
          {borrowers.length ? (
            <ul className="divide-y divide-slate-100">
              {borrowers.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <Link href={`/admin/students/${b.studentId}`} className="font-medium text-slate-900 hover:text-indigo-600">{b.studentName}</Link>
                    <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      Issued {formatDate(b.issuedOn)} · Due {formatDate(b.dueOn)}
                      {b.dueOn && b.dueOn < today ? <Badge tone="red">Overdue</Badge> : null}
                    </p>
                  </div>
                  <ReturnButton issueId={b.id} title={book.title} studentName={b.studentName} />
                </li>
              ))}
            </ul>
          ) : elsewhere ? null : (
            <EmptyState title="No copies are out on loan" />
          )}
          {elsewhere > 0 ? (
            <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              {elsewhere} {elsewhere === 1 ? "copy is" : "copies are"} with students at other branches.
            </p>
          ) : null}
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader title="Book details" />
        <BookForm
          book={{
            id: book.id,
            category: book.category,
            title: book.title,
            author: book.author ?? "",
            publisher: book.publisher ?? "",
            isbn: book.isbn ?? "",
            shelf: book.shelf ?? "",
            copiesTotal: String(book.copiesTotal),
            fileUrl: book.fileUrl,
            onLoan: book.onLoan,
          }}
        />
      </Card>

      <Card className="mt-6 p-5">
        {book.onLoan ? (
          <p className="text-sm text-slate-500">This book can&apos;t be deleted while copies are out on loan.</p>
        ) : (
          <DeleteBookForm bookId={book.id} title={book.title} />
        )}
      </Card>
    </>
  );
}
