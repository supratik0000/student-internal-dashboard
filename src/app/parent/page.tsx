import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getCentre, getStudentDetail, listAnnouncements, listBatchSubjects, listChildrenForParentUser, listRecentMarks } from "@/lib/queries";
import { CalendarCheck, Layers, WalletCards } from "lucide-react";
import { formatDate, formatINR, formatTime, greetingIST } from "@/lib/format";
import { formatMarks } from "@/components/academics/helpers";
import { NoticeList } from "@/components/academics/notice-list";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { WelcomeBanner } from "@/components/ui/banner";
import { EmptyState, PageSkeleton } from "@/components/ui/misc";
import { FeeRules } from "@/components/fees/fee-rules";
import { FeeTable, payable } from "@/components/fees/fee-table";

export const metadata: Metadata = { title: "My children" };

const allLink = "text-sm font-medium text-indigo-600 hover:text-indigo-700";

export default function ParentPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Parent />
    </Suspense>
  );
}

async function Parent() {
  const user = await requireUser(["parent"]);
  // Only confirmed children of this parent's login are loaded.
  const children = await listChildrenForParentUser(user.id);
  const [details, announcements, centre] = await Promise.all([
    Promise.all(children.map(async (c) => ({ child: c, detail: await getStudentDetail(c.studentId), marks: await listRecentMarks(c.studentId, 5) }))),
    listAnnouncements(["parents"], 4, { studentIds: children.map((c) => c.studentId) }),
    getCentre(),
  ]);
  const batchIds = details.flatMap((d) => d.detail?.enrollments.map((e) => e.batchId) ?? []);
  const subjects = await listBatchSubjects(batchIds);

  return (
    <>
      <WelcomeBanner
        eyebrow={centre?.name}
        title={`${greetingIST()}, ${user.name.split(" ")[0]}`}
        description="Fees, attendance and marks for your children, all in one place."
      >
        <LinkButton href="/parent/attendance" variant="glass">Attendance</LinkButton>
        <LinkButton href="/parent/marks" variant="glass">Marks</LinkButton>
      </WelcomeBanner>
      {!children.length ? (
        <Card>
          <EmptyState title="No children linked to your account">Please contact the centre.</EmptyState>
        </Card>
      ) : null}

      <div className="space-y-10">
        {details.map(({ child, detail, marks }) => {
          if (!detail) return null;
          const unpaid = detail.dues.filter((d) => d.status === "unpaid");
          const unpaidTotal = unpaid.reduce((a, d) => a + payable(d), 0);
          return (
            <section key={child.studentId}>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-slate-900">{child.name}</h2>
                <StatusBadge status={child.status} />
                {child.studentCode ? <span className="font-mono text-xs text-slate-500">{child.studentCode}</span> : null}
                {child.status === "active" ? (
                  <LinkButton href={`/id-card/${child.studentId}`} variant="secondary" size="sm" className="ml-auto">ID card</LinkButton>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3">
                <StatCard label="Fees due" value={formatINR(unpaidTotal)} tone={unpaidTotal ? "amber" : "emerald"} icon={WalletCards} hint={`${unpaid.length} unpaid`} />
                <StatCard
                  label="Attendance"
                  value={detail.attendance.percent === null ? "—" : `${detail.attendance.percent}%`}
                  tone="indigo"
                  icon={CalendarCheck}
                  hint={detail.attendance.total ? `${detail.attendance.present} of ${detail.attendance.total} classes` : "No classes yet"}
                />
                <StatCard label="Batches" value={detail.enrollments.filter((e) => e.status === "active").length} tone="slate" icon={Layers} />
              </div>

              <div className="mt-4 grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader title="Batches & timings" />
                  {detail.enrollments.length ? (
                    <ul className="divide-y divide-slate-100">
                      {detail.enrollments.map((e) => (
                        <li key={e.id} className="px-5 py-3">
                          <p className="text-sm font-medium text-slate-900">{e.batchName}</p>
                          <p className="text-xs text-slate-500">
                            {e.courseName} · {e.days.join(", ")}{e.startTime ? ` · ${formatTime(e.startTime)}–${formatTime(e.endTime)}` : ""}
                          </p>
                          {subjects[e.batchId]?.length ? <p className="mt-0.5 text-xs text-slate-500">Subjects: {subjects[e.batchId].join(", ")}</p> : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState title="Not enrolled yet" />
                  )}
                  <p className="border-t border-slate-100 px-5 py-3">
                    <Link href={`/parent/attendance?child=${child.studentId}`} className={allLink}>See attendance day by day</Link>
                  </p>
                </Card>
                <Card>
                  <CardHeader title="Recent marks" action={<Link href={`/parent/marks?child=${child.studentId}`} className={allLink}>All marks</Link>} />
                  {marks.length ? (
                    <ul className="divide-y divide-slate-100">
                      {marks.map((m, i) => (
                        <li key={i} className="flex items-center justify-between px-5 py-3">
                          <div>
                            <p className="text-sm font-medium text-slate-900">{m.title}</p>
                            <p className="text-xs text-slate-500">{formatDate(m.testDate)}</p>
                          </div>
                          <span className="text-sm font-semibold">{formatMarks(m.marks)} <span className="font-normal text-slate-400">/ {m.maxMarks}</span></span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState title="No tests yet" />
                  )}
                </Card>
                <Card className="min-w-0 lg:col-span-2">
                  <CardHeader title="Fees" description="Pay at the centre. Open a receipt number to view or print the receipt." />
                  <FeeTable rows={detail.dues} />
                </Card>
              </div>
            </section>
          );
        })}
      </div>

      {children.length ? <FeeRules centre={centre} className="mt-10" /> : null}

      {announcements.length ? (
        <Card className="mt-10">
          <CardHeader title="Notices from the centre" action={<Link href="/parent/notices" className={allLink}>All</Link>} />
          <NoticeList notices={announcements} />
        </Card>
      ) : null}
    </>
  );
}
