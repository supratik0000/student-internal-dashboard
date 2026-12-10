"use client";

import { useActionState, type ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { applyLateFeesNow, deleteFeeDue, markFeePaid, markFeeUnpaid, waiveLateFee } from "@/app/admin/fees/actions";
import { Button } from "@/components/ui/button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { FormMessage } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

function Pending({ children, ...props }: ComponentProps<typeof Button>) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" disabled={pending} {...props}>
      {pending ? "..." : children}
    </Button>
  );
}

export function MarkPaidForm({ dueId, today }: { dueId: string; today: string }) {
  return (
    <form action={markFeePaid} className="flex items-center justify-end gap-2">
      <input type="hidden" name="dueId" value={dueId} />
      <input
        type="date"
        name="paidOn"
        defaultValue={today}
        max={today}
        required
        aria-label="Payment date"
        className="h-8 rounded-lg border-0 px-2 text-xs ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-indigo-600"
      />
      <Pending variant="success">Mark paid</Pending>
    </form>
  );
}

export function MarkUnpaidButton({ dueId }: { dueId: string }) {
  return (
    <ConfirmForm
      action={markFeeUnpaid}
      confirmText="Mark this fee as unpaid again? It keeps its receipt number, so it can't be deleted afterwards."
      className="flex justify-end"
    >
      <input type="hidden" name="dueId" value={dueId} />
      <Pending variant="ghost">Undo</Pending>
    </ConfirmForm>
  );
}

export function DeleteDueButton({ dueId }: { dueId: string }) {
  return (
    <ConfirmForm action={deleteFeeDue} confirmText="Delete this unpaid fee due?">
      <input type="hidden" name="dueId" value={dueId} />
      <Pending variant="ghost" className="text-red-600 hover:bg-red-50" aria-label="Delete due">
        Delete
      </Pending>
    </ConfirmForm>
  );
}

export function WaiveLateFeeButton({ dueId }: { dueId: string }) {
  return (
    <ConfirmForm action={waiveLateFee} confirmText="Waive this late fee? It will not be added to this due again.">
      <input type="hidden" name="dueId" value={dueId} />
      <Pending variant="ghost">Waive</Pending>
    </ConfirmForm>
  );
}

export function ApplyLateFeesButton({ confirmText }: { confirmText: string }) {
  const [state, action] = useActionState(applyLateFeesNow, null);
  return (
    <ConfirmForm action={action} confirmText={confirmText} className="flex flex-wrap items-center justify-end gap-2">
      <FormMessage state={state} />
      <SubmitButton variant="secondary" pendingText="Applying...">Apply late fees</SubmitButton>
    </ConfirmForm>
  );
}
