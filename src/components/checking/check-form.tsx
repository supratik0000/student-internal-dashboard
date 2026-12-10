"use client";

import { useActionState, useState } from "react";
import { saveCheck } from "@/app/actions/checking";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

type Question = { id: string; text: string; marks: string; explanation: string | null };

// Marks for each question, a note for each if wanted, and a remark for the whole paper.
// The total adds up as the checker types.
export function CheckForm({
  attemptId,
  questions,
  saved,
}: {
  attemptId: string;
  questions: Question[];
  saved: { marks: Record<string, number>; feedback: Record<string, string>; remark: string; checked: boolean };
}) {
  const [state, action] = useActionState(saveCheck, null);
  const value = (key: string, fallback: string) => state?.values?.[key] ?? fallback;
  const [given, setGiven] = useState<Record<string, string>>(() =>
    Object.fromEntries(questions.map((q) => [q.id, saved.marks[q.id] === undefined ? "" : String(saved.marks[q.id])])),
  );
  const total = Object.values(given).reduce((a, v) => a + (Number.isFinite(Number(v)) ? Number(v) : 0), 0);
  const max = questions.reduce((a, q) => a + Number(q.marks), 0);

  return (
    <form action={action} className="space-y-4 p-5">
      <FormMessage state={state} />
      <input type="hidden" name="attemptId" value={attemptId} />
      <ol className="space-y-4">
        {questions.map((q, i) => (
          <li key={q.id} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <p className="text-sm font-medium text-slate-900">
              <span className="mr-1.5 text-indigo-600">Q{i + 1}.</span>
              <span className="whitespace-pre-line">{q.text}</span>
            </p>
            {q.explanation ? (
              <details className="mt-1.5 text-xs text-slate-600">
                <summary className="cursor-pointer font-medium text-indigo-600">Model answer</summary>
                <p className="mt-1 whitespace-pre-line">{q.explanation}</p>
              </details>
            ) : null}
            <div className="mt-3 grid grid-cols-[7rem_1fr] gap-3">
              <Field label={`Marks (of ${Number(q.marks)})`} htmlFor={`marks-${q.id}`} error={state?.errors?.[`marks_${q.id}`]}>
                <Input
                  id={`marks-${q.id}`}
                  name={`marks_${q.id}`}
                  type="number"
                  inputMode="decimal"
                  step="0.25"
                  min={0}
                  max={Number(q.marks)}
                  value={given[q.id] ?? ""}
                  onChange={(e) => setGiven((g) => ({ ...g, [q.id]: e.target.value }))}
                  required
                />
              </Field>
              <Field label="Note (optional)" htmlFor={`note-${q.id}`}>
                <Input id={`note-${q.id}`} name={`note_${q.id}`} defaultValue={value(`note_${q.id}`, saved.feedback[q.id] ?? "")} maxLength={1000} placeholder="e.g. Good example, missed the definition" />
              </Field>
            </div>
          </li>
        ))}
      </ol>
      <Field label="Remark for the whole paper (optional)" htmlFor="check-remark" error={state?.errors?.remark}>
        <Textarea id="check-remark" name="remark" defaultValue={value("remark", saved.remark)} maxLength={2000} />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <p className="text-sm text-slate-600">
          Total <span className="text-xl font-bold text-slate-900">{total}</span> / {max}
        </p>
        <SubmitButton pendingText="Saving...">{saved.checked ? "Update marks" : "Save marks"}</SubmitButton>
      </div>
    </form>
  );
}
