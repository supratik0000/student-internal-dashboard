"use client";

import { useActionState, type ReactNode } from "react";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { SubmitButton } from "@/components/ui/submit-button";
import type { FormState } from "@/lib/validation";

// A one-button form for actions like Close or Delete. If the server refuses,
// its reason shows under the button.
export function ActionButton({
  action,
  fields,
  confirmText,
  variant = "secondary",
  children,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  fields: Record<string, string>;
  confirmText?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "success";
  children: ReactNode;
}) {
  const [state, formAction] = useActionState(action, null);
  const body = (
    <>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <SubmitButton size="sm" variant={variant} pendingText="Working...">{children}</SubmitButton>
      {state && !state.ok && state.message ? <p role="alert" className="mt-1 max-w-xs text-xs text-red-600">{state.message}</p> : null}
    </>
  );
  return confirmText ? (
    <ConfirmForm action={formAction} confirmText={confirmText}>{body}</ConfirmForm>
  ) : (
    <form action={formAction}>{body}</form>
  );
}
