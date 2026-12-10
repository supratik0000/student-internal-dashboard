import { Suspense } from "react";
import type { Metadata } from "next";
import { branchScope } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { addDays } from "@/lib/domain/codes";
import { todayIST } from "@/lib/format";
import { listBatchChoices } from "@/lib/queries";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";
import { TabLinks } from "@/components/ui/tabs";
import { ImportPanel } from "./import-panel";

export const metadata: Metadata = { title: "Import & Export" };

const TABS = [
  { key: "students", label: "Import students", href: "/admin/data" },
  { key: "fees", label: "Import fee records", href: "/admin/data?tab=fees" },
  { key: "export", label: "Download data", href: "/admin/data?tab=export" },
];

export default function DataPage(props: PageProps<"/admin/data">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Data searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Data({ searchParams }: { searchParams: PageProps<"/admin/data">["searchParams"] }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? "students";
  const limited = admin.role === "branch_admin";

  return (
    <>
      <PageHeader
        title="Import & Export"
        description={limited ? "Bring in your existing records or download them. This covers your branch only." : "Bring in your existing records or download them."}
      />
      <TabLinks tabs={TABS} active={tab} />
      {tab === "students" ? <StudentImport /> : null}
      {tab === "fees" ? <FeeImport /> : null}
      {tab === "export" ? <Exports branchId={branchScope(admin)} /> : null}
    </>
  );
}

function StudentImport() {
  return (
    <Card>
      <CardHeader
        title="Import students"
        description="Nothing is saved until you check the file and confirm."
        action={
          <a href="/admin/data/template/students" className={buttonClass("secondary", "sm")}>
            Download template
          </a>
        }
      />
      <div className="space-y-4 p-5">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Student IDs and admission dates you enter are kept. A student with no ID gets a new one.</li>
          <li>A mobile number already in the app is skipped, so uploading the same file twice is safe.</li>
          <li>Each new student gets a temporary password, shown once after the import, and must choose their own at first login.</li>
        </ul>
        <ImportPanel key="students" kind="students" />
      </div>
    </Card>
  );
}

function FeeImport() {
  return (
    <Card>
      <CardHeader
        title="Import fee records"
        description="Nothing is saved until you check the file and confirm."
        action={
          <a href="/admin/data/template/fees" className={buttonClass("secondary", "sm")}>
            Download template
          </a>
        }
      />
      <div className="space-y-4 p-5">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Import students first. Each fee is matched to a student by student ID or mobile number.</li>
          <li>Old receipt numbers are kept. A paid fee with no receipt number gets a new one.</li>
          <li>A fee already on record is skipped, so uploading the same file twice is safe.</li>
          <li>Only paid or unpaid, the date and the receipt number are kept. Any payment or transaction details in the file are ignored.</li>
          <li>Unpaid fees with a past due date count as overdue, so the late fee rule and overdue reminders apply to them.</li>
        </ul>
        <ImportPanel key="fees" kind="fees" />
      </div>
    </Card>
  );
}

async function Exports({ branchId }: { branchId?: string }) {
  const batches = await listBatchChoices(branchId);
  const today = todayIST();
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Students"
          description="Every student with their contact details, batches, parents and unpaid fees."
          action={
            <a href="/admin/data/export/students" className={buttonClass("secondary", "sm")}>
              Download Excel
            </a>
          }
        />
      </Card>

      <Card>
        <CardHeader title="Fee dues" description="Leave the dates empty for every fee. Dates filter by paid date for paid fees and by due date for the rest." />
        <form action="/admin/data/export/fees" method="get" className="grid gap-4 p-5 sm:grid-cols-4 sm:items-end">
          <Field label="Which fees" htmlFor="fee-status">
            <Select id="fee-status" name="status" defaultValue="all">
              <option value="all">All fees</option>
              <option value="unpaid">All unpaid</option>
              <option value="overdue">Overdue</option>
              <option value="upcoming">Upcoming</option>
              <option value="paid">Paid</option>
            </Select>
          </Field>
          <Field label="From" htmlFor="fee-from">
            <Input id="fee-from" name="from" type="date" />
          </Field>
          <Field label="To" htmlFor="fee-to">
            <Input id="fee-to" name="to" type="date" />
          </Field>
          <Button type="submit" variant="secondary">
            Download Excel
          </Button>
        </form>
      </Card>

      <Card>
        <CardHeader title="Attendance" description="One row for each student and class. Leave the dates empty for all attendance." />
        <form action="/admin/data/export/attendance" method="get" className="grid gap-4 p-5 sm:grid-cols-4 sm:items-end">
          <Field label="Batch" htmlFor="attendance-batch">
            <Select id="attendance-batch" name="batchId" defaultValue="">
              <option value="">All batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.courseName}: {b.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="From" htmlFor="attendance-from">
            <Input id="attendance-from" name="from" type="date" defaultValue={addDays(today, -30)} />
          </Field>
          <Field label="To" htmlFor="attendance-to">
            <Input id="attendance-to" name="to" type="date" defaultValue={today} />
          </Field>
          <Button type="submit" variant="secondary">
            Download Excel
          </Button>
        </form>
      </Card>
    </div>
  );
}
