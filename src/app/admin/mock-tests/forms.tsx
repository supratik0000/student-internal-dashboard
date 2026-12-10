"use client";

import { useActionState, useId, useState } from "react";
import { createMockTest, importMockQuestions, moveTestPaper, saveMockQuestion, updateMockTest, uploadQuestionPaper } from "./actions";
import { filler } from "@/app/admin/courses/form-helpers";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";

export type TargetOption = { value: string; label: string; group: string };

export type MockTestValues = {
  id: string;
  title: string;
  kind: "mcq" | "written";
  instructions: string;
  target: string;
  durationMinutes: number;
  opensAt: string;
  closesAt: string;
  negativeMarks: string;
  uploadMinutes: number;
  shuffle: boolean;
  showAnswers: boolean;
  webcam: boolean;
};

export function MockTestForm({ test, targets }: { test?: MockTestValues; targets: TargetOption[] }) {
  const [state, action] = useActionState(test ? updateMockTest : createMockTest, null);
  const e = state?.errors;
  const val = filler(state, test);
  const id = useId();
  const groups = [...new Set(targets.map((t) => t.group))];
  // A failed save sends back only ticked boxes, so an unticked one reads as off.
  const ticked = (key: "shuffle" | "showAnswers" | "webcam", fallback: boolean) => (state?.values ? state.values[key] === "on" : (test?.[key] ?? fallback));
  const [kind, setKind] = useState(val("kind", "mcq"));
  const written = kind === "written";

  return (
    <form action={action} className="@container space-y-4 p-5">
      <FormMessage state={state} />
      {test ? <input type="hidden" name="id" value={test.id} /> : null}
      <div className="grid gap-4 @md:grid-cols-2">
        <Field label="Title" htmlFor={`${id}-title`} error={e?.title} className="@md:col-span-2">
          <Input id={`${id}-title`} name="title" defaultValue={val("title")} placeholder="e.g. Aptitude Practice Test 1" maxLength={150} required />
        </Field>
        <Field
          label="Type of test"
          htmlFor={`${id}-kind`}
          error={e?.kind}
          className="@md:col-span-2"
          hint={written ? "Students write on paper, then upload photos of their answer sheets. A checker marks each paper." : "Students pick answers in the app, and it marks them at once."}
        >
          <Select id={`${id}-kind`} name="kind" value={kind} onChange={(ev) => setKind(ev.target.value)}>
            <option value="mcq">Multiple choice</option>
            <option value="written">Written answers (long answer)</option>
          </Select>
        </Field>
        <Field label="Who takes it" htmlFor={`${id}-target`} error={e?.target}>
          <Select id={`${id}-target`} name="target" defaultValue={val("target", "all")}>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {targets.filter((t) => t.group === g).map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </optgroup>
            ))}
          </Select>
        </Field>
        <Field label={written ? "Writing time (minutes)" : "Time allowed (minutes)"} htmlFor={`${id}-duration`} error={e?.durationMinutes}>
          <Input id={`${id}-duration`} name="durationMinutes" type="number" min={1} max={600} defaultValue={val("durationMinutes", "30")} required />
        </Field>
        <Field label="Opens (optional)" htmlFor={`${id}-opens`} error={e?.opensAt} hint="Blank means open as soon as it is published.">
          <Input id={`${id}-opens`} name="opensAt" type="datetime-local" defaultValue={val("opensAt")} />
        </Field>
        <Field
          label="Closes (optional)"
          htmlFor={`${id}-closes`}
          error={e?.closesAt}
          hint={written ? "No one can start after this, and writing ends here. The upload time still follows." : "No one can start after this, and sittings end here."}
        >
          <Input id={`${id}-closes`} name="closesAt" type="datetime-local" defaultValue={val("closesAt")} />
        </Field>
        {written ? (
          <Field label="Upload time (minutes)" htmlFor={`${id}-upload`} error={e?.uploadMinutes} hint="Extra time after writing to photograph and upload the answer sheets.">
            <Input id={`${id}-upload`} name="uploadMinutes" type="number" min={5} max={120} defaultValue={val("uploadMinutes", "15")} required />
          </Field>
        ) : (
          <Field label="Marks off for a wrong answer" htmlFor={`${id}-negative`} error={e?.negativeMarks} hint="0 for no negative marking. Skipped questions lose nothing.">
            <Input id={`${id}-negative`} name="negativeMarks" type="number" step="0.25" min={0} max={10} defaultValue={val("negativeMarks", "0")} />
          </Field>
        )}
        <div className="space-y-2 @md:pt-6">
          {written ? null : (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" name="shuffle" defaultChecked={ticked("shuffle", false)} className="size-4 rounded border-slate-300" /> Shuffle question order for each student
            </label>
          )}
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" name="showAnswers" defaultChecked={ticked("showAnswers", true)} className="size-4 rounded border-slate-300" />
            {written ? "Show model answers once the paper is checked" : "Show right answers after submitting"}
          </label>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 @md:col-span-2">
          <label className="flex items-start gap-2 text-sm font-medium text-slate-800">
            <input type="checkbox" name="webcam" defaultChecked={ticked("webcam", false)} className="mt-0.5 size-4 rounded border-slate-300" />
            <span>
              Webcam check
              <span className="mt-0.5 block text-xs font-normal text-slate-500">
                Students must turn on their camera to start. It takes a photo about every minute, and notes when the camera goes off. Admins and the checker can see the photos. Works only when the app opens over https.
              </span>
            </span>
          </label>
        </div>
        <Field label="Instructions (optional)" htmlFor={`${id}-instructions`} error={e?.instructions} className="@md:col-span-2">
          <Textarea id={`${id}-instructions`} name="instructions" defaultValue={val("instructions")} maxLength={2000} placeholder="Read each question carefully..." />
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton size="sm">{test ? "Save settings" : "Create test"}</SubmitButton>
      </div>
    </form>
  );
}

export type QuestionValues = {
  id: string;
  text: string;
  options: string[];
  correctIndex: number;
  marks: string;
  explanation: string | null;
};

const LETTERS = ["A", "B", "C", "D", "E", "F"];

export function QuestionForm({ testId, question }: { testId: string; question?: QuestionValues }) {
  const [state, action] = useActionState(saveMockQuestion, null);
  const ref = useResetOnSuccess(question ? null : state);
  const e = state?.errors;
  const id = useId();
  const saved = question
    ? {
        text: question.text,
        correct: LETTERS[question.correctIndex],
        marks: String(Number(question.marks)),
        explanation: question.explanation ?? "",
        ...Object.fromEntries(LETTERS.map((l, i) => [`option${l}`, question.options[i] ?? ""])),
      }
    : null;
  const val = filler(state, saved);

  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      <FormMessage state={state} />
      <input type="hidden" name="testId" value={testId} />
      {question ? <input type="hidden" name="questionId" value={question.id} /> : null}
      <Field label="Question" htmlFor={`${id}-text`} error={e?.text}>
        <Textarea id={`${id}-text`} name="text" defaultValue={val("text")} maxLength={4000} required />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        {LETTERS.map((l, i) => (
          <Field key={l} label={`Option ${l}${i < 2 ? "" : " (optional)"}`} htmlFor={`${id}-o${l}`} error={i === 0 ? e?.optionA : undefined}>
            <Input id={`${id}-o${l}`} name={`option${l}`} defaultValue={val(`option${l}`)} maxLength={1000} required={i < 2} />
          </Field>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Right answer" htmlFor={`${id}-correct`} error={e?.correct}>
          <Select id={`${id}-correct`} name="correct" defaultValue={val("correct", "A")}>
            {LETTERS.map((l) => (
              <option key={l} value={l}>Option {l}</option>
            ))}
          </Select>
        </Field>
        <Field label="Marks" htmlFor={`${id}-marks`} error={e?.marks}>
          <Input id={`${id}-marks`} name="marks" type="number" step="0.25" min={0.25} max={100} defaultValue={val("marks", "1")} required />
        </Field>
      </div>
      <Field label="Explanation (optional)" htmlFor={`${id}-explanation`} error={e?.explanation} hint="Shown after submitting, if the test allows it.">
        <Textarea id={`${id}-explanation`} name="explanation" defaultValue={val("explanation")} maxLength={2000} />
      </Field>
      <div className="flex justify-end">
        <SubmitButton size="sm">{question ? "Save question" : "Add question"}</SubmitButton>
      </div>
    </form>
  );
}

export function ImportQuestionsForm({ testId }: { testId: string }) {
  const [state, action] = useActionState(importMockQuestions, null);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      <FormMessage state={state} />
      <input type="hidden" name="testId" value={testId} />
      <Field label="Filled-in template (.xlsx)" htmlFor="mock-file" error={state?.errors?.file}>
        <Input id="mock-file" name="file" type="file" accept=".xlsx" required className="h-auto py-2" />
      </Field>
      <div className="flex justify-end">
        <SubmitButton size="sm" pendingText="Adding...">Add questions from file</SubmitButton>
      </div>
    </form>
  );
}

export type WrittenQuestionValues = { id: string; text: string; marks: string; explanation: string | null };

export function WrittenQuestionForm({ testId, question }: { testId: string; question?: WrittenQuestionValues }) {
  const [state, action] = useActionState(saveMockQuestion, null);
  const ref = useResetOnSuccess(question ? null : state);
  const e = state?.errors;
  const id = useId();
  const val = filler(state, question ? { text: question.text, marks: String(Number(question.marks)), explanation: question.explanation ?? "" } : null);

  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      <FormMessage state={state} />
      <input type="hidden" name="testId" value={testId} />
      {question ? <input type="hidden" name="questionId" value={question.id} /> : null}
      <Field label="Question" htmlFor={`${id}-text`} error={e?.text}>
        <Textarea id={`${id}-text`} name="text" defaultValue={val("text")} maxLength={4000} required placeholder="e.g. Explain method overloading in Java with an example." />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Marks" htmlFor={`${id}-marks`} error={e?.marks}>
          <Input id={`${id}-marks`} name="marks" type="number" step="0.5" min={0.5} max={100} defaultValue={val("marks", "5")} required />
        </Field>
      </div>
      <Field label="Model answer or marking guide (optional)" htmlFor={`${id}-explanation`} error={e?.explanation} hint="The checker sees this while marking. Students see it after checking, if the test allows it.">
        <Textarea id={`${id}-explanation`} name="explanation" defaultValue={val("explanation")} maxLength={4000} />
      </Field>
      <div className="flex justify-end">
        <SubmitButton size="sm">{question ? "Save question" : "Add question"}</SubmitButton>
      </div>
    </form>
  );
}

export function QuestionPaperForm({ testId, hasPaper }: { testId: string; hasPaper: boolean }) {
  const [state, action] = useActionState(uploadQuestionPaper, null);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      <FormMessage state={state} />
      <input type="hidden" name="testId" value={testId} />
      <Field label={hasPaper ? "Replace the question paper" : "Question paper (PDF or image)"} htmlFor="paper-file" error={state?.errors?.file} hint="Optional. Students see it once they start. Still add each question above with its marks, so checkers can mark question by question.">
        <Input id="paper-file" name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required className="h-auto py-2" />
      </Field>
      <div className="flex justify-end">
        <SubmitButton size="sm" pendingText="Uploading...">Upload paper</SubmitButton>
      </div>
    </form>
  );
}

export function MovePaperForm({ attemptId, checkerId, checkers }: { attemptId: string; checkerId: string | null; checkers: Array<{ id: string; label: string }> }) {
  const [state, action] = useActionState(moveTestPaper, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="attemptId" value={attemptId} />
      <Select name="checkerId" defaultValue={checkerId ?? ""} aria-label="Checker" className="h-8 w-44 text-xs">
        {checkerId ? null : <option value="">Choose a checker</option>}
        {checkers.map((c) => (
          <option key={c.id} value={c.id}>{c.label}</option>
        ))}
      </Select>
      <SubmitButton size="sm" variant="secondary" pendingText="Moving...">Move</SubmitButton>
      {state?.message ? <span className={state.ok ? "text-xs text-emerald-700" : "text-xs text-red-600"}>{state.message}</span> : null}
    </form>
  );
}
