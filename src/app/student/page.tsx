import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarCheck, GraduationCap, Laptop, School, Video, WalletCards } from "lucide-react";
import { canBookDemo, isEarlyStatus, requireOnboardedStudent } from "@/lib/domain/student";
import { getStudentDetail, getVisitDetails, listAnnouncements, listCoursesForSignup, listDemos, listJobNotices, listRecentMarks } from "@/lib/queries";
import { formatDate, formatDateTime, formatINR, formatTime, greetingIST, todayIST } from "@/lib/format";
import { cancelDemo, requestAdmission } from "./actions";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { WelcomeBanner } from "@/components/ui/banner";
import { EmptyState, PageSkeleton } from "@/components/ui/misc";
import { payable } from "@/components/fees/fee-table";

export const metadata: Metadata = { title: "My dashboard" };

export default function StudentDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const { user, student } = await requireOnboardedStudent();

  const detail = await getStudentDetail(student.id);
  if (!detail) redirect("/login");
  const { enrollments, dues, attendance } = detail;
  const activeBatches = enrollments.filter((e) => e.status === "active");

  const [upcomingDemos, attendedDemos, marks, announcements, jobs, visit, courses] = await Promise.all([
    listDemos({ studentId: student.id, status: "booked", upcomingOnly: true }),
    listDemos({ studentId: student.id, status: "attended" }),
    listRecentMarks(student.id),
    listAnnouncements(["students"], 4, {
      studentId: student.id,
      batchIds: activeBatches.map((e) => e.batchId),
      branchId: student.branchId,
    }),
    listJobNotices(4),
    getVisitDetails(student.branchId),
    listCoursesForSignup(),
  ]);

  const today = todayIST();
  const unpaid = dues.filter((d) => d.status === "unpaid");
  const unpaidTotal = unpaid.reduce((a, d) => a + payable(d), 0);
  const nextDue = unpaid[0];
  const isEarly = isEarlyStatus(student.status);
  const bookable = canBookDemo(student.status, activeBatches.length) && !upcomingDemos.length;
  const demoFeedback = attendedDemos.find((d) => d.feedback);

  return (
    <>
      <WelcomeBanner
        eyebrow={student.studentCode ? `Student ID ${student.studentCode}` : "Welcome"}
        title={`${greetingIST()}, ${user.name.split(" ")[0]}`}
        description={activeBatches.length ? `You are in ${activeBatches.map((e) => e.batchName).join(", ")}.` : "Learn, prepare and get placed."}
      >
        {activeBatches.length ? (
          <>
            <LinkButton href="/student/materials" variant="light">Study material</LinkButton>
            <LinkButton href="/student/exams" variant="glass">Mock tests</LinkButton>
            <LinkButton href="/student/fees" variant="glass">My fees</LinkButton>
          </>
        ) : null}
      </WelcomeBanner>

      {isEarly ? (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-accent-200 via-accent-300 to-accent-400 p-5 text-navy-900 ring-0">
          <div>
            <p className="font-bold">Ready to join?</p>
            <p className="text-sm text-navy-800">Request admission and the centre will confirm your batch and fees.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {bookable ? (
              <LinkButton href="/student/demo" variant="secondary" size="sm">Book a demo class</LinkButton>
            ) : null}
            <form action={requestAdmission} className="flex flex-wrap gap-2">
              <Select
                name="wantedCourseId"
                required
                aria-label="Course you want to join"
                className="w-full sm:w-56"
                defaultValue={student.wantedCourseId ?? upcomingDemos[0]?.courseId ?? attendedDemos[0]?.courseId ?? ""}
              >
                <option value="">Choose a course</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
              <Button type="submit" size="sm" variant="secondary">Request admission</Button>
            </form>
          </div>
        </Card>
      ) : null}

      {student.status === "admission_pending" ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-amber-50 px-5 py-4 text-sm text-amber-900 ring-1 ring-amber-200">
          <div>
            <p className="font-medium">Your admission request is with the centre.</p>
            <p>Visit the centre to choose your batch and pay the first fee. Your student ID will appear here once you&apos;re admitted.</p>
            {visit.address ? <p className="mt-1">{visit.address}{visit.phone ? ` · ${visit.phone}` : ""}</p> : null}
          </div>
          {bookable ? <LinkButton href="/student/demo" variant="secondary" size="sm">Book a demo class</LinkButton> : null}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3">
        <StatCard
          label="Fees due"
          value={formatINR(unpaidTotal)}
          tone={nextDue && nextDue.dueDate < today ? "red" : unpaidTotal ? "amber" : "emerald"}
          icon={WalletCards}
          hint={nextDue ? `Next: ${formatINR(payable(nextDue))} on ${formatDate(nextDue.dueDate)}` : "Nothing due"}
        />
        <StatCard
          label="Attendance"
          value={attendance.percent === null ? "—" : `${attendance.percent}%`}
          tone="indigo"
          icon={CalendarCheck}
          hint={attendance.total ? `${attendance.present} of ${attendance.total} classes` : "No classes yet"}
        />
        <StatCard
          label="Class mode"
          value={student.mode === "online" ? "Online" : student.mode === "offline" ? "Offline" : "Not chosen"}
          tone="slate"
          icon={student.mode === "online" ? Laptop : School}
          hint={`${activeBatches.length} batch(es)`}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {upcomingDemos.length ? (
            <Card>
              <CardHeader title={upcomingDemos.length > 1 ? "Your demo classes" : "Your demo class"} />
              <ul className="divide-y divide-slate-100">
                {upcomingDemos.map((demo) => {
                  const address = demo.branchAddress ?? visit.address;
                  return (
                    <li key={demo.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                      <div>
                        <p className="font-medium text-slate-900">{demo.courseName}</p>
                        <p className="text-sm text-slate-500">
                          {formatDateTime(demo.scheduledAt)} · {demo.mode === "online" ? "Online" : (demo.branchName ?? "At the centre")}
                          {demo.teacherName ? ` · with ${demo.teacherName}` : ""}
                        </p>
                        {demo.mode === "offline" && address ? <p className="mt-1 text-sm text-slate-500">{address}</p> : null}
                        {demo.mode === "online" && !demo.meetLink ? (
                          <p className="mt-1 text-xs text-slate-500">The centre hasn&apos;t added the Meet link yet. It will show here once they do.</p>
                        ) : null}
                      </div>
                      <div className="flex gap-2">
                        {demo.mode === "online" && demo.meetLink ? (
                          <a href={demo.meetLink} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700">
                            <Video className="size-3.5" /> Join
                          </a>
                        ) : null}
                        <form action={cancelDemo}>
                          <input type="hidden" name="demoId" value={demo.id} />
                          <Button type="submit" variant="ghost" size="sm">Cancel</Button>
                        </form>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ) : null}

          {demoFeedback ? (
            <Card>
              <CardHeader title="Feedback from your demo class" description={`${demoFeedback.courseName} · ${formatDateTime(demoFeedback.scheduledAt)}`} />
              <p className="p-5 text-sm whitespace-pre-line text-slate-700">{demoFeedback.feedback}</p>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="My batches" />
            {activeBatches.length ? (
              <ul className="divide-y divide-slate-100">
                {activeBatches.map((e) => {
                  const address = e.branchAddress ?? visit.address;
                  return (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                      <div>
                        <p className="font-medium text-slate-900">{e.batchName}</p>
                        <p className="text-sm text-slate-500">
                          {e.courseName} · {e.days.join(", ")}
                          {e.startTime ? ` · ${formatTime(e.startTime)}–${formatTime(e.endTime)}` : ""}
                        </p>
                        {e.mode === "offline" && address ? <p className="mt-1 text-sm text-slate-500">{address}</p> : null}
                        {e.mode === "online" && !e.meetLink ? (
                          <p className="mt-1 text-xs text-slate-500">The centre hasn&apos;t added the class link yet.</p>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {e.classroomUrl ? (
                          <a href={e.classroomUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-indigo-600 ring-1 ring-indigo-200 hover:bg-indigo-50">
                            <GraduationCap className="size-3.5" /> Google Classroom
                          </a>
                        ) : null}
                        {e.mode === "online" && e.meetLink ? (
                          <a href={e.meetLink} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700">
                            <Video className="size-3.5" /> Join class
                          </a>
                        ) : (
                          <StatusBadge status={e.mode} />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title="No batch yet">You&apos;ll see your class timings here after admission.</EmptyState>
            )}
          </Card>

          <Card>
            <CardHeader title="Recent test marks" action={<Link href="/student/marks" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">All</Link>} />
            {marks.length ? (
              <ul className="divide-y divide-slate-100">
                {marks.map((m, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{m.title}</p>
                      <p className="text-xs text-slate-500">{m.batchName} · {formatDate(m.testDate)}</p>
                    </div>
                    <span className="text-sm font-semibold text-slate-900">
                      {m.marks === null ? "—" : Number(m.marks)} <span className="font-normal text-slate-400">/ {m.maxMarks}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No tests yet" />
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Notices" action={<Link href="/student/notices" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">All</Link>} />
            {announcements.length ? (
              <ul className="divide-y divide-slate-100">
                {announcements.map((a) => (
                  <li key={a.id} className="px-5 py-3">
                    <p className="text-sm font-medium text-slate-900">{a.title}</p>
                    <p className="mt-0.5 text-sm text-slate-600">{a.body}</p>
                    <p className="mt-1 text-xs text-slate-400">{formatDateTime(a.publishedAt)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No notices" />
            )}
          </Card>

          <Card>
            <CardHeader title="Latest jobs" action={<Link href="/student/jobs" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">All</Link>} />
            {jobs.length ? (
              <ul className="divide-y divide-slate-100">
                {jobs.map((j) => (
                  <li key={j.id} className="px-5 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900">{j.title}</p>
                      <StatusBadge status={j.status} />
                    </div>
                    <p className="text-xs text-slate-500">{j.organisation}{j.type === "govt" ? " · Govt" : ""}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No job notices" />
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
