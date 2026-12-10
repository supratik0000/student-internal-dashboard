"use client";

import { useActionState, useId } from "react";
import { adminResetPassword } from "@/app/admin/staff/actions";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";

// Lets an admin set a new password for someone who forgot theirs.
export function ResetPasswordForm({ userId }: { userId: string }) {
  const [state, action] = useActionState(adminResetPassword, null);
  const ref = useResetOnSuccess(state);
  const inputId = useId();

  return (
    <form ref={ref} action={action} className="space-y-3">
      <input type="hidden" name="userId" value={userId} />
      <FormMessage state={state} />
      <Field label="New password" htmlFor={inputId} error={state?.errors?.password} hint="At least 8 characters. Share it with them. They will be logged out and must choose their own at next login.">
        <Input id={inputId} name="password" type="text" autoComplete="off" minLength={8} required />
      </Field>
      <div className="flex justify-end">
        <SubmitButton size="sm" variant="secondary" pendingText="Resetting...">Reset password</SubmitButton>
      </div>
    </form>
  );
}
