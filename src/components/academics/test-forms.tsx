"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { createTest, deleteTest, saveMarks, updateTest } from "@/app/actions/academics";

type TestValues = {
  id: string;
  batchId: string;
  subjectId: string;
  title: string;
  testDate: string;
  maxMarks: string;
};

export function TestForm({
  test,
  batches,
  subjects,
  batchLocked = false,
}: {
  test?: TestValues;
  batches: Array<{ id: string; label: string; courseId: string }>;
  subjects: Array<{ id: string; name: string; courseId: string }>;
  // Once marks exist the test stays with its batch, because those marks belong to its students.
  batchLocked?: boolean;
}) {
  const [state, action] = useActionState(test ? updateTest : createTest, null);
  const e = state?.errors;
  const val = (name: "title" | "testDate" | "maxMarks") => state?.values?.[name] ?? test?.[name] ?? "";
  const [batchId, setBatchId] = useState(test?.batchId ?? "");
  const courseId = batches.find((b) => b.id === batchId)?.courseId;
  const courseSubjects = subjects.filter((sub) => sub.courseId === courseId);
  const subjectId = state?.values?.subjectId ?? test?.subjectId ?? "";

  return (
    <form action={action} className="space-y-3 p-5">
      {test ? <input type="hidden" name="id" value={test.id} /> : null}
      {batchLocked ? <input type="hidden" name="batchId" value={batchId} /> : null}
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Test name" htmlFor="ts-title" error={e?.title}>
          <Input id="ts-title" name="title" defaultValue={val("title")} maxLength={200} placeholder="e.g. Unit test 1" required />
        </Field>
        <Field label="Batch" htmlFor="ts-batch" error={e?.batchId} hint={batchLocked ? "This test has marks, so it stays with this batch." : undefined}>
          <Select
            id="ts-batch"
            name={batchLocked ? undefined : "batchId"}
            value={batchId}
            onChange={(ev) => setBatchId(ev.target.value)}
            disabled={batchLocked}
            required
          >
            <option value="">Choose a batch</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Subject" htmlFor="ts-subject" error={e?.subjectId} hint={courseId && !courseSubjects.length ? "This course has no subjects listed." : "Optional"}>
          <Select key={`${batchId}-${subjectId}`} id="ts-subject" name="subjectId" defaultValue={subjectId}>
            <option value="">No subject</option>
            {courseSubjects.map((sub) => (
              <option key={sub.id} value={sub.id}>{sub.name}</option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Test date" htmlFor="ts-date" error={e?.testDate}>
            <Input id="ts-date" name="testDate" type="date" defaultValue={val("testDate")} required />
          </Field>
          <Field label="Maximum marks" htmlFor="ts-max" error={e?.maxMarks}>
            <Input id="ts-max" name="maxMarks" type="number" min={1} max={9999} step={1} defaultValue={val("maxMarks")} required />
          </Field>
        </div>
      </div>
      <div className="flex justify-end">
        <SubmitButton size="sm">{test ? "Save changes" : "Add test"}</SubmitButton>
      </div>
    </form>
  );
}

export function MarksForm({
  testId,
  maxMarks,
  students,
}: {
  testId: string;
  maxMarks: number;
  students: Array<{ id: string; name: string; studentCode: string | null; marks: string | null; remarks: string | null }>;
}) {
  const [state, action] = useActionState(saveMarks, null);
  const e = state?.errors;

  return (
    <form action={action}>
      <input type="hidden" name="testId" value={testId} />
      <div className="px-5 pt-4">
        <FormMessage state={state} />
      </div>
      <ul className="divide-y divide-slate-100">
        {students.map((st) => {
          const marksKey = `marks:${st.id}`;
          const remarksKey = `remarks:${st.id}`;
          return (
            <li key={st.id} className="grid gap-3 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1fr)] sm:items-start">
              <div className="min-w-0 sm:pt-7">
                <p className="text-sm font-medium text-slate-900">{st.name}</p>
                <p className="font-mono text-xs text-slate-500">{st.studentCode ?? ""}</p>
              </div>
              <Field label={`Marks out of ${maxMarks}`} htmlFor={marksKey} error={e?.[marksKey]}>
                <Input
                  id={marksKey}
                  name={marksKey}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={maxMarks}
                  step="0.01"
                  defaultValue={state?.values?.[marksKey] ?? (st.marks === null ? "" : Number(st.marks))}
                  aria-label={`Marks for ${st.name}`}
                />
              </Field>
              <Field label="Remarks" htmlFor={remarksKey} error={e?.[remarksKey]}>
                <Input
                  id={remarksKey}
                  name={remarksKey}
                  defaultValue={state?.values?.[remarksKey] ?? st.remarks ?? ""}
                  maxLength={200}
                  aria-label={`Remarks for ${st.name}`}
                />
              </Field>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4">
        <p className="text-xs text-slate-500">Leave a box empty if the student has no mark. Clearing both boxes removes the entry.</p>
        <SubmitButton pendingText="Saving...">Save marks</SubmitButton>
      </div>
    </form>
  );
}

export function DeleteTestForm({ testId, title }: { testId: string; title: string }) {
  const [state, action] = useActionState(deleteTest, null);
  return (
    <ConfirmForm action={action} confirmText={`Delete "${title}"? All marks entered for it go with it.`} className="space-y-3">
      <input type="hidden" name="id" value={testId} />
      <FormMessage state={state} />
      <Button type="submit" variant="danger" size="sm">Delete this test</Button>
    </ConfirmForm>
  );
}
