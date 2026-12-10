import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, ChevronLeft, FileText, Hourglass } from "lucide-react";
import type { CurrentUser } from "@/lib/auth";
import { closeExpiredSittings, listAttemptFiles, listMockQuestions } from "@/lib/data/mock-tests";
import { getSitting, listPapersForChecker } from "@/lib/data/paper-checking";
import { formatDateTime } from "@/lib/format";
import { uuid } from "@/lib/validation";
import { CheckForm } from "./check-form";
import { AnswerPages, WebcamShots } from "./sitting-files";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";

// The papers given to one checker. `base` is /admin/checking or /teacher/checking.
export async function CheckerPaperList({ user, base }: { user: CurrentUser; base: string }) {
  // Papers whose upload time ran out while the student was away are handed in first.
  await closeExpiredSittings();
  const [waiting, checked] = await Promise.all([listPapersForChecker(user.id, "waiting"), listPapersForChecker(user.id, "checked", 50)]);
  return (
    <>
      <PageHeader title="Paper checking" description="Written test papers shared out to you. Only you see a paper until it is marked." />
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <StatCard label="Waiting for you" value={waiting.length} tone="amber" icon={Hourglass} />
        <StatCard label="Checked by you" value={checked.length} tone="emerald" icon={CheckCircle2} hint={checked.length === 50 ? "Latest 50" : undefined} />
      </div>
      <Card className="mt-6">
        <CardHeader title="To check" description="Oldest first." />
        {waiting.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Test</Th>
                <Th>Student</Th>
                <Th>Pages</Th>
                <Th>Submitted</Th>
                <Th className="text-right">Paper</Th>
              </tr>
            </thead>
            <TBody>
              {waiting.map((p) => (
                <Tr key={p.id}>
                  <Td className="font-medium text-slate-900">{p.testTitle}</Td>
                  <Td>
                    {p.studentName}
                    {p.studentCode ? <p className="font-mono text-xs text-slate-500">{p.studentCode}</p> : null}
                  </Td>
                  <Td>{p.pages}</Td>
                  <Td className="whitespace-nowrap text-xs">{formatDateTime(p.submittedAt)}</Td>
                  <Td className="text-right">
                    <Link href={`${base}/${p.id}`} className="inline-flex h-8 items-center rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700">Check</Link>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="Nothing to check">New papers appear here as students submit them.</EmptyState>
        )}
      </Card>
      {checked.length ? (
        <Card className="mt-6">
          <CardHeader title="Checked" description="Newest first. You can open one to change its marks." />
          <Table>
            <thead>
              <tr>
                <Th>Test</Th>
                <Th>Student</Th>
                <Th className="text-right">Marks</Th>
                <Th>Checked</Th>
                <Th className="text-right">Paper</Th>
              </tr>
            </thead>
            <TBody>
              {checked.map((p) => (
                <Tr key={p.id}>
                  <Td className="font-medium text-slate-900">{p.testTitle}</Td>
                  <Td>{p.studentName}</Td>
                  <Td className="text-right font-semibold">{p.score !== null ? `${Number(p.score)} / ${Number(p.maxScore)}` : "—"}</Td>
                  <Td className="whitespace-nowrap text-xs">{formatDateTime(p.checkedAt)}</Td>
                  <Td className="text-right">
                    <Link href={`${base}/${p.id}`} className="text-sm font-medium text-indigo-600 hover:text-indigo-700">Open</Link>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </Card>
      ) : null}
    </>
  );
}

// One paper for its checker: the answer sheet on the left, marks on the right.
export async function CheckerPaperView({ user, attemptId, base }: { user: CurrentUser; attemptId: string; base: string }) {
  if (!uuid.safeParse(attemptId).success) notFound();
  const sitting = await getSitting(attemptId);
  // Only the checker the paper went to may open it, so a paper is never seen by two.
  if (!sitting || sitting.attempt.checkerId !== user.id || !sitting.attempt.submittedAt) notFound();
  const { attempt, test, student } = sitting;
  const [questions, files] = await Promise.all([listMockQuestions(test.id), listAttemptFiles(attempt.id)]);
  const next = attempt.checkedAt ? null : (await listPapersForChecker(user.id, "waiting", 2)).find((p) => p.id !== attempt.id);

  return (
    <>
      <Link href={base} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Paper checking
      </Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{test.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            {attempt.checkedAt ? <Badge tone="emerald">Checked</Badge> : <Badge tone="amber">To check</Badge>}
            <span className="font-medium text-slate-700">{student.name}</span>
            {student.code ? <span className="font-mono text-xs">{student.code}</span> : null}
            <span>· submitted {formatDateTime(attempt.submittedAt)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {test.paperUrl ? (
            <a href={test.paperUrl} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-indigo-600 ring-1 ring-indigo-200 hover:bg-indigo-50">
              <FileText className="size-4" aria-hidden /> Question paper
            </a>
          ) : null}
          {next ? (
            <Link href={`${base}/${next.id}`} className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">Next paper</Link>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_26rem]">
        <Card className="min-w-0">
          <CardHeader title={`Answer sheet (${files.pages.length} ${files.pages.length === 1 ? "page" : "pages"})`} />
          <AnswerPages pages={files.pages} />
        </Card>
        <div className="min-w-0 space-y-6">
          <Card className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
            <CardHeader title="Marks" description={attempt.checkedAt ? `Checked ${formatDateTime(attempt.checkedAt)}. You can still change the marks.` : "Saving shows the marks to the student."} />
            <CheckForm
              attemptId={attempt.id}
              questions={questions.map((q) => ({ id: q.id, text: q.text, marks: q.marks, explanation: q.explanation }))}
              saved={{ marks: attempt.questionMarks, feedback: attempt.feedback, remark: attempt.remark ?? "", checked: Boolean(attempt.checkedAt) }}
            />
          </Card>
        </div>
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
