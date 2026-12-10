"use client";

import { useActionState } from "react";
import { saveProfile } from "./actions";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

export type ProfileValues = {
  email: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  college: string | null;
  qualification: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  wantedCourseId: string | null;
};

export function ProfileForm({
  initial,
  today,
  askParent,
  onboarding,
  canRequestAdmission,
  courses,
}: {
  initial: ProfileValues;
  today: string;
  askParent: boolean;
  onboarding: boolean;
  canRequestAdmission: boolean;
  courses: Array<{ id: string; name: string }>;
}) {
  const [state, action] = useActionState(saveProfile, null);
  const e = state?.errors;
  const v = (k: keyof ProfileValues) => state?.values?.[k] ?? initial[k] ?? "";

  return (
    <form action={action} className="space-y-5">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date of birth" htmlFor="dateOfBirth" error={e?.dateOfBirth}>
          <Input id="dateOfBirth" name="dateOfBirth" type="date" max={today} defaultValue={v("dateOfBirth")} />
        </Field>
        <Field label="Gender" htmlFor="gender" error={e?.gender}>
          <Select id="gender" name="gender" defaultValue={v("gender")}>
            <option value="">Prefer not to say</option>
            <option>Female</option>
            <option>Male</option>
            <option>Other</option>
          </Select>
        </Field>
        <Field label="Email" htmlFor="email" error={e?.email}>
          <Input id="email" name="email" type="email" autoComplete="email" defaultValue={v("email")} />
        </Field>
        <Field label="College / School" htmlFor="college" error={e?.college}>
          <Input id="college" name="college" defaultValue={v("college")} />
        </Field>
        <Field label="Highest qualification" htmlFor="qualification" error={e?.qualification}>
          <Input id="qualification" name="qualification" placeholder="e.g. B.Sc, 12th" defaultValue={v("qualification")} />
        </Field>
        <Field label="City" htmlFor="city" error={e?.city}>
          <Input id="city" name="city" autoComplete="address-level2" defaultValue={v("city")} />
        </Field>
        <Field label="Address" htmlFor="address" error={e?.address} className="sm:col-span-2">
          <Textarea id="address" name="address" rows={2} autoComplete="street-address" defaultValue={v("address")} />
        </Field>
        <Field label="PIN code" htmlFor="pincode" error={e?.pincode}>
          <Input id="pincode" name="pincode" inputMode="numeric" maxLength={6} autoComplete="postal-code" defaultValue={v("pincode")} />
        </Field>
      </div>

      {askParent ? (
        <div className="rounded-xl bg-slate-50 p-4">
          <p className="text-sm font-medium text-slate-900">Parent / guardian</p>
          <p className="text-xs text-slate-500">They will get fee reminders and absence alerts when reminders are switched on.</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <Field label="Name" htmlFor="parentName" error={e?.parentName}>
              <Input id="parentName" name="parentName" defaultValue={state?.values?.parentName} />
            </Field>
            <Field label="Relation" htmlFor="parentRelation" error={e?.parentRelation}>
              <Select id="parentRelation" name="parentRelation" defaultValue={state?.values?.parentRelation ?? "Father"}>
                <option>Father</option>
                <option>Mother</option>
                <option>Guardian</option>
                <option>Brother</option>
                <option>Sister</option>
              </Select>
            </Field>
            <Field label="Mobile number" htmlFor="parentPhone" error={e?.parentPhone}>
              <Input id="parentPhone" name="parentPhone" type="tel" inputMode="numeric" defaultValue={state?.values?.parentPhone} />
            </Field>
            <Field label="Email" htmlFor="parentEmail" error={e?.parentEmail}>
              <Input id="parentEmail" name="parentEmail" type="email" defaultValue={state?.values?.parentEmail} />
            </Field>
          </div>
        </div>
      ) : null}

      {canRequestAdmission ? (
        <Field label="Course you want to join" htmlFor="wantedCourseId" error={e?.wantedCourseId} hint="Needed to request admission.">
          <Select id="wantedCourseId" name="wantedCourseId" defaultValue={v("wantedCourseId")}>
            <option value="">Choose a course</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
        </Field>
      ) : null}

      <div className="flex flex-wrap justify-end gap-3">
        {canRequestAdmission ? (
          <>
            <SubmitButton name="intent" value="save" variant="secondary">
              {onboarding ? "Save and go to dashboard" : "Save profile"}
            </SubmitButton>
            <SubmitButton name="intent" value="admission">Save and request admission</SubmitButton>
          </>
        ) : (
          <SubmitButton name="intent" value="save">Save profile</SubmitButton>
        )}
      </div>
    </form>
  );
}
