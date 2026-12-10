import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { listStaffBatches } from "@/lib/queries";
import { todayIST } from "@/lib/format";
import { AttendancePanel, AttendanceRegister, MonthPicker } from "@/components/academics/attendance-panel";
import { monthLabel, monthParam, pastDateParam, uuidParam } from "@/components/academics/helpers";
import { PrintFrame } from "@/components/academics/print-frame";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { PrintButton } from "@/components/ui/print-button";
import { TabLinks } from "@/components/ui/tabs";

export const metadata: Metadata = { title: "Attendance" };

export default function AttendancePage(props: PageProps<"/teacher/attendance">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Attendance searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Attendance({ searchParams }: { searchParams: PageProps<"/teacher/attendance">["searchParams"] }) {
  const user = await requireUser(["teacher"]);
  const batches = await listStaffBatches(user, { activeOnly: true });
  const sp = await searchParams;
  const today = todayIST();

  const batchId = uuidParam(sp.batch);
  const batch = batches.find((b) => b.id === batchId) ?? batches[0];
  const tab = sp.tab === "register" ? "register" : "mark";
  const month = monthParam(sp.month, today.slice(0, 7));
  const query = batch ? `&batch=${batch.id}` : "";

  return (
    <>
      <div className="print:hidden">
        <PageHeader title="Attendance" description="Absent students' parents will get an alert once notifications are switched on." />
        <TabLinks
          active={tab}
          tabs={[
            { key: "mark", label: "Mark", href: `/teacher/attendance?tab=mark${query}` },
            { key: "register", label: "Monthly register", href: `/teacher/attendance?tab=register${query}` },
          ]}
        />
      </div>

      {!batch ? (
        <Card>
          <EmptyState title="No batches assigned to you" />
        </Card>
      ) : tab === "mark" ? (
        <AttendancePanel batches={batches} batchId={batch.id} date={pastDateParam(sp.date, today)} today={today} />
      ) : (
        <>
          <PrintFrame landscape />
          <h2 className="mb-3 hidden text-lg font-semibold text-slate-900 print:block">
            {batch.name} ({batch.courseName}): {monthLabel(month)}
          </h2>
          <div className="flex justify-end print:hidden">
            <PrintButton />
          </div>
          <Card className="mt-4">
            <MonthPicker
              month={month}
              today={today}
              href={(m) => `/teacher/attendance?tab=register&batch=${batch.id}&month=${m}`}
              hidden={{ tab: "register" }}
              batchSelect={{ batches, batchId: batch.id }}
            />
            <AttendanceRegister batchId={batch.id} month={month} dayHref={(d) => `/teacher/attendance?tab=mark&batch=${batch.id}&date=${d}`} />
          </Card>
        </>
      )}
    </>
  );
}
