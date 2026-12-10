import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { branchScope } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { getAdminStats, listDemos, listFeeDues, listStudents } from "@/lib/queries";
import { CalendarCheck, IndianRupee, Presentation, Users, WalletCards } from "lucide-react";
import { formatDate, formatDateTime, formatINR, greetingIST, longTodayIST } from "@/lib/format";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { WelcomeBanner } from "@/components/ui/banner";
import { EmptyState, PageSkeleton } from "@/components/ui/misc";
import { LinkButton } from "@/components/ui/button";
import { payable } from "@/components/fees/fee-table";
import { PasswordRequests } from "@/components/account/password-requests";
import { PapersCallout } from "@/components/checking/papers-callout";
import { listResetRequests } from "@/lib/domain/password-reset";

export const metadata: Metadata = { title: "Admin dashboard" };

const SHORT_LIST = 6;

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const user = await requireUser(ADMIN_ROLES);
  const branchId = branchScope(user);
  const [stats, pending, overdue, demos, resets] = await Promise.all([
    getAdminStats(branchId),
    listStudents({ status: "admission_pending", branchId }),
    listFeeDues({ status: "overdue", branchId, pageSize: SHORT_LIST }),
    listDemos({ status: "booked", upcomingOnly: true, branchId, limit: SHORT_LIST }),
    listResetRequests(branchId),
  ]);

  return (
    <>
      <WelcomeBanner eyebrow={longTodayIST()} title={`${greetingIST()}, ${user.name.split(" ")[0]}`} description="Here is your centre at a glance.">
        <LinkButton href="/admin/students/new" variant="accent">Add student</LinkButton>
        <LinkButton href="/admin/fees" variant="glass">Fees</LinkButton>
        <LinkButton href="/admin/attendance" variant="glass">
          <CalendarCheck className="size-4" aria-hidden /> Attendance
        </LinkButton>
      </WelcomeBanner>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 lg:grid-cols-4">
        <StatCard label="Active students" value={stats.activeStudents} tone="indigo" icon={Users} hint={`${stats.leads} enquiries in progress`} />
        <StatCard label="Collected this month" value={formatINR(stats.collectedThisMonth)} tone="emerald" icon={IndianRupee} />
        <StatCard
          label="Unpaid fees"
          value={formatINR(stats.unpaidTotal)}
          tone="amber"
          icon={WalletCards}
          hint={`${stats.unpaidCount} dues · ${stats.overdueCount} overdue (${formatINR(stats.overdueTotal)})`}
        />
        <StatCard label="Demo classes today" value={stats.demosToday} tone="red" icon={Presentation} hint={`${stats.admissionPending} admissions waiting`} />
      </div>

      <PapersCallout userId={user.id} href="/admin/checking" />
      <PasswordRequests requests={resets} viewer={user} />

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader
            title="Overdue fees"
            description="Unpaid dues past their due date"
            action={<Link href="/admin/fees?status=overdue" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">View all</Link>}
          />
          {overdue.rows.length ? (
            <ul className="divide-y divide-slate-100">
              {overdue.rows.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <Link href={`/admin/students/${d.studentId}`} className="truncate text-sm font-medium text-slate-900 hover:text-indigo-600">
                      {d.studentName}
                    </Link>
                    <p className="truncate text-xs text-slate-500">{d.title} · due {formatDate(d.dueDate)}</p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-red-600">{formatINR(payable(d))}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No overdue fees">Everyone is up to date.</EmptyState>
          )}
        </Card>

        <Card className="min-w-0">
          <CardHeader
            title="Upcoming demo classes"
            action={<Link href="/admin/demos" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">View all</Link>}
          />
          {demos.length ? (
            <ul className="divide-y divide-slate-100">
              {demos.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <Link href={`/admin/students/${d.studentId}`} className="truncate text-sm font-medium text-slate-900 hover:text-indigo-600">
                      {d.studentName}
                    </Link>
                    <p className="truncate text-xs text-slate-500">{d.courseName} · {formatDateTime(d.scheduledAt)}</p>
                  </div>
                  <StatusBadge status={d.mode} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No demo classes booked" />
          )}
        </Card>

        <Card className="min-w-0 lg:col-span-2">
          <CardHeader title="Admissions waiting for approval" description="Students who completed their profile or were added without a batch" />
          {pending.length ? (
            <ul className="divide-y divide-slate-100">
              {pending.map((st) => (
                <li key={st.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{st.name}</p>
                    <p className="text-xs text-slate-500">{st.phone} · {st.mode ? `${st.mode} classes` : "mode not chosen"}{st.wantedCourse ? ` · wants ${st.wantedCourse}` : ""}</p>
                  </div>
                  <LinkButton href={`/admin/students/${st.id}`} variant="secondary" size="sm">Review</LinkButton>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No admissions waiting" />
          )}
        </Card>
      </div>
    </>
  );
}
