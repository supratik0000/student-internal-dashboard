"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { updateFeeDue } from "@/app/admin/fees/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import type { FormState } from "@/lib/validation";

type EditableDue = {
  id: string;
  title: string;
  amount: number;
  discount: number;
  lateFee: number;
  dueDate: string;
};

function EditDueDialog({ due, onClose }: { due: EditableDue; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action] = useActionState(async (prev: FormState, formData: FormData) => {
    const result = await updateFeeDue(prev, formData);
    if (result?.ok) onClose();
    return result;
  }, null);
  const e = state?.errors;
  const v = state?.values;

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="edit-due-heading"
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl bg-white text-left shadow-xl backdrop:bg-slate-900/40"
    >
      <form action={action} className="space-y-3 p-5">
        <h2 id="edit-due-heading" className="text-base font-semibold text-slate-900">Edit fee due</h2>
        <input type="hidden" name="dueId" value={due.id} />
        <FormMessage state={state} />
        <Field label="Fee name" htmlFor="edit-due-title" error={e?.title}>
          <Input id="edit-due-title" name="title" defaultValue={v?.title ?? due.title} required />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Amount (₹)" htmlFor="edit-due-amount" error={e?.amount}>
            <Input id="edit-due-amount" name="amount" type="number" min={1} step={1} defaultValue={v?.amount ?? due.amount} required />
          </Field>
          <Field label="Discount (₹)" htmlFor="edit-due-discount" error={e?.discount}>
            <Input id="edit-due-discount" name="discount" type="number" min={0} step={1} defaultValue={v?.discount ?? due.discount} />
          </Field>
          <Field label="Late fee (₹)" htmlFor="edit-due-late-fee" error={e?.lateFee} hint="Set to 0 to waive a late fee.">
            <Input id="edit-due-late-fee" name="lateFee" type="number" min={0} step={1} defaultValue={v?.lateFee ?? due.lateFee} />
          </Field>
          <Field label="Due date" htmlFor="edit-due-date" error={e?.dueDate}>
            <Input id="edit-due-date" name="dueDate" type="date" defaultValue={v?.dueDate ?? due.dueDate} required />
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
          <SubmitButton size="sm">Save changes</SubmitButton>
        </div>
      </form>
    </dialog>
  );
}

export function EditDueButton({ due }: { due: EditableDue }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)}>Edit</Button>
      {open ? <EditDueDialog due={due} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
