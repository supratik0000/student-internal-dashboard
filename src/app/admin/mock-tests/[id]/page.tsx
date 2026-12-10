import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BarChart3, Camera, ChevronLeft, FileText, Hourglass, Trophy, Users } from "lucide-react";
import { branchScope } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { closeExpiredSittings, getMockTest, listMockQuestions, listMockResults, toLocalInput, windowState } from "@/lib/data/mock-tests";
import { formatDateTime } from "@/lib/format";
import { uuid } from "@/lib/validation";
import { cn } from "@/lib/cn";
import { ActionButton } from "@/app/admin/courses/action-button";
import { deleteMockQuestion, deleteMockTest, removeQuestionPaper, setMockPublished } from "../actions";
import { ImportQuestionsForm, MockTestForm, QuestionForm, QuestionPaperForm, WrittenQuestionForm } from "../forms";
import { mockTargets } from "../targets";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { EmptyState, PageSkeleton } from "@/components/ui/misc";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";

export const metadata: Metadata = { title: "Mock test" };

const LETTERS = ["A", "B", "C", "D", "E", "F"];
const summaryLink = "cursor-pointer text-sm font-medium text-indigo-600 hover:text-indigo-700";

export default function MockTestAdminPage(props: PageProps<"/admin/mock-tests/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MockTest params={props.params} />
    </Suspense>
  );
}

function minutesBetween(from: Date, to: Date | null) {
  return to ? Math.max(Math.round((to.getTime() - from.getTime()) / 60000), 0) : null;
}

type Result = Awaited<ReturnType<typeof listMockResults>>[number];

// Where one student's written paper stands.
function paperStatus(r: Result) {
  if (!r.submittedAt) return <Badge tone="amber">Writing now</Badge>;
  if (!r.pages) return <Badge tone="red">No paper</Badge>;
  if (!r.checkedAt) return r.checkerName ? <Badge tone="sky">With {r.checkerName}</Badge> : <Badge tone="red">No checker</Badge>;
  return <Badge tone="emerald">Checked{r.checkerName ? ` by ${r.checkerName}` : ""}</Badge>;
}

async function MockTest({ params }: { params: PageProps<"/admin/mock-tests/[id]">["params"] }) {
  const user = await requireUser(ADMIN_ROLES);
  const canEdit = user.role === "super_admin";
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  // Sittings whose time ran out while the student was away are closed first.
  await closeExpiredSittings(id);
  const [test, questions, results, targets] = await Promise.all([
    getMockTest(id),
    listMockQuestions(id),
    listMockResults(id, branchScope(user)),
    canEdit ? mockTargets() : [],
  ]);
  if (!test) notFound();

  const written = test.kind === "written";
  const state = windowState(test);
  const locked = results.length > 0;
  const scored = results.filter((r) => r.submittedAt && r.score !== null);
  const average = scored.length ? scored.reduce((a, r) => a + Number(r.score), 0) / scored.length : null;
  const top = scored[0];
  const totalMarks = questions.reduce((a, q) => a + Number(q.marks), 0);
  const submitted = results.filter((r) => r.submittedAt);
  const waiting = submitted.filter((r) => r.pages && !r.checkedAt).length;

  return (
    <>
      <Link href="/admin/mock-tests" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Mock tests
      </Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{test.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            {test.isPublished ? (state === "closed" ? <Badge>Closed</Badge> : state === "upcoming" ? <Badge tone="amber">Opens later</Badge> : <Badge tone="emerald">Open</Badge>) : <Badge>Draft</Badge>}
            <Badge tone={written ? "violet" : "indigo"}>{written ? "Written" : "Multiple choice"}</Badge>
            {test.webcam ? (
              <Badge tone="sky">
                <Camera className="mr-1 inline size-3" aria-hidden />Webcam
              </Badge>
            ) : null}
            <span>{test.batchName ?? test.courseName ?? "All students"}</span>
            <span>
              · {questions.length} questions · {totalMarks} marks · {test.durationMinutes} min{written ? ` + ${test.uploadMinutes} min to upload` : ""}
            </span>
          </p>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            {test.isPublished ? (
              <ActionButton action={setMockPublished} fields={{ id: test.id, publish: "no" }} confirmText="Unpublish? Students won't see it, and anyone in the middle of it can't continue.">Unpublish</ActionButton>
            ) : (
              <ActionButton action={setMockPublished} fields={{ id: test.id, publish: "yes" }} variant="primary">Publish to students</ActionButton>
            )}
            <ActionButton action={deleteMockTest} fields={{ id: test.id }} variant="danger" confirmText={`Delete "${test.title}" with its questions, every student's result${written ? ", answer sheets" : ""}${test.webcam ? " and webcam photos" : ""}?`}>Delete</ActionButton>
          </div>
        ) : null}
      </div>

      <div className={cn("grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2", written ? "lg:grid-cols-4" : "sm:grid-cols-3")}>
        <StatCard label="Submitted" value={submitted.length} tone="indigo" icon={Users} hint={results.length > submitted.length ? `${results.length - submitted.length} still taking it` : undefined} />
        {written ? <StatCard label="Waiting to be checked" value={waiting} tone="sky" icon={Hourglass} /> : null}
        <StatCard label="Average score" value={average === null ? "—" : `${average.toFixed(1)} / ${totalMarks}`} tone="amber" icon={BarChart3} hint={written ? "Checked papers only" : undefined} />
        <StatCard label="Top score" value={top ? `${Number(top.score)}` : "—"} tone="emerald" icon={Trophy} hint={top?.name} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card>
            <CardHeader
              title={`Questions (${questions.length})`}
              description={locked ? "Students have taken this test, so the questions are locked." : written ? "Shown to students in this order. Checkers mark each one." : "Shown to students in this order unless shuffling is on."}
            />
            {questions.length ? (
              <ol className="divide-y divide-slate-100">
                {questions.map((q, i) => (
                  <li key={q.id} className="px-5 py-4">
                    <div className="flex items-start gap-3">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-indigo-50 text-xs font-bold text-indigo-700">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="whitespace-pre-line text-sm font-medium text-slate-900">{q.text}</p>
                        {written ? null : (
                          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                            {q.options.map((o, j) => (
                              <li key={j} className={cn("rounded-lg px-2.5 py-1 text-xs", j === q.correctIndex ? "bg-emerald-50 font-semibold text-emerald-800 ring-1 ring-emerald-200" : "text-slate-600")}>
                                {LETTERS[j]}. {o}
                              </li>
                            ))}
                          </ul>
                        )}
                        <p className="mt-1.5 whitespace-pre-line text-xs text-slate-500">
                          {Number(q.marks)} {Number(q.marks) === 1 ? "mark" : "marks"}
                          {q.explanation ? (written ? ` · Model answer: ${q.explanation}` : ` · ${q.explanation}`) : ""}
                        </p>
                        {canEdit && !locked ? (
                          <div className="mt-2 flex flex-wrap items-start gap-4">
                            <details className="min-w-0 flex-1">
                              <summary className={summaryLink}>Edit</summary>
                              {written ? (
                                <WrittenQuestionForm testId={test.id} question={{ id: q.id, text: q.text, marks: q.marks, explanation: q.explanation }} />
                              ) : (
                                <QuestionForm testId={test.id} question={{ id: q.id, text: q.text, options: q.options, correctIndex: q.correctIndex ?? 0, marks: q.marks, explanation: q.explanation }} />
                              )}
                            </details>
                            <ActionButton action={deleteMockQuestion} fields={{ testId: test.id, questionId: q.id }} variant="ghost" confirmText="Delete this question?">Delete</ActionButton>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState title="No questions yet">{canEdit ? (written ? "Add each question below with its marks." : "Add them one by one below, or upload them from Excel.") : null}</EmptyState>
            )}
          </Card>

          {written ? (
            <Card>
              <CardHeader
                title="Question paper"
                description="Optional: a PDF or photo of the paper, for diagrams or a paper you already have."
                action={test.paperUrl ? <a href={test.paperUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700"><FileText className="size-4" aria-hidden /> Open paper</a> : null}
              />
              {canEdit && !locked ? (
                <>
                  {test.paperUrl ? (
                    <div className="px-5 pt-4">
                      <ActionButton action={removeQuestionPaper} fields={{ testId: test.id }} variant="ghost" confirmText="Remove the question paper file?">Remove paper</ActionButton>
                    </div>
                  ) : null}
                  <QuestionPaperForm testId={test.id} hasPaper={Boolean(test.paperUrl)} />
                </>
              ) : test.paperUrl ? null : (
                <p className="px-5 py-4 text-sm text-slate-500">No paper file. Students see the questions above.</p>
              )}
            </Card>
          ) : null}

          {canEdit && !locked ? (
            <>
              <Card>
                <CardHeader title="Add a question" />
                {written ? <WrittenQuestionForm testId={test.id} /> : <QuestionForm testId={test.id} />}
              </Card>
              {written ? null : (
                <Card>
                  <CardHeader
                    title="Add questions from Excel"
                    action={<a href="/admin/data/template/mock-questions" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">Download template</a>}
                  />
                  <ImportQuestionsForm testId={test.id} />
                </Card>
              )}
            </>
          ) : null}
        </div>

        <div className="min-w-0 space-y-6">
          {canEdit ? (
            <Card>
              <CardHeader title="Settings" />
              <MockTestForm
                targets={targets}
                test={{
                  id: test.id,
                  title: test.title,
                  kind: test.kind,
                  instructions: test.instructions ?? "",
                  target: test.batchId ? `batch:${test.batchId}` : test.courseId ? `course:${test.courseId}` : "all",
                  durationMinutes: test.durationMinutes,
                  opensAt: toLocalInput(test.opensAt),
                  closesAt: toLocalInput(test.closesAt),
                  negativeMarks: String(Number(test.negativeMarks)),
                  uploadMinutes: test.uploadMinutes,
                  shuffle: test.shuffle,
                  showAnswers: test.showAnswers,
                  webcam: test.webcam,
                }}
              />
            </Card>
          ) : null}
          {written ? (
            <Card className="p-5 text-sm text-slate-600">
              <p className="font-semibold text-slate-900">How papers are checked</p>
              <p className="mt-1">
                Each submitted paper goes to one checker: the admin or batch teacher with the fewest papers waiting. Only that person sees it until it is marked. Open a student below to move a waiting paper to someone else.
              </p>
            </Card>
          ) : null}
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader title="Results" description={user.role === "branch_admin" ? "Students of your branch, best score first." : "Best score first."} />
        {results.length ? (
          <Table>
            <thead>
              <tr>
                <Th className="w-12">#</Th>
                <Th>Student</Th>
                {written ? <Th>Paper</Th> : null}
                <Th className="text-right">Score</Th>
                {written ? null : (
                  <>
                    <Th className="text-right">Right</Th>
                    <Th className="text-right">Wrong</Th>
                  </>
                )}
                <Th>Time taken</Th>
                <Th>Submitted</Th>
                {test.webcam ? <Th>Camera</Th> : null}
                <Th className="text-right">Details</Th>
              </tr>
            </thead>
            <TBody>
              {results.map((r, i) => (
                <Tr key={r.id}>
                  <Td className="font-semibold text-slate-900">{r.submittedAt && r.score !== null ? i + 1 : "—"}</Td>
                  <Td>
                    <Link href={`/admin/students/${r.studentId}`} className="font-medium text-slate-900 hover:text-indigo-600">{r.name}</Link>
                    {r.studentCode ? <p className="font-mono text-xs text-slate-500">{r.studentCode}</p> : null}
                  </Td>
                  {written ? (
                    <Td>
                      {paperStatus(r)}
                      {r.pages ? <p className="mt-0.5 text-xs text-slate-500">{r.pages} {r.pages === 1 ? "page" : "pages"}</p> : null}
                    </Td>
                  ) : null}
                  <Td className="text-right font-semibold">{r.score !== null ? `${Number(r.score)} / ${Number(r.maxScore)}` : "—"}</Td>
                  {written ? null : (
                    <>
                      <Td className="text-right text-emerald-700">{r.correct ?? "—"}</Td>
                      <Td className="text-right text-red-700">{r.wrong ?? "—"}</Td>
                    </>
                  )}
                  <Td className="whitespace-nowrap">{r.submittedAt ? `${minutesBetween(r.startedAt, r.submittedAt)} min` : "Taking it now"}</Td>
                  <Td className="whitespace-nowrap text-xs">{r.submittedAt ? formatDateTime(r.submittedAt) : "—"}</Td>
                  {test.webcam ? (
                    <Td className="whitespace-nowrap text-xs">
                      {r.shots} {r.shots === 1 ? "photo" : "photos"}
                      {r.cameraOff ? <span className="ml-1 font-semibold text-red-700">· off {r.cameraOff}×</span> : null}
                    </Td>
                  ) : null}
                  <Td className="text-right">
                    <Link href={`/admin/mock-tests/${test.id}/sittings/${r.id}`} className="text-sm font-medium text-indigo-600 hover:text-indigo-700">View</Link>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No one has taken it yet" />
        )}
      </Card>
    </>
  );
}
