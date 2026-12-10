"use client";

import { useActionState } from "react";
import { changePassword } from "@/app/actions/auth";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";

export function PasswordForm() {
  const [state, action] = useActionState(changePassword, null);
  const ref = useResetOnSuccess(state);
  const e = state?.errors;

  return (
    <form ref={ref} action={action} className="space-y-4">
      <FormMessage state={state} />
      <Field label="Current password" htmlFor="currentPassword" error={e?.currentPassword}>
        <Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required />
      </Field>
      <Field label="New password" htmlFor="newPassword" error={e?.newPassword} hint="At least 8 characters.">
        <Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <Field label="Confirm new password" htmlFor="confirmPassword" error={e?.confirmPassword}>
        <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required />
      </Field>
      <SubmitButton className="w-full" pendingText="Changing password...">
        Change password
      </SubmitButton>
    </form>
  );
}
