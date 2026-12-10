import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { canAccessBranch } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { attemptEndsAt, closeExpiredSittings, listAttemptFiles, listMockQuestions } from "@/lib/data/mock-tests";
import { eligibleCheckers, getSitting } from "@/lib/data/paper-checking";
import { db } from "@/db";
import { formatDateTime } from "@/lib/format";
import { uuid } from "@/lib/validation";
import { MovePaperForm } from "../../../forms";
import { AnswerPages, WebcamShots } from "@/components/checking/sitting-files";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { DescriptionList, PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Mock test sitting" };

const ROLE_NAMES = { super_admin: "Super admin", branch_admin: "Branch admin", teacher: "Teacher" } as const;

export default function SittingPage(props: PageProps<"/admin/mock-tests/[id]/sittings/[attemptId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Sitting params={props.params} />
    </Suspense>
  );
}

async function Sitting({ params }: { params: PageProps<"/admin/mock-tests/[id]/sittings/[attemptId]">["params"] }) {
  const user = await requireUser(ADMIN_ROLES);
  const { id, attemptId } = await params;
  if (!uuid.safeParse(id).success || !uuid.safeParse(attemptId).success) notFound();
  await closeExpiredSittings(id);
  const sitting = await getSitting(attemptId);
  if (!sitting || sitting.test.id !== id || !canAccessBranch(user, sitting.student.branchId)) notFound();
  const { attempt, test, student, checkerName } = sitting;
  const written = test.kind === "written";
  const [files, questions] = await Promise.all([listAttemptFiles(attempt.id), listMockQuestions(test.id)]);
  const waiting = written && attempt.submittedAt && files.pages.length > 0 && !attempt.checkedAt;
  const checkers = waiting ? await eligibleCheckers(db, attempt.id) : [];
  // While a paper waits, only its checker sees it. Once marked, its admins may look too.
  const canSeePaper = attempt.checkerId === user.id || Boolean(attempt.checkedAt);

  const status = !attempt.submittedAt
    ? <Badge tone="amber">Taking it now (closes {formatDateTime(attemptEndsAt(test, attempt))})</Badge>
    : !written
      ? <Badge tone="emerald">Submitted</Badge>
      : !files.pages.length
        ? <Badge tone="red">No answer sheet uploaded</Badge>
        : attempt.checkedAt
          ? <Badge tone="emerald">Checked{checkerName ? ` by ${checkerName}` : ""}</Badge>
          : <Badge tone="sky">Waiting with {checkerName ?? "no one"}</Badge>;

  return (
    <>
      <Link href={`/admin/mock-tests/${test.id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> {test.title}
      </Link>
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{student.name}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
          {status}
          {student.code ? <span className="font-mono text-xs">{student.code}</span> : null}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="h-fit lg:col-span-1">
          <CardHeader title="Sitting" />
          <div className="p-5">
            <DescriptionList
              items={[
                ["Started", formatDateTime(attempt.startedAt)],
                ["Submitted", attempt.submittedAt ? formatDateTime(attempt.submittedAt) : "Not yet"],
                ["Score", attempt.score !== null ? `${Number(attempt.score)} / ${Number(attempt.maxScore)}` : written ? "Not checked yet" : "—"],
                ...(written ? ([["Checker", checkerName ?? "—"], ["Checked", attempt.checkedAt ? formatDateTime(attempt.checkedAt) : "—"]] as Array<[string, string]>) : []),
                ...(!written ? ([["Right / wrong", `${attempt.correct ?? 0} / ${attempt.wrong ?? 0}`]] as Array<[string, string]>) : []),
                ...(attempt.remark ? ([["Remark", attempt.remark]] as Array<[string, string]>) : []),
              ]}
            />
          </div>
          {waiting ? (
            <div className="border-t border-slate-100 p-5">
              <p className="mb-2 text-sm font-semibold text-slate-900">Move to another checker</p>
              <MovePaperForm
                attemptId={attempt.id}
                checkerId={attempt.checkerId}
                checkers={checkers.map((c) => ({ id: c.id, label: `${c.name} (${ROLE_NAMES[c.role]}, ${c.pending} waiting)` }))}
              />
              {attempt.checkerId === user.id ? (
                <Link href={`/admin/checking/${attempt.id}`} className="mt-3 inline-flex text-sm font-medium text-indigo-600 hover:text-indigo-700">This paper is with you. Check it now</Link>
              ) : null}
            </div>
          ) : null}
        </Card>

        {written ? (
          <Card className="min-w-0 lg:col-span-2">
            <CardHeader title="Answer sheet" description={canSeePaper ? undefined : "Only the checker sees the paper until it is marked."} />
            {canSeePaper ? (
              <>
                {attempt.checkedAt ? (
                  <ol className="divide-y divide-slate-100 border-b border-slate-100">
                    {questions.map((q, i) => (
                      <li key={q.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                        <span className="min-w-0">
                          <span className="mr-1.5 font-semibold text-indigo-600">Q{i + 1}.</span>
                          <span className="whitespace-pre-line text-slate-800">{q.text}</span>
                          {attempt.feedback[q.id] ? <span className="mt-0.5 block text-xs text-slate-500">Note: {attempt.feedback[q.id]}</span> : null}
                        </span>
                        <span className="shrink-0 font-semibold text-slate-900">{attempt.questionMarks[q.id] ?? 0} / {Number(q.marks)}</span>
                      </li>
                    ))}
                  </ol>
                ) : null}
                <AnswerPages pages={files.pages} />
              </>
            ) : (
              <p className="px-5 py-6 text-sm text-slate-500">{files.pages.length} {files.pages.length === 1 ? "page" : "pages"} uploaded.</p>
            )}
          </Card>
        ) : null}
      </div>

      {test.webcam ? (
        <Card className="mt-6">
          <CardHeader title="Webcam photos" description="Taken about every minute during the test." />
          <WebcamShots shots={files.shots} events={attempt.cameraEvents} />
        </Card>
      ) : null}
    </>
  );
}
