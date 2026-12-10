"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { AlertTriangle, Bookmark, ChevronLeft, ChevronRight, Clock, Eraser } from "lucide-react";
import { saveMockAnswer, submitMockTest } from "../actions";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";

type Question = { id: string; text: string; options: string[]; marks: string };

const LETTERS = ["A", "B", "C", "D", "E", "F"];

function clock(ms: number) {
  const total = Math.max(Math.ceil(ms / 1000), 0);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function ExamRunner({
  attemptId,
  title,
  questions,
  initialAnswers,
  initialReview,
  remainingMs,
  negativeMarks,
}: {
  attemptId: string;
  title: string;
  questions: Question[];
  initialAnswers: Record<string, number>;
  initialReview: string[];
  remainingMs: number;
  negativeMarks: string;
}) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>(initialAnswers);
  const [review, setReview] = useState<Set<string>>(new Set(initialReview));
  const [visited, setVisited] = useState<Set<string>>(new Set([questions[0]?.id]));
  const [left, setLeft] = useState(remainingMs);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "offline">("saved");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [, startTransition] = useTransition();
  const endsAt = useRef(0);
  const submitted = useRef(false);

  // Sends the answers on screen, then loads the page again to show the result.
  function submitNow() {
    if (submitted.current) return;
    submitted.current = true;
    setSubmitting(true);
    const form = new FormData();
    form.set("attemptId", attemptId);
    form.set("answers", JSON.stringify(answers));
    startTransition(async () => {
      try {
        await submitMockTest(form);
      } finally {
        window.location.reload();
      }
    });
  }

  // Runs with the latest answers, whenever the clock reaches zero.
  const onTimeUp = useEffectEvent(() => submitNow());

  // Counts down from the server's figure, so a wrong clock on the phone doesn't matter.
  useEffect(() => {
    endsAt.current = Date.now() + remainingMs;
    const timer = setInterval(() => {
      const ms = endsAt.current - Date.now();
      setLeft(ms);
      if (ms <= 0) {
        clearInterval(timer);
        onTimeUp();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [remainingMs]);

  const question = questions[index];
  const answeredCount = Object.keys(answers).length;
  const reviewCount = review.size;

  function save(questionId: string, choice: number | null, marked: boolean) {
    setSaveState("saving");
    startTransition(async () => {
      try {
        const result = await saveMockAnswer({ attemptId, questionId, choice, review: marked });
        if (!result.ok && result.reason === "closed") {
          submitNow();
          return;
        }
        setSaveState(result.ok ? "saved" : "offline");
      } catch {
        setSaveState("offline");
      }
    });
  }

  function choose(choice: number) {
    setAnswers((a) => ({ ...a, [question.id]: choice }));
    save(question.id, choice, review.has(question.id));
  }

  function clear() {
    setAnswers((a) => {
      const next = { ...a };
      delete next[question.id];
      return next;
    });
    save(question.id, null, review.has(question.id));
  }

  function toggleReview() {
    const marked = !review.has(question.id);
    setReview((r) => {
      const next = new Set(r);
      if (marked) next.add(question.id);
      else next.delete(question.id);
      return next;
    });
    save(question.id, answers[question.id] ?? null, marked);
  }

  function go(to: number) {
    const target = Math.min(Math.max(to, 0), questions.length - 1);
    setIndex(target);
    setVisited((v) => new Set(v).add(questions[target].id));
  }

  const lowTime = left < 60_000;

  return (
    <div className="space-y-4">
      {/* Exam header with the clock, kept in view while scrolling. */}
      <div className="sticky top-16 z-30 -mx-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">{title}</p>
          <p className="text-xs text-slate-500">
            {answeredCount} of {questions.length} answered
            {saveState === "saving" ? " · saving..." : saveState === "offline" ? " · not saved, check your internet" : " · saved"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-lg font-bold tabular-nums",
              lowTime ? "animate-pulse bg-red-50 text-red-700 ring-1 ring-red-200" : "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100",
            )}
            aria-live="polite"
          >
            <Clock className="size-4" aria-hidden /> {clock(left)}
          </span>
          <Button type="button" variant="accent" onClick={() => setConfirming(true)} disabled={submitting}>{submitting ? "Submitting..." : "Submit test"}</Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <section className="min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/80 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500">
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-indigo-700">Question {index + 1} of {questions.length}</span>
            <span>
              +{Number(question.marks)} {Number(question.marks) === 1 ? "mark" : "marks"}
              {Number(negativeMarks) > 0 ? ` · −${Number(negativeMarks)} if wrong` : ""}
            </span>
          </div>
          <p className="mt-4 whitespace-pre-line text-base font-medium leading-relaxed text-slate-900 sm:text-lg">{question.text}</p>

          <div className="mt-6 space-y-3" role="radiogroup" aria-label={`Answer for question ${index + 1}`}>
            {question.options.map((option, i) => {
              const chosen = answers[question.id] === i;
              return (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={chosen}
                  onClick={() => choose(i)}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-xl px-4 py-3 text-left text-sm ring-1 transition",
                    chosen ? "bg-indigo-50 ring-2 ring-indigo-500" : "bg-white ring-slate-200 hover:bg-slate-50 hover:ring-slate-300",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold",
                      chosen ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600",
                    )}
                  >
                    {LETTERS[i]}
                  </span>
                  <span className="pt-0.5 whitespace-pre-line text-slate-800">{option}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-5">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={toggleReview}>
                <Bookmark className={cn("size-4", review.has(question.id) ? "fill-violet-500 text-violet-500" : "")} aria-hidden />
                {review.has(question.id) ? "Unmark review" : "Mark for review"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={clear} disabled={answers[question.id] === undefined}>
                <Eraser className="size-4" aria-hidden /> Clear answer
              </Button>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => go(index - 1)} disabled={index === 0}>
                <ChevronLeft className="size-4" aria-hidden /> Previous
              </Button>
              <Button type="button" size="sm" onClick={() => go(index + 1)} disabled={index === questions.length - 1}>
                Next <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        </section>

        <aside className="h-fit rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/80 lg:sticky lg:top-36">
          <p className="text-sm font-semibold text-slate-900">Questions</p>
          <div className="mt-3 grid grid-cols-8 gap-2 sm:grid-cols-10 lg:grid-cols-5">
            {questions.map((q, i) => {
              const answered = answers[q.id] !== undefined;
              const marked = review.has(q.id);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => go(i)}
                  aria-label={`Question ${i + 1}${answered ? ", answered" : ""}${marked ? ", marked for review" : ""}`}
                  className={cn(
                    "relative grid aspect-square place-items-center rounded-lg text-xs font-bold ring-1 transition",
                    marked
                      ? "bg-violet-500 text-white ring-violet-500"
                      : answered
                        ? "bg-emerald-500 text-white ring-emerald-500"
                        : visited.has(q.id)
                          ? "bg-red-50 text-red-700 ring-red-200"
                          : "bg-slate-50 text-slate-600 ring-slate-200",
                    i === index && "outline-2 outline-offset-2 outline-indigo-600",
                  )}
                >
                  {i + 1}
                  {marked && answered ? <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-emerald-400 ring-2 ring-white" /> : null}
                </button>
              );
            })}
          </div>
          <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
            <li className="flex items-center gap-2"><span className="size-3 rounded bg-emerald-500" /> Answered</li>
            <li className="flex items-center gap-2"><span className="size-3 rounded bg-violet-500" /> Marked for review</li>
            <li className="flex items-center gap-2"><span className="size-3 rounded bg-red-50 ring-1 ring-red-200" /> Seen, not answered</li>
            <li className="flex items-center gap-2"><span className="size-3 rounded bg-slate-50 ring-1 ring-slate-200" /> Not seen yet</li>
          </ul>
        </aside>
      </div>

      {confirming ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Submit the test">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">Submit the test?</h2>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-emerald-50 p-3"><dt className="text-xs text-emerald-700">Answered</dt><dd className="text-xl font-bold text-emerald-700">{answeredCount}</dd></div>
              <div className="rounded-xl bg-slate-50 p-3"><dt className="text-xs text-slate-600">Left</dt><dd className="text-xl font-bold text-slate-700">{questions.length - answeredCount}</dd></div>
              <div className="rounded-xl bg-violet-50 p-3"><dt className="text-xs text-violet-700">For review</dt><dd className="text-xl font-bold text-violet-700">{reviewCount}</dd></div>
            </dl>
            {questions.length - answeredCount ? (
              <p className="mt-4 flex items-start gap-2 text-sm text-amber-700">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> Unanswered questions get no marks. You can&apos;t change answers after submitting.
              </p>
            ) : null}
            <div className="mt-6 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>Keep going</Button>
              <Button type="button" variant="accent" onClick={submitNow} disabled={submitting}>{submitting ? "Submitting..." : "Submit"}</Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
