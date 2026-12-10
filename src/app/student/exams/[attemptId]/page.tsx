import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, ChevronLeft, CircleMinus, FileText, Hourglass, Medal, XCircle } from "lucide-react";
import { z } from "zod";
import { attemptRank, getStudentAttempt, listAttemptFiles, listMockQuestions, type MockAttempt, type MockQuestion, type MockTest } from "@/lib/data/mock-tests";
import { formatDateTime } from "@/lib/format";
import { requireOnboardedStudent } from "@/lib/domain/student";
import { cn } from "@/lib/cn";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { PageSkeleton } from "@/components/ui/misc";
import { WebcamWatcher } from "@/components/exam/webcam";
import { ExamRunner } from "./exam-runner";
import { WrittenRunner } from "./written-runner";

export const metadata: Metadata = { title: "Mock test" };

const LETTERS = ["A", "B", "C", "D", "E", "F"];

export default function AttemptPage(props: PageProps<"/student/exams/[attemptId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Attempt params={props.params} />
    </Suspense>
  );
}

async function Attempt({ params }: { params: PageProps<"/student/exams/[attemptId]">["params"] }) {
  const { student } = await requireOnboardedStudent();
  const { attemptId } = await params;
  if (!z.uuid().safeParse(attemptId).success) notFound();
  const found = await getStudentAttempt(student.id, attemptId);
  if (!found) notFound();
  const { attempt, test, remainingMs, closesInMs } = found;
  const written = test.kind === "written";

  const all = await listMockQuestions(test.id);
  const byId = new Map(all.map((q) => [q.id, q]));
  const questions = attempt.questionOrder.map((id) => byId.get(id)).filter((q) => q !== undefined);

  if (!attempt.submittedAt) {
    const files = written ? await listAttemptFiles(attempt.id) : null;
    return (
      <>
        {written ? (
          <WrittenRunner
            attemptId={attempt.id}
            title={test.title}
            instructions={test.instructions}
            questions={questions.map((q) => ({ id: q.id, text: q.text, marks: q.marks }))}
            paperUrl={test.paperUrl}
            initialPages={(files?.pages ?? []).map((p) => ({ id: p.id, url: p.url, isPdf: p.isPdf }))}
            remainingMs={remainingMs}
            closesInMs={closesInMs}
          />
        ) : (
          // Only the question and its choices go to the browser, never the right answer.
          <ExamRunner
            attemptId={attempt.id}
            title={test.title}
            questions={questions.map((q) => ({ id: q.id, text: q.text, options: q.options, marks: q.marks }))}
            initialAnswers={attempt.answers}
            initialReview={attempt.review}
            remainingMs={remainingMs}
            negativeMarks={test.negativeMarks}
          />
        )}
        {test.webcam ? <WebcamWatcher attemptId={attempt.id} /> : null}
      </>
    );
  }

  return (
    <>
      <Link href="/student/exams" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Mock tests
      </Link>
      {written ? <WrittenResult attempt={attempt} test={test} questions={questions} /> : <ChoiceResult attempt={attempt} test={test} questions={questions} />}
    </>
  );
}

async function ResultBanner({ attempt, test }: { attempt: MockAttempt; test: MockTest }) {
  const rank = await attemptRank(test.id, attempt.score);
  const percent = Number(attempt.maxScore) ? Math.round((Number(attempt.score) / Number(attempt.maxScore)) * 100) : 0;
  return (
    <section className="relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-navy-800 via-indigo-700 to-indigo-500 p-6 text-white shadow-lg sm:p-8">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-white/10" />
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-200">Result</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{test.title}</h1>
      <div className="mt-5 flex flex-wrap items-end gap-6">
        <p className="text-5xl font-extrabold tracking-tight">
          {Number(attempt.score)}
          <span className="text-2xl font-semibold text-indigo-200"> / {Number(attempt.maxScore)}</span>
        </p>
        <p className="pb-1 text-lg font-semibold text-accent-200">{percent}%</p>
        {rank ? (
          <p className="flex items-center gap-1.5 pb-1 text-sm text-indigo-100">
            <Medal className="size-4 text-accent-300" aria-hidden /> Rank {rank.rank} of {rank.of}
          </p>
        ) : null}
      </div>
      <p className="mt-2 text-xs text-indigo-200">
        Submitted {formatDateTime(attempt.submittedAt)}
        {test.kind === "written" && attempt.checkedAt ? ` · checked ${formatDateTime(attempt.checkedAt)}` : ""}
      </p>
    </section>
  );
}

function ChoiceResult({ attempt, test, questions }: { attempt: MockAttempt; test: MockTest; questions: MockQuestion[] }) {
  const skipped = questions.length - (attempt.correct ?? 0) - (attempt.wrong ?? 0);
  return (
    <>
      <ResultBanner attempt={attempt} test={test} />
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <StatCard label="Correct" value={attempt.correct ?? 0} tone="emerald" icon={CheckCircle2} />
        <StatCard label="Wrong" value={attempt.wrong ?? 0} tone="red" icon={XCircle} />
        <StatCard label="Skipped" value={skipped} tone="slate" icon={CircleMinus} />
      </div>

      {test.showAnswers ? (
        <Card className="mt-6">
          <CardHeader title="Answers" description="Your choice, the right answer and the explanation for each question." />
          <ol className="divide-y divide-slate-100">
            {questions.map((q, i) => {
              const chosen = attempt.answers[q.id];
              const right = chosen === q.correctIndex;
              return (
                <li key={q.id} className="px-5 py-5">
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold text-white",
                        chosen === undefined ? "bg-slate-400" : right ? "bg-emerald-500" : "bg-red-500",
                      )}
                    >
                      {i + 1}
                    </span>
                    <p className="whitespace-pre-line pt-0.5 text-sm font-medium text-slate-900">{q.text}</p>
                  </div>
                  <ul className="mt-3 space-y-1.5 pl-10">
                    {q.options.map((option, j) => (
                      <li
                        key={j}
                        className={cn(
                          "flex items-start gap-2 rounded-lg px-3 py-2 text-sm",
                          j === q.correctIndex ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" : j === chosen ? "bg-red-50 text-red-800 ring-1 ring-red-200" : "text-slate-600",
                        )}
                      >
                        <span className="font-bold">{LETTERS[j]}.</span>
                        <span className="whitespace-pre-line">{option}</span>
                        {j === q.correctIndex ? <span className="ml-auto shrink-0 text-xs font-semibold">Right answer</span> : j === chosen ? <span className="ml-auto shrink-0 text-xs font-semibold">Your answer</span> : null}
                      </li>
                    ))}
                  </ul>
                  {chosen === undefined ? <p className="mt-2 pl-10 text-xs text-slate-500">You skipped this one.</p> : null}
                  {q.explanation ? <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 pl-10 text-sm text-slate-600 ring-1 ring-slate-200">{q.explanation}</p> : null}
                </li>
              );
            })}
          </ol>
        </Card>
      ) : (
        <p className="mt-6 text-sm text-slate-500">The centre will go through the answers in class.</p>
      )}
    </>
  );
}

async function WrittenResult({ attempt, test, questions }: { attempt: MockAttempt; test: MockTest; questions: MockQuestion[] }) {
  const files = await listAttemptFiles(attempt.id);
  const pagesCard = files.pages.length ? (
    <Card className="mt-6">
      <CardHeader title={`Your answer sheet (${files.pages.length} ${files.pages.length === 1 ? "page" : "pages"})`} />
      <ol className="grid grid-cols-3 gap-3 p-5 sm:grid-cols-4 lg:grid-cols-6">
        {files.pages.map((p, i) => (
          <li key={p.id}>
            <a href={p.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg bg-slate-50 ring-1 ring-slate-200">
              {p.isPdf ? (
                <span className="grid aspect-[3/4] place-items-center text-slate-500"><FileText className="size-7" aria-hidden /></span>
              ) : (
                <Image src={p.url} alt={`Page ${i + 1}`} width={300} height={400} unoptimized className="aspect-[3/4] w-full object-cover" />
              )}
            </a>
            <p className="mt-1 text-center text-xs text-slate-500">Page {i + 1}</p>
          </li>
        ))}
      </ol>
    </Card>
  ) : null;

  if (!attempt.checkedAt) {
    return (
      <>
        <section className="mb-6 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200/80 sm:p-8">
          <span className="grid size-12 place-items-center rounded-2xl bg-sky-50 text-sky-600 ring-1 ring-sky-100">
            <Hourglass className="size-6" aria-hidden />
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">{test.title}</h1>
          <p className="mt-1 text-slate-600">Your answer sheet is submitted and waiting to be checked. Your marks will show here once it is done.</p>
          <p className="mt-2 text-xs text-slate-500">Submitted {formatDateTime(attempt.submittedAt)}</p>
        </section>
        {pagesCard}
      </>
    );
  }

  return (
    <>
      <ResultBanner attempt={attempt} test={test} />
      {attempt.remark ? (
        <p className="mb-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <span className="font-semibold">Checker&apos;s remark:</span> {attempt.remark}
        </p>
      ) : null}
      {files.pages.length ? (
        <Card>
          <CardHeader title="Marks for each question" />
          <ol className="divide-y divide-slate-100">
            {questions.map((q, i) => (
              <li key={q.id} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-sm font-medium text-slate-900">
                    <span className="mr-1.5 text-indigo-600">Q{i + 1}.</span>
                    <span className="whitespace-pre-line">{q.text}</span>
                  </p>
                  <span className="shrink-0 rounded-lg bg-indigo-50 px-2.5 py-1 text-sm font-bold text-indigo-700">
                    {attempt.questionMarks[q.id] ?? 0} / {Number(q.marks)}
                  </span>
                </div>
                {attempt.feedback[q.id] ? <p className="mt-2 text-sm text-slate-600">Note: {attempt.feedback[q.id]}</p> : null}
                {test.showAnswers && q.explanation ? (
                  <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 ring-1 ring-slate-200">
                    <span className="font-semibold text-slate-700">Model answer: </span>
                    {q.explanation}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </Card>
      ) : null}
      {pagesCard}
    </>
  );
}
