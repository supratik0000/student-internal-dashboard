import { Suspense } from "react";
import { uuidParam } from "@/components/academics/helpers";
import type { Metadata } from "next";
import Link from "next/link";
import { branchScope } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { countPendingParentLinks, countStudents, listBatchChoices, listBranches, listSessions, listStudents } from "@/lib/queries";
import { formatINR, titleCase } from "@/lib/format";
import { PAGE_SIZE, pageOffset, parsePage } from "@/lib/pagination";
import { schema as s } from "@/db";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";

export const metadata: Metadata = { title: "Students" };

export default function StudentsPage(props: PageProps<"/admin/students">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Students searchParams={props.searchParams} />
    </Suspense>
  );
}

function param(v: string | string[] | undefined) {
  return typeof v === "string" && v ? v : undefined;
}

async function Students({ searchParams }: { searchParams: PageProps<"/admin/students">["searchParams"] }) {
  const user = await requireUser(ADMIN_ROLES);
  const sp = await searchParams;
  const scope = branchScope(user);
  const shown = {
    q: param(sp.q),
    status: param(sp.status),
    mode: param(sp.mode),
    batch: param(sp.batch),
    branch: param(sp.branch),
    session: uuidParam(sp.session),
    pending: param(sp.pending),
  };
  // A branch admin's own branch always wins over anything in the address bar.
  const filters = {
    q: shown.q,
    status: shown.status,
    mode: shown.mode,
    batchId: shown.batch,
    branchId: scope ?? shown.branch,
    sessionId: shown.session,
    pendingParents: shown.pending === "parents",
  };
  const page = parsePage(sp.page);

  const [students, total, batches, branches, pendingLinks, sessions] = await Promise.all([
    listStudents({ ...filters, limit: PAGE_SIZE, offset: pageOffset(page) }),
    countStudents(filters),
    listBatchChoices(scope),
    scope ? [] : listBranches(),
    countPendingParentLinks(scope),
    listSessions(),
  ]);

  const href = (target: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(shown)) if (value) query.set(key, value);
    if (target > 1) query.set("page", String(target));
    const text = query.toString();
    return text ? `/admin/students?${text}` : "/admin/students";
  };

  return (
    <>
      <PageHeader
        title="Students"
        description="Everyone from first enquiry to completed course."
        actions={<LinkButton href="/admin/students/new">Add student</LinkButton>}
      />

      {pendingLinks && !filters.pendingParents ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-5 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <p>{pendingLinks === 1 ? "1 parent link needs" : `${pendingLinks} parent links need`} confirming. A student typed a mobile number that already belongs to a parent.</p>
          <LinkButton href="/admin/students?pending=parents" variant="secondary" size="sm">Review</LinkButton>
        </div>
      ) : null}

      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4" role="search">
          {shown.pending ? <input type="hidden" name="pending" value={shown.pending} /> : null}
          <Input name="q" defaultValue={shown.q} placeholder="Search name, mobile or student ID" className="w-full sm:w-72" aria-label="Search" />
          <Select name="status" defaultValue={shown.status ?? ""} className="w-auto" aria-label="Status">
            <option value="">All statuses</option>
            {s.studentStatus.enumValues.map((v) => (
              <option key={v} value={v}>{titleCase(v)}</option>
            ))}
          </Select>
          <Select name="mode" defaultValue={shown.mode ?? ""} className="w-auto" aria-label="Mode">
            <option value="">Offline & online</option>
            <option value="offline">Offline</option>
            <option value="online">Online</option>
          </Select>
          <Select name="batch" defaultValue={shown.batch ?? ""} className="w-auto max-w-full" aria-label="Batch">
            <option value="">All batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
          <Select name="session" defaultValue={shown.session ?? ""} className="w-auto" aria-label="Session">
            <option value="">All sessions</option>
            {sessions.map((sess) => (
              <option key={sess.id} value={sess.id}>{sess.name}</option>
            ))}
          </Select>
          {branches.length > 1 ? (
            <Select name="branch" defaultValue={shown.branch ?? ""} className="w-auto" aria-label="Branch">
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </Select>
          ) : null}
          <Button type="submit" variant="secondary">Filter</Button>
          {Object.values(shown).some(Boolean) ? (
            <Link href="/admin/students" className="text-sm text-slate-500 hover:text-slate-900">Clear</Link>
          ) : null}
        </form>

        {students.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Student</Th>
                <Th>Student ID</Th>
                <Th>Mode</Th>
                <Th>Batch</Th>
                <Th>Status</Th>
                <Th className="text-right">Unpaid</Th>
              </tr>
            </thead>
            <TBody>
              {students.map((st) => (
                <Tr key={st.id}>
                  <Td>
                    <Link href={`/admin/students/${st.id}`} className="font-medium text-slate-900 hover:text-indigo-600">
                      {st.name}
                    </Link>
                    <p className="text-xs text-slate-500">{st.phone}</p>
                  </Td>
                  <Td className="font-mono text-xs">{st.studentCode ?? "—"}</Td>
                  <Td>{st.mode ? <StatusBadge status={st.mode} /> : "—"}</Td>
                  <Td className="max-w-56 truncate">{st.batches ?? "—"}</Td>
                  <Td><StatusBadge status={st.status} /></Td>
                  <Td className={st.unpaid ? "text-right font-medium text-amber-700" : "text-right text-slate-400"}>
                    {st.unpaid ? formatINR(st.unpaid) : "—"}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No students found">Try a different search or filter.</EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={href} />
      </Card>
    </>
  );
}
