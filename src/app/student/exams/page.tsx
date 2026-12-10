import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Camera, CheckCircle2, ClipboardCheck, Clock, Hourglass, Lock, PenLine, PlayCircle, Trophy } from "lucide-react";
import { listStudentMockTests, type MockState } from "@/lib/data/mock-tests";
import { formatDateTime } from "@/lib/format";
import { requireOnboardedStudent } from "@/lib/domain/student";
import { startMockTest } from "./actions";
import { WebcamStartButton } from "@/components/exam/webcam";
import { Card } from "@/components/ui/card";
import { Button, LinkButton } from "@/components/ui/button";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Mock tests" };

export default function MockTestsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MockTests />
    </Suspense>
  );
}

const STATE_BADGE: Record<MockState, { label: string; tone: string }> = {
  open: { label: "Open now", tone: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  in_progress: { label: "In progress", tone: "bg-accent-50 text-accent-700 ring-accent-200" },
  submitted: { label: "Done", tone: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  upcoming: { label: "Coming soon", tone: "bg-slate-100 text-slate-600 ring-slate-200" },
  closed: { label: "Closed", tone: "bg-slate-100 text-slate-500 ring-slate-200" },
};

async function MockTests() {
  const { student } = await requireOnboardedStudent();
  const tests = await listStudentMockTests(student.id);
  const order: MockState[] = ["in_progress", "open", "upcoming", "submitted", "closed"];
  tests.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));

  return (
    <>
      <PageHeader title="Mock tests" description="Timed tests set by the centre: multiple choice ones marked at once, and written ones where you upload photos of your answer sheet." />
      {tests.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {tests.map((t) => {
            const badge = STATE_BADGE[t.state];
            const audience = t.batchName ?? t.courseName ?? "All students";
            const written = t.kind === "written";
            const score = t.attempt?.score != null ? `${Number(t.attempt.score)} / ${Number(t.attempt.maxScore)}` : null;
            const waitingCheck = written && t.state === "submitted" && !score;
            return (
              <Card key={t.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
                      <ClipboardCheck className="size-5" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-bold text-slate-900">{t.title}</h2>
                      <p className="text-xs text-slate-500">{audience}</p>
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${badge.tone}`}>{badge.label}</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 text-xs">
                  {written ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 font-medium text-violet-700">
                      <PenLine className="size-3" aria-hidden /> Written
                    </span>
                  ) : null}
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">{t.questions} questions</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">
                    <Clock className="size-3" aria-hidden /> {t.durationMinutes} min{written ? ` + ${t.uploadMinutes} min to upload` : ""}
                  </span>
                  {t.webcam ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 font-medium text-sky-700">
                      <Camera className="size-3" aria-hidden /> Webcam on
                    </span>
                  ) : null}
                  {Number(t.negativeMarks) > 0 ? (
                    <span className="rounded-full bg-red-50 px-2.5 py-1 font-medium text-red-700">−{Number(t.negativeMarks)} per wrong answer</span>
                  ) : null}
                </div>
                {t.state === "upcoming" && t.opensAt ? (
                  <p className="mt-3 flex items-center gap-1.5 text-sm text-slate-600"><CalendarClock className="size-4" aria-hidden /> Opens {formatDateTime(t.opensAt)}</p>
                ) : t.state === "open" && t.closesAt ? (
                  <p className="mt-3 flex items-center gap-1.5 text-sm text-slate-600"><CalendarClock className="size-4" aria-hidden /> Open until {formatDateTime(t.closesAt)}</p>
                ) : null}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-5">
                  {score ? (
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                      <Trophy className="size-4 text-accent-500" aria-hidden /> {score}
                    </p>
                  ) : waitingCheck ? (
                    <p className="flex items-center gap-1.5 text-sm font-medium text-sky-700">
                      <Hourglass className="size-4" aria-hidden /> Waiting to be checked
                    </p>
                  ) : (
                    <span />
                  )}
                  {t.state === "open" ? (
                    t.webcam ? (
                      <WebcamStartButton testId={t.id} />
                    ) : (
                      <form action={startMockTest}>
                        <input type="hidden" name="testId" value={t.id} />
                        <Button type="submit"><PlayCircle className="size-4" aria-hidden /> Start test</Button>
                      </form>
                    )
                  ) : t.state === "in_progress" && t.attempt ? (
                    <LinkButton href={`/student/exams/${t.attempt.id}`} variant="accent">Continue</LinkButton>
                  ) : t.state === "submitted" && t.attempt ? (
                    <LinkButton href={`/student/exams/${t.attempt.id}`} variant="secondary"><CheckCircle2 className="size-4" aria-hidden /> {waitingCheck ? "See paper" : "See result"}</LinkButton>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-sm text-slate-500"><Lock className="size-4" aria-hidden /> Not open</span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <EmptyState title="No mock tests yet">The centre will post them here. <Link href="/student" className="font-medium text-indigo-600">Back to dashboard</Link></EmptyState>
        </Card>
      )}
    </>
  );
}
