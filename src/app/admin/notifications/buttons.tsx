"use client";

import { useActionState } from "react";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { FormMessage } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { retryAllFailed, retryMessage, runNow } from "./actions";

export function RunNowButton() {
  const [state, action] = useActionState(runNow, null);
  return (
    <ConfirmForm
      action={action}
      confirmText="Add late fees, queue fee reminders and send waiting messages now?"
      className="flex flex-wrap items-center justify-end gap-2"
    >
      <FormMessage state={state} />
      <SubmitButton variant="secondary" pendingText="Running...">
        Run now
      </SubmitButton>
    </ConfirmForm>
  );
}

export function RetryButton({ id }: { id: string }) {
  const [state, action] = useActionState(retryMessage, null);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="id" value={id} />
      <SubmitButton variant="secondary" size="sm" pendingText="Trying...">
        Retry
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function RetryAllButton() {
  const [state, action] = useActionState(retryAllFailed, null);
  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-2">
      <FormMessage state={state} />
      <SubmitButton variant="secondary" size="sm" pendingText="Moving...">
        Retry all failed
      </SubmitButton>
    </form>
  );
}
