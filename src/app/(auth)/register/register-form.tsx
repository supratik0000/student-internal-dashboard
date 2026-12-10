"use client";

import { useActionState } from "react";
import { register } from "@/app/actions/auth";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

export function RegisterForm({ branches }: { branches: Array<{ id: string; name: string }> }) {
  const [state, action] = useActionState(register, null);
  const e = state?.errors;

  return (
    <form action={action} className="mt-6 space-y-4">
      <FormMessage state={state} />
      <Field label="Full name" htmlFor="name" error={e?.name}>
        <Input id="name" name="name" autoComplete="name" defaultValue={state?.values?.name} required />
      </Field>
      <Field label="Mobile number" htmlFor="phone" error={e?.phone} hint="You'll log in with this number.">
        <Input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" defaultValue={state?.values?.phone} required />
      </Field>
      {branches.length ? (
        <Field label="Branch" htmlFor="branchId" error={e?.branchId} hint="The branch you want to join.">
          <Select id="branchId" name="branchId" defaultValue={state?.values?.branchId ?? ""} required>
            <option value="" disabled>Choose a branch</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field label="Password" htmlFor="password" error={e?.password} hint="At least 8 characters.">
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <Field label="Confirm password" htmlFor="confirm" error={e?.confirm}>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <SubmitButton className="w-full" pendingText="Creating account...">
        Create account
      </SubmitButton>
    </form>
  );
}
