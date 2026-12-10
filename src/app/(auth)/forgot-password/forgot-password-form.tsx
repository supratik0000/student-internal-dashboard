"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Mail, MailCheck, MessageCircle, MessageSquareText, type LucideIcon } from "lucide-react";
import { resetWithCode, sendResetCode } from "@/app/actions/auth";
import type { CodeChannel } from "@/lib/domain/password-reset";
import { cn } from "@/lib/cn";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

const CHANNELS: Record<CodeChannel, { label: string; hint: string; icon: LucideIcon }> = {
  email: { label: "Email", hint: "To the email on your account", icon: Mail },
  sms: { label: "SMS", hint: "A text to this mobile", icon: MessageSquareText },
  whatsapp: { label: "WhatsApp", hint: "On WhatsApp to this mobile", icon: MessageCircle },
};

// Remounting with a new key starts over, so "Send a new code" clears both steps.
export function ForgotPasswordForm({ channels }: { channels: CodeChannel[] }) {
  const [round, setRound] = useState(0);
  return <Steps key={round} channels={channels} onRestart={() => setRound((r) => r + 1)} />;
}

function Steps({ channels, onRestart }: { channels: CodeChannel[]; onRestart: () => void }) {
  const [sent, send] = useActionState(sendResetCode, null);
  const [reset, saveReset] = useActionState(resetWithCode, null);

  if (sent?.ok && sent.values?.step === "done") {
    return (
      <div className="mt-6 flex items-start gap-3 rounded-xl bg-emerald-50 px-4 py-4 text-sm text-emerald-800 ring-1 ring-emerald-200" role="status">
        <MailCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
        <p>{sent.message}</p>
      </div>
    );
  }

  if (sent?.ok && sent.values?.step === "code") {
    const e = reset?.errors;
    return (
      <form action={saveReset} className="mt-6 space-y-4">
        <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">{sent.message}</p>
        {reset?.ok === false ? <FormMessage state={reset} /> : null}
        <input type="hidden" name="phone" value={sent.values.phone} />
        <Field label="6-digit code" htmlFor="code" error={e?.code}>
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            placeholder="••••••"
            className="h-12 text-center font-mono text-xl tracking-[0.5em]"
            required
          />
        </Field>
        <Field label="New password" htmlFor="newPassword" error={e?.newPassword} hint="At least 8 characters.">
          <Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
        <Field label="Confirm new password" htmlFor="confirmPassword" error={e?.confirmPassword}>
          <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required />
        </Field>
        <SubmitButton className="w-full" pendingText="Saving...">
          Save and log in
        </SubmitButton>
        <p className="text-center text-sm text-slate-500">
          Didn&apos;t get it?{" "}
          <button type="button" onClick={onRestart} className="font-semibold text-indigo-600 hover:text-indigo-700">
            Send a new code
          </button>
        </p>
      </form>
    );
  }

  return (
    <form action={send} className="mt-6 space-y-4">
      <FormMessage state={sent} />
      <Field label="Mobile number" htmlFor="phone" error={sent?.errors?.phone}>
        <Input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" placeholder="10-digit mobile number" defaultValue={sent?.values?.phone} required />
      </Field>
      {channels.length ? (
        <fieldset>
          <legend className="text-sm font-medium text-slate-700">Send the code by</legend>
          <div className={cn("mt-2 grid gap-2", channels.length === 3 ? "sm:grid-cols-3" : channels.length === 2 ? "sm:grid-cols-2" : "")}>
            {channels.map((channel, i) => {
              const { label, hint, icon: Icon } = CHANNELS[channel];
              return (
                <label
                  key={channel}
                  className="flex cursor-pointer items-start gap-2.5 rounded-xl p-3 ring-1 ring-slate-200 transition has-[:checked]:bg-indigo-50 has-[:checked]:ring-2 has-[:checked]:ring-indigo-500"
                >
                  <input type="radio" name="channel" value={channel} defaultChecked={(sent?.values?.channel ?? channels[0]) === channel || (!sent && i === 0)} className="sr-only" />
                  <Icon className="mt-0.5 size-4 shrink-0 text-indigo-600" aria-hidden />
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">{label}</span>
                    <span className="block text-xs text-slate-500">{hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600 ring-1 ring-slate-200">
          Codes by email or SMS aren&apos;t switched on yet, so the centre will reset your password for you.
        </p>
      )}
      <SubmitButton className="w-full" pendingText="Sending...">
        {channels.length ? "Send code" : "Ask the centre to reset it"}
      </SubmitButton>
      <p className="text-center text-xs text-slate-500">
        Already have a code? Send again to get a fresh one. <Link href="/login" className="font-semibold text-indigo-600">Back to log in</Link>
      </p>
    </form>
  );
}
