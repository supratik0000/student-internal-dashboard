"use client";

import { useActionState } from "react";
import { saveDemoDetails } from "../actions";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { LinkButton } from "@/components/ui/button";

export function DemoForm({
  demo,
  teachers,
}: {
  demo: {
    id: string;
    mode: string;
    date: string;
    time: string;
    teacherId: string | null;
    meetLink: string | null;
    feedback: string | null;
  };
  teachers: Array<{ id: string; name: string }>;
}) {
  const [state, action] = useActionState(saveDemoDetails, null);
  const e = state?.errors;
  const v = state?.values;

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="demoId" value={demo.id} />
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date" htmlFor="date" error={e?.date}>
          <Input id="date" name="date" type="date" defaultValue={v?.date ?? demo.date} required />
        </Field>
        <Field label="Time (India time)" htmlFor="time" error={e?.time}>
          <Input id="time" name="time" type="time" defaultValue={v?.time ?? demo.time} required />
        </Field>
      </div>
      <Field label="Teacher" htmlFor="teacherId" error={e?.teacherId}>
        <Select id="teacherId" name="teacherId" defaultValue={v?.teacherId ?? demo.teacherId ?? ""}>
          <option value="">No teacher yet</option>
          {teachers.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </Select>
      </Field>
      {demo.mode === "online" ? (
        <Field label="Google Meet link" htmlFor="meetLink" error={e?.meetLink} hint="The student sees this on their dashboard as a Join button.">
          <Input id="meetLink" name="meetLink" type="url" placeholder="https://meet.google.com/..." defaultValue={v?.meetLink ?? demo.meetLink ?? ""} />
        </Field>
      ) : null}
      <Field label="Feedback" htmlFor="feedback" error={e?.feedback} hint="The student sees this on their dashboard once the demo is marked attended.">
        <Textarea id="feedback" name="feedback" rows={4} maxLength={2000} defaultValue={v?.feedback ?? demo.feedback ?? ""} />
      </Field>
      <div className="flex justify-end gap-3">
        <LinkButton href="/admin/demos" variant="secondary">Cancel</LinkButton>
        <SubmitButton pendingText="Saving...">Save changes</SubmitButton>
      </div>
    </form>
  );
}
