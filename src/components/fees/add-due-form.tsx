"use client";

import { useActionState } from "react";
import { addFeeDue } from "@/app/admin/fees/actions";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";

export function AddDueForm({ studentId, today }: { studentId: string; today: string }) {
  const [state, action] = useActionState(addFeeDue, null);
  const ref = useResetOnSuccess(state);
  const e = state?.errors;
  const v = state?.values;
  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      <input type="hidden" name="studentId" value={studentId} />
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Fee name" htmlFor="due-title" error={e?.title} className="sm:col-span-2">
          <Input id="due-title" name="title" placeholder="e.g. Exam fee" defaultValue={v?.title} required />
        </Field>
        <Field label="Amount (₹)" htmlFor="due-amount" error={e?.amount}>
          <Input id="due-amount" name="amount" type="number" min={1} step={1} defaultValue={v?.amount} required />
        </Field>
        <Field label="Discount (₹)" htmlFor="due-discount" error={e?.discount}>
          <Input id="due-discount" name="discount" type="number" min={0} step={1} placeholder="0" defaultValue={v?.discount} />
        </Field>
        <Field label="Due date" htmlFor="due-date" error={e?.dueDate}>
          <Input id="due-date" name="dueDate" type="date" defaultValue={v?.dueDate ?? today} required />
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton size="sm" variant="secondary">Add fee due</SubmitButton>
      </div>
    </form>
  );
}
