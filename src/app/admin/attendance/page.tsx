import { Suspense } from "react";
import type { Metadata } from "next";
import { branchScope } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { listBatches } from "@/lib/queries";
import { todayIST } from "@/lib/format";
import { AttendancePanel } from "@/components/academics/attendance-panel";
import { readAttendanceParams } from "@/components/academics/helpers";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";
import { TabLinks } from "@/components/ui/tabs";
import { AbsentReport, BatchReport, LowAttendanceReport, MonthlyRegister } from "./reports";

export const metadata: Metadata = { title: "Attendance" };

export default function AdminAttendancePage(props: PageProps<"/admin/attendance">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Attendance searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Attendance({ searchParams }: { searchParams: PageProps<"/admin/attendance">["searchParams"] }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const today = todayIST();
  const filters = readAttendanceParams(sp, today);
  const batches = await listBatches({ branchId: branchScope(user) });
  // An id from the address bar only counts if it's a batch this admin can reach.
  const batch = batches.find((b) => b.id === filters.batchId);
  const scoped = { ...filters, batchId: batch?.id };
  const tabHref = (tab: string) => `/admin/attendance?tab=${tab}${batch ? `&batch=${batch.id}` : ""}`;

  return (
    <>
      <div className="print:hidden">
        <PageHeader title="Attendance" description="Mark or correct any batch, and see reports by batch and date." />
        <TabLinks
          active={filters.tab}
          tabs={[
            { key: "mark", label: "Mark", href: tabHref("mark") },
            { key: "report", label: "Batch report", href: tabHref("report") },
            { key: "register", label: "Monthly register", href: tabHref("register") },
            { key: "low", label: "Low attendance", href: tabHref("low") },
            { key: "absent", label: "Absent list", href: tabHref("absent") },
          ]}
        />
      </div>

      {filters.tab === "mark" ? <AttendancePanel batches={batches} batchId={batch?.id} date={filters.date} today={today} tab="mark" /> : null}
      {filters.tab === "report" ? <BatchReport batches={batches} filters={scoped} /> : null}
      {filters.tab === "register" ? <MonthlyRegister batches={batches} filters={scoped} today={today} /> : null}
      {filters.tab === "low" ? <LowAttendanceReport batches={batches} filters={scoped} branchId={branchScope(user)} /> : null}
      {filters.tab === "absent" ? <AbsentReport batches={batches} filters={scoped} branchId={branchScope(user)} /> : null}
    </>
  );
}
