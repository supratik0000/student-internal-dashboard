"use client";

import { useActionState, useState } from "react";
import { bookDemo } from "@/app/student/actions";
import { formatTime } from "@/lib/format";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

export function BookDemoForm({
  courses,
  today,
  maxDate,
  slots,
  closedDays,
}: {
  courses: Array<{ id: string; label: string; description: string | null; subjects: string[] }>;
  today: string;
  maxDate: string;
  slots: string[];
  closedDays: string[];
}) {
  const [state, action] = useActionState(bookDemo, null);
  const e = state?.errors;
  const v = state?.values;
  // Held here because the details below follow the choice.
  const [courseId, setCourseId] = useState("");
  const chosen = courses.find((c) => c.id === courseId);

  return (
    <form action={action} className="space-y-4">
      <FormMessage state={state} />
      <Field label="Course you're interested in" htmlFor="courseId" error={e?.courseId}>
        <Select id="courseId" name="courseId" value={courseId} onChange={(event) => setCourseId(event.target.value)} required>
          <option value="" disabled>Choose a course</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </Select>
      </Field>
      {chosen?.description || chosen?.subjects.length ? (
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm break-words text-slate-600 ring-1 ring-slate-200">
          {chosen.description ? <p className="whitespace-pre-line">{chosen.description}</p> : null}
          {chosen.subjects.length ? <p className="mt-1 text-xs text-slate-500">Subjects: {chosen.subjects.join(", ")}</p> : null}
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date" htmlFor="date" error={e?.date} hint={closedDays.length ? `No demo classes on ${closedDays.join(", ")}.` : undefined}>
          <Input id="date" name="date" type="date" min={today} max={maxDate} defaultValue={v?.date} required />
        </Field>
        <Field label="Time" htmlFor="slot" error={e?.slot}>
          <Select id="slot" name="slot" defaultValue={v?.slot ?? ""} required>
            <option value="" disabled>Choose a time</option>
            {slots.map((t) => (
              <option key={t} value={t}>{formatTime(t)}</option>
            ))}
          </Select>
        </Field>
      </div>
      <SubmitButton className="w-full sm:w-auto" pendingText="Booking...">Book free demo class</SubmitButton>
    </form>
  );
}
