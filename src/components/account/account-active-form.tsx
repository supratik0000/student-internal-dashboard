"use client";

import { useActionState } from "react";
import { setAccountActive } from "@/app/admin/staff/actions";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { FormMessage } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

// Switches someone's login off or back on. Their records stay as they are.
export function AccountActiveForm({ userId, isActive }: { userId: string; isActive: boolean }) {
  const [state, action] = useActionState(setAccountActive, null);

  return (
    <ConfirmForm
      action={action}
      confirmText={isActive ? "Disable this login? They will be logged out straight away." : "Enable this login?"}
      className="space-y-3"
    >
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="isActive" value={isActive ? "false" : "true"} />
      <FormMessage state={state} />
      <SubmitButton size="sm" variant={isActive ? "danger" : "secondary"}>
        {isActive ? "Disable login" : "Enable login"}
      </SubmitButton>
    </ConfirmForm>
  );
}
