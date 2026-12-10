import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Layers, Presentation, Video } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getTeacherByUserId, listAnnouncements, listBatches, listBatchSubjects, listDemos, teacherNoticeContext, todayWeekdayIST } from "@/lib/queries";
import { formatDateTime, formatTime, greetingIST, longTodayIST } from "@/lib/format";
import { NoticeList } from "@/components/academics/notice-list";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { WelcomeBanner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { markDemo } from "./actions";
import { EmptyState, PageSkeleton } from "@/components/ui/misc";
import { PapersCallout } from "@/components/checking/papers-callout";

export const metadata: Metadata = { title: "Teacher dashboard" };

const meetLink = "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-indigo-600 ring-1 ring-indigo-200 hover:bg-indigo-50";

export default function TeacherDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const user = await requireUser(["teacher"]);
  const teacher = await getTeacherByUserId(user.id);
  if (!teacher) {
    return <EmptyState title="Your teacher profile isn't set up yet">Please ask the centre office to open your record under Staff and save it.</EmptyState>;
  }
  const [batches, demos, toMark] = await Promise.all([
    listBatches({ teacherId: teacher.id, activeOnly: true }),
    listDemos({ teacherId: teacher.id, status: "booked", upcomingOnly: true }),
    listDemos({ teacherId: teacher.id, status: "booked", pastOnly: true }),
  ]);
  const [notices, subjects] = await Promise.all([
    listAnnouncements(["teachers"], 4, teacherNoticeContext(user, batches)),
    listBatchSubjects(batches.map((b) => b.id)),
  ]);
  const today = todayWeekdayIST();
  const todays = batches.filter((b) => b.days.includes(today));

  return (
    <>
      <WelcomeBanner
        eyebrow={longTodayIST()}
        title={`${greetingIST()}, ${user.name.split(" ")[0]}`}
        description={todays.length ? `You have ${todays.length} ${todays.length === 1 ? "class" : "classes"} today.` : "No classes today."}
      >
        <LinkButton href="/teacher/attendance" variant="accent">Mark attendance</LinkButton>
        <LinkButton href="/teacher/tests" variant="glass">Tests & marks</LinkButton>
      </WelcomeBanner>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3">
        <StatCard label="My batches" value={batches.length} tone="indigo" icon={Layers} />
        <StatCard label="Classes today" value={todays.length} tone="emerald" icon={CalendarClock} />
        <StatCard label="Upcoming demos" value={demos.length} tone="amber" icon={Presentation} />
      </div>
      <PapersCallout userId={user.id} href="/teacher/checking" />

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader title="My batches" />
          {batches.length ? (
            <ul className="divide-y divide-slate-100">
              {batches.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">
                      {b.name} {todays.some((t) => t.id === b.id) ? <span className="ml-1 text-xs font-normal text-emerald-600">· today</span> : null}
                    </p>
                    <p className="text-sm text-slate-500">
                      {b.courseName} · {b.days.join(", ")}
                      {b.startTime ? ` · ${formatTime(b.startTime)}–${formatTime(b.endTime)}` : ""} · {b.enrolled} students
                      {b.sessionName ? ` · Session ${b.sessionName}` : ""}
                    </p>
                    {subjects[b.id]?.length ? <p className="text-xs text-slate-500">Subjects: {subjects[b.id].join(", ")}</p> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {b.mode === "online" && b.meetLink ? (
                      <a href={b.meetLink} target="_blank" rel="noreferrer" className={meetLink}>
                        <Video className="size-3.5" /> Meet
                      </a>
                    ) : (
                      <StatusBadge status={b.mode} />
                    )}
                    <LinkButton href={`/teacher/tests?batch=${b.id}`} variant="secondary" size="sm">Tests</LinkButton>
                    <LinkButton href={`/teacher/attendance?batch=${b.id}`} size="sm">Attendance</LinkButton>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No batches assigned" />
          )}
        </Card>

        <div className="min-w-0 space-y-6">
          {toMark.length ? (
            <Card className="ring-accent-200">
              <CardHeader title="Demo classes to mark" description="Did the student come? Your note goes to the centre." />
              <ul className="divide-y divide-slate-100">
                {toMark.map((d) => (
                  <li key={d.id} className="px-5 py-3">
                    <p className="text-sm font-medium text-slate-900">{d.studentName}</p>
                    <p className="text-xs text-slate-500">{d.courseName} · {formatDateTime(d.scheduledAt)}</p>
                    <form action={markDemo} className="mt-2 space-y-2">
                      <input type="hidden" name="demoId" value={d.id} />
                      <Textarea name="feedback" placeholder="How did it go? (optional)" maxLength={500} className="min-h-14" aria-label={`Note about ${d.studentName}`} />
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" name="status" value="attended" size="sm" variant="success">Attended</Button>
                        <Button type="submit" name="status" value="no_show" size="sm" variant="secondary">Didn&apos;t come</Button>
                      </div>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Upcoming demo classes" />
            {demos.length ? (
              <ul className="divide-y divide-slate-100">
                {demos.map((d) => (
                  <li key={d.id} className="px-5 py-3">
                    <p className="text-sm font-medium text-slate-900">{d.studentName}</p>
                    <p className="text-xs text-slate-500">{d.courseName} · {formatDateTime(d.scheduledAt)}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <StatusBadge status={d.mode} />
                      {d.mode === "online" && d.meetLink ? (
                        <a href={d.meetLink} target="_blank" rel="noreferrer" className={meetLink}>
                          <Video className="size-3.5" /> Meet
                        </a>
                      ) : null}
                      {d.mode === "online" && !d.meetLink ? <span className="text-xs text-slate-500">The centre hasn&apos;t added the link yet.</span> : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No demos scheduled" />
            )}
          </Card>

          <Card>
            <CardHeader title="Notices" action={<Link href="/teacher/notices" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">All</Link>} />
            {notices.length ? <NoticeList notices={notices} /> : <EmptyState title="No notices" />}
          </Card>
        </div>
      </div>
    </>
  );
}
