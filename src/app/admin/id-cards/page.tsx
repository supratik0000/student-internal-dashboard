import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { branchScope } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { formatDate, todayIST } from "@/lib/format";
import { appOrigin, isLocalOrigin, listCardBatches, listCardStudents } from "@/lib/domain/id-card";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";

export const metadata: Metadata = { title: "ID cards" };

export default function IdCardsPage(props: PageProps<"/admin/id-cards">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <IdCards searchParams={props.searchParams} />
    </Suspense>
  );
}

function param(v: string | string[] | undefined) {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

async function IdCards({ searchParams }: { searchParams: PageProps<"/admin/id-cards">["searchParams"] }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const q = param(sp.q);
  const batch = z.uuid().safeParse(param(sp.batch));
  const batchId = batch.success ? batch.data : undefined;
  const page = parsePage(sp.page);
  const branchId = branchScope(user);

  const [{ rows, total }, batches, origin] = await Promise.all([
    listCardStudents({ q, batchId, branchId }, page),
    listCardBatches(branchId),
    appOrigin(),
  ]);
  const selected = batches.find((b) => b.id === batchId);
  const today = todayIST();

  function href(p: number) {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (batchId) params.set("batch", batchId);
    if (p > 1) params.set("page", String(p));
    const query = params.toString();
    return query ? `/admin/id-cards?${query}` : "/admin/id-cards";
  }

  return (
    <>
      <PageHeader
        title="ID cards"
        description="Students with an active admission. Choose a batch to print all its cards on one sheet."
        actions={
          <>
            <LinkButton href="/admission-form" variant="secondary">Blank admission form</LinkButton>
            {selected ? <LinkButton href={`/id-card/batch/${selected.id}`}>Print whole batch</LinkButton> : null}
          </>
        }
      />

      {isLocalOrigin(origin) ? (
        <p role="status" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          QR codes will point to {origin}, which a phone cannot open. Set APP_URL to the app&apos;s public address before printing cards.
        </p>
      ) : null}
      {rows.some((r) => !r.session) ? (
        <p role="status" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Cards can&apos;t be printed without a session. Choose the current session in{" "}
          <Link href="/admin/settings" className="font-medium underline">Settings</Link>.
        </p>
      ) : null}

      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4" role="search">
          <Input name="q" defaultValue={q} placeholder="Search name, mobile or student ID" className="w-full sm:w-72" aria-label="Search" />
          <Select name="batch" defaultValue={batchId ?? ""} className="w-full sm:w-auto" aria-label="Batch">
            <option value="">All batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.name} ({b.courseName})</option>
            ))}
          </Select>
          <Button type="submit" variant="secondary">Filter</Button>
          {q || batchId ? (
            <Link href="/admin/id-cards" className="text-sm text-slate-500 hover:text-slate-900">Clear</Link>
          ) : null}
        </form>

        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Student</Th>
                <Th>Student ID</Th>
                <Th>Course and batch</Th>
                <Th>Valid until</Th>
                <Th>Photo</Th>
                <Th className="text-right">Print</Th>
              </tr>
            </thead>
            <TBody>
              {rows.map((st) => (
                <Tr key={st.id}>
                  <Td>
                    <Link href={`/admin/students/${st.id}`} className="font-medium text-slate-900 hover:text-indigo-600">
                      {st.name}
                    </Link>
                    <p className="text-xs text-slate-500">{st.phone}</p>
                  </Td>
                  <Td className="font-mono text-xs">{st.studentCode}</Td>
                  <Td className="max-w-64">
                    <p className="truncate">{st.courses || "—"}</p>
                    <p className="truncate text-xs text-slate-500">{st.batches}</p>
                  </Td>
                  <Td className="whitespace-nowrap">
                    {st.session ? (
                      <>
                        {formatDate(st.session.endDate)}
                        <p className="text-xs text-slate-500">Session {st.session.name}</p>
                        {today > st.session.endDate ? <Badge tone="red">Session ended</Badge> : null}
                      </>
                    ) : (
                      "—"
                    )}
                  </Td>
                  <Td>
                    {st.photoUrl ? (
                      <Badge tone="emerald">Added</Badge>
                    ) : (
                      <Link href={`/admin/students/${st.id}/edit`}><Badge tone="amber">Add photo</Badge></Link>
                    )}
                  </Td>
                  <Td>
                    <div className="flex justify-end gap-2">
                      <LinkButton href={`/id-card/${st.id}`} variant="secondary" size="sm">ID card</LinkButton>
                      <LinkButton href={`/admission-form/${st.id}`} variant="secondary" size="sm">Admission form</LinkButton>
                    </div>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No students found">Try a different search or batch.</EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={href} />
      </Card>
    </>
  );
}
