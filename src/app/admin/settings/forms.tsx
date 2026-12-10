"use client";

import { useActionState, useId } from "react";
import Image from "next/image";
import { GraduationCap } from "lucide-react";
import { createBranch, createSession, updateBranch, updateCentre, updateCentreLogo, updateDemoSettings, updateSession } from "./actions";
import { DAYS } from "@/app/admin/courses/form-helpers";
import { REFUND_POLICY_MAX } from "./limits";
import { filler } from "@/app/admin/courses/form-helpers";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";

export type CentreValues = {
  name: string;
  address: string | null;
  phone: string | null;
  altPhone: string | null;
  email: string | null;
  website: string | null;
  gstNumber: string | null;
  lateFeeAmount: number;
  lateFeeGraceDays: number;
  feeReminderDays: number;
  refundPolicy: string | null;
};

export function CentreForm({ centre, canEdit }: { centre: CentreValues | null; canEdit: boolean }) {
  const [state, action] = useActionState(updateCentre, null);
  const e = state?.errors;
  const val = filler(state, centre);

  return (
    <form action={action} className="space-y-4 p-5">
      <FormMessage state={state} />
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Centre name" htmlFor="name" error={e?.name} className="sm:col-span-2">
          <Input id="name" name="name" defaultValue={val("name")} maxLength={150} required />
        </Field>
        <Field label="Address" htmlFor="address" error={e?.address} className="sm:col-span-2">
          <Textarea id="address" name="address" rows={2} defaultValue={val("address")} maxLength={500} />
        </Field>
        <Field label="Phone" htmlFor="phone" error={e?.phone} hint="A mobile, or a landline with its STD code.">
          <Input id="phone" name="phone" type="tel" defaultValue={val("phone")} />
        </Field>
        <Field label="Second phone" htmlFor="altPhone" error={e?.altPhone} hint="Optional. A mobile or a landline.">
          <Input id="altPhone" name="altPhone" type="tel" defaultValue={val("altPhone")} />
        </Field>
        <Field label="Email" htmlFor="email" error={e?.email}>
          <Input id="email" name="email" type="email" defaultValue={val("email")} />
        </Field>
        <Field label="Website" htmlFor="website" error={e?.website}>
          <Input id="website" name="website" defaultValue={val("website")} placeholder="www.yourcentre.com" />
        </Field>
        <Field label="GST number (if registered)" htmlFor="gstNumber" error={e?.gstNumber}>
          <Input id="gstNumber" name="gstNumber" defaultValue={val("gstNumber")} maxLength={15} className="uppercase" />
        </Field>
      </fieldset>

      <h3 className="pt-2 text-sm font-semibold text-slate-900">Fee rules</h3>
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-3">
        <Field label="Late fee (₹)" htmlFor="lateFeeAmount" error={e?.lateFeeAmount} hint="Flat amount added to late dues when you press Apply late fees on the Fees page.">
          <Input id="lateFeeAmount" name="lateFeeAmount" type="number" min={0} step={1} defaultValue={val("lateFeeAmount")} />
        </Field>
        <Field label="Grace days" htmlFor="lateFeeGraceDays" error={e?.lateFeeGraceDays} hint="Days after the due date before the late fee applies.">
          <Input id="lateFeeGraceDays" name="lateFeeGraceDays" type="number" min={0} max={90} defaultValue={val("lateFeeGraceDays")} />
        </Field>
        <Field label="Fee reminder days" htmlFor="feeReminderDays" error={e?.feeReminderDays} hint="Days before the due date. Used for fee reminders once message sending is set up.">
          <Input id="feeReminderDays" name="feeReminderDays" type="number" min={0} max={60} defaultValue={val("feeReminderDays", "3")} />
        </Field>
        <Field
          label="Refund policy"
          htmlFor="refundPolicy"
          error={e?.refundPolicy}
          hint={`Up to ${REFUND_POLICY_MAX.toLocaleString("en-IN")} characters.`}
          className="sm:col-span-3"
        >
          <Textarea id="refundPolicy" name="refundPolicy" rows={5} defaultValue={val("refundPolicy")} maxLength={REFUND_POLICY_MAX} />
        </Field>
      </fieldset>

      {canEdit ? (
        <div className="flex justify-end">
          <SubmitButton>Save centre details</SubmitButton>
        </div>
      ) : (
        <p className="text-sm text-slate-500">Only the super admin can change centre details.</p>
      )}
    </form>
  );
}

// Saved on its own, so a rejected image can't hold up the other centre details.
export function LogoForm({ logoSrc, canEdit }: { logoSrc: string | null; canEdit: boolean }) {
  const [state, action] = useActionState(updateCentreLogo, null);
  const ref = useResetOnSuccess(state);
  return (
    <div className="flex flex-wrap items-start gap-4 border-b border-slate-100 p-5">
      {logoSrc ? (
        <Image src={logoSrc} alt="Centre logo" width={64} height={64} unoptimized className="size-16 rounded-xl object-contain ring-1 ring-slate-200" />
      ) : (
        <span className="grid size-16 place-items-center rounded-xl bg-indigo-600 text-white">
          <GraduationCap className="size-7" aria-hidden />
        </span>
      )}
      {canEdit ? (
        <form ref={ref} action={action} className="min-w-0 flex-1 basis-56 space-y-2">
          <FormMessage state={state} />
          <Field label="Logo" htmlFor="logo" error={state?.errors?.logo} hint="A PNG, JPG or WebP image up to 2 MB. Shown in the app header and on the home page.">
            <Input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" required className="h-auto py-1.5" />
          </Field>
          <SubmitButton size="sm" variant="secondary" pendingText="Uploading...">Upload logo</SubmitButton>
        </form>
      ) : (
        <p className="text-sm text-slate-500">Centre logo</p>
      )}
    </div>
  );
}

export type BranchValues = {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
};

export function BranchForm({ branch }: { branch?: BranchValues }) {
  const [state, action] = useActionState(branch ? updateBranch : createBranch, null);
  const ref = useResetOnSuccess(branch ? null : state);
  const id = useId();
  const e = state?.errors;
  const val = filler(state, branch);
  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      <FormMessage state={state} />
      {branch ? <input type="hidden" name="id" value={branch.id} /> : null}
      <div className="grid gap-3">
        <Field label="Branch name" htmlFor={`${id}-name`} error={e?.name}>
          <Input id={`${id}-name`} name="name" defaultValue={val("name")} maxLength={100} required />
        </Field>
        <Field label="Phone" htmlFor={`${id}-phone`} error={e?.phone}>
          <Input id={`${id}-phone`} name="phone" type="tel" defaultValue={val("phone")} />
        </Field>
        <Field label="Email" htmlFor={`${id}-email`} error={e?.email}>
          <Input id={`${id}-email`} name="email" type="email" defaultValue={val("email")} />
        </Field>
        <Field label="Address" htmlFor={`${id}-address`} error={e?.address}>
          <Textarea id={`${id}-address`} name="address" rows={2} defaultValue={val("address")} maxLength={500} />
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton size="sm" variant="secondary">{branch ? "Save branch" : "Add branch"}</SubmitButton>
      </div>
    </form>
  );
}

export type SessionValues = {
  id?: string;
  name: string;
  startDate: string;
  endDate: string;
};

export function SessionForm({ session, suggested }: { session?: SessionValues; suggested?: SessionValues }) {
  const [state, action] = useActionState(session ? updateSession : createSession, null);
  const ref = useResetOnSuccess(session ? null : state);
  const id = useId();
  const e = state?.errors;
  const val = filler(state, session ?? suggested);
  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      <FormMessage state={state} />
      {session ? <input type="hidden" name="id" value={session.id} /> : null}
      <div className="grid gap-3">
        <Field label="Name" htmlFor={`${id}-name`} error={e?.name} hint="Leave empty to set it from the dates, such as 2030-31.">
          <Input id={`${id}-name`} name="name" defaultValue={val("name")} placeholder="2030-31" maxLength={7} />
        </Field>
        <Field label="Starts" htmlFor={`${id}-start`} error={e?.startDate}>
          <Input id={`${id}-start`} name="startDate" type="date" defaultValue={val("startDate")} required />
        </Field>
        <Field label="Ends" htmlFor={`${id}-end`} error={e?.endDate}>
          <Input id={`${id}-end`} name="endDate" type="date" defaultValue={val("endDate")} required />
        </Field>
      </div>
      <p className="text-xs text-slate-500">Sessions run from April to March of the next year.</p>
      <div className="flex justify-end">
        <SubmitButton size="sm" variant="secondary">{session ? "Save session" : "Add session"}</SubmitButton>
      </div>
    </form>
  );
}

export function DemoSettingsForm({
  slots,
  closedDays,
  seats,
  canEdit,
}: {
  slots: string[];
  closedDays: string[];
  seats: number;
  canEdit: boolean;
}) {
  const [state, action] = useActionState(updateDemoSettings, null);
  const e = state?.errors;
  return (
    <form action={action} className="space-y-4 p-5">
      <FormMessage state={state} />
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-3">
        <Field label="Demo times" htmlFor="demoSlots" error={e?.demoSlots} hint="24-hour times, separated by commas." className="sm:col-span-2">
          <Input id="demoSlots" name="demoSlots" defaultValue={state?.values?.demoSlots ?? slots.join(", ")} placeholder="10:00, 12:00, 16:00" required />
        </Field>
        <Field label="Students per time" htmlFor="demoSeats" error={e?.demoSeats} hint="For the same course.">
          <Input id="demoSeats" name="demoSeats" type="number" min={1} max={50} defaultValue={state?.values?.demoSeats ?? seats} required />
        </Field>
        <div className="sm:col-span-3">
          <p className="text-sm font-medium text-slate-700">No demo classes on</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {DAYS.map((d) => (
              <label key={d} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm ring-1 ring-slate-200 has-[:checked]:bg-red-50 has-[:checked]:ring-red-300">
                <input type="checkbox" name="demoClosedDays" value={d} defaultChecked={closedDays.includes(d)} className="size-3.5 rounded border-slate-300" />
                {d}
              </label>
            ))}
          </div>
          {e?.demoClosedDays ? <p className="mt-1.5 text-xs text-red-600">{e.demoClosedDays[0]}</p> : null}
        </div>
      </fieldset>
      {canEdit ? (
        <div className="flex justify-end">
          <SubmitButton size="sm">Save demo settings</SubmitButton>
        </div>
      ) : null}
    </form>
  );
}
