import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireSuperAdmin } from "@/lib/auth";
import { formatDate, titleCase } from "@/lib/format";
import { PAGE_SIZE, pageOffset, parsePage } from "@/lib/pagination";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";
import { TabLinks } from "@/components/ui/tabs";
import { isStaffRole, listStaff } from "@/lib/data/staff";

export const metadata: Metadata = { title: "Staff" };

export default function StaffPage(props: PageProps<"/admin/staff">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Staff searchParams={props.searchParams} />
    </Suspense>
  );
}

function param(v: string | string[] | undefined) {
  return typeof v === "string" ? v : undefined;
}

function staffHref(filters: { role?: string; q?: string; page?: number }) {
  const query = new URLSearchParams();
  if (filters.role) query.set("role", filters.role);
  if (filters.q) query.set("q", filters.q);
  if (filters.page && filters.page > 1) query.set("page", String(filters.page));
  const text = query.toString();
  return text ? `/admin/staff?${text}` : "/admin/staff";
}

const TABS = [
  { key: "all", label: "All staff" },
  { key: "teacher", label: "Teachers" },
  { key: "branch_admin", label: "Branch admins" },
  { key: "super_admin", label: "Super admins" },
];

async function Staff({ searchParams }: { searchParams: PageProps<"/admin/staff">["searchParams"] }) {
  await requireSuperAdmin();
  const sp = await searchParams;
  const roleParam = param(sp.role);
  const role = roleParam && isStaffRole(roleParam) ? roleParam : undefined;
  const q = param(sp.q)?.trim() || undefined;
  const page = parsePage(sp.page);
  const { rows, total } = await listStaff({ role, q, limit: PAGE_SIZE, offset: pageOffset(page) });

  return (
    <>
      <PageHeader
        title="Staff"
        description="Teachers, branch admins and super admins, and who can log in."
        actions={<LinkButton href="/admin/staff/new">Add staff</LinkButton>}
      />

      <TabLinks
        active={role ?? "all"}
        tabs={TABS.map((t) => ({ ...t, href: staffHref({ role: t.key === "all" ? undefined : t.key, q }) }))}
      />

      <Card>
        <form className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4" role="search">
          {role ? <input type="hidden" name="role" value={role} /> : null}
          <Input name="q" defaultValue={q} placeholder="Search name or mobile" className="w-full sm:w-72" aria-label="Search" />
          <Button type="submit" variant="secondary">Search</Button>
          {q ? <Link href={staffHref({ role })} className="text-sm text-slate-500 hover:text-slate-900">Clear</Link> : null}
        </form>

        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Role</Th>
                <Th>Branch</Th>
                <Th>Qualification</Th>
                <Th>Specialization</Th>
                <Th>Joined</Th>
                <Th>Batches</Th>
                <Th>Login</Th>
              </tr>
            </thead>
            <TBody>
              {rows.map((person) => (
                <Tr key={person.id}>
                  <Td>
                    <Link href={`/admin/staff/${person.id}`} className="font-medium text-slate-900 hover:text-indigo-600">
                      {person.name}
                    </Link>
                    <p className="text-xs text-slate-500">{person.phone}</p>
                  </Td>
                  <Td className="whitespace-nowrap">{titleCase(person.role)}</Td>
                  <Td>{person.branchName ?? "—"}</Td>
                  <Td>{person.qualification ?? "—"}</Td>
                  <Td>{person.specialization ?? "—"}</Td>
                  <Td className="whitespace-nowrap">{formatDate(person.joinedOn)}</Td>
                  <Td>{person.role === "teacher" ? person.batchCount : "—"}</Td>
                  <Td>{person.isActive ? <Badge tone="emerald">Active</Badge> : <Badge tone="red">Disabled</Badge>}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No staff found">Try a different search, or add a staff member.</EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(p) => staffHref({ role, q, page: p })} />
      </Card>
    </>
  );
}
