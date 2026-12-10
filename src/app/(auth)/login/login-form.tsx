"use client";

import { useActionState } from "react";
import Link from "next/link";
import { login } from "@/app/actions/auth";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

export function LoginForm() {
  const [state, action] = useActionState(login, null);

  return (
    <form action={action} className="mt-6 space-y-4">
      <FormMessage state={state} />
      <Field label="Mobile number" htmlFor="phone" error={state?.errors?.phone}>
        <Input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" placeholder="10-digit mobile number" defaultValue={state?.values?.phone} required />
      </Field>
      <Field label="Password" htmlFor="password" error={state?.errors?.password}>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <div className="-mt-1 flex justify-end">
        <Link href="/forgot-password" className="text-sm font-semibold text-indigo-600 hover:text-indigo-700">
          Forgot password?
        </Link>
      </div>
      <SubmitButton className="w-full" pendingText="Logging in...">
        Log in
      </SubmitButton>
    </form>
  );
}
