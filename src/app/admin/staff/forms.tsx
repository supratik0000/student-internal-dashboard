"use client";

import { useActionState, useState } from "react";
import { createStaff, updateStaff } from "./actions";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { LinkButton } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";

export type StaffValues = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  role: string;
  branchId: string | null;
  qualification: string | null;
  specialization: string | null;
  joinedOn: string | null;
};

// Adds a staff member, or edits one when `staff` is given. The role is fixed once added.
export function StaffForm({
  staff,
  branches,
  today,
}: {
  staff?: StaffValues;
  branches: Array<{ id: string; name: string }>;
  today: string;
}) {
  const [state, action] = useActionState(staff ? updateStaff : createStaff, null);
  const e = state?.errors;
  const v = state?.values;
  const val = (k: Exclude<keyof StaffValues, "id" | "role">) => v?.[k] ?? staff?.[k] ?? "";
  const [role, setRole] = useState(staff?.role ?? "teacher");

  return (
    <form action={action} className="space-y-6">
      {staff ? <input type="hidden" name="userId" value={staff.id} /> : null}
      <FormMessage state={state} />

      <Card>
        <CardHeader title="Staff details" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          {staff ? null : (
            <Field label="Role" htmlFor="role" error={e?.role} className="sm:col-span-2">
              <Select id="role" name="role" value={role} onChange={(ev) => setRole(ev.target.value)}>
                <option value="teacher">Teacher</option>
                <option value="branch_admin">Branch admin (runs one branch)</option>
                <option value="super_admin">Super admin (runs the whole centre)</option>
              </Select>
            </Field>
          )}
          <Field label="Full name" htmlFor="name" error={e?.name}>
            <Input id="name" name="name" defaultValue={val("name")} required />
          </Field>
          <Field label="Mobile number" htmlFor="phone" error={e?.phone} hint="Used to log in.">
            <Input id="phone" name="phone" type="tel" inputMode="numeric" defaultValue={val("phone")} required />
          </Field>
          <Field label="Email (optional)" htmlFor="email" error={e?.email}>
            <Input id="email" name="email" type="email" defaultValue={val("email")} />
          </Field>
          {role === "super_admin" ? null : (
            <Field label="Branch" htmlFor="branchId" error={e?.branchId}>
              <Select id="branchId" name="branchId" defaultValue={val("branchId")} required={role === "branch_admin"}>
                <option value="">{role === "teacher" ? "No fixed branch" : "Choose a branch"}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            </Field>
          )}
          {staff ? null : (
            <Field label="Login password" htmlFor="password" error={e?.password} hint="At least 8 characters. Share it with them. They must choose their own at first login.">
              <Input id="password" name="password" type="text" autoComplete="off" minLength={8} required />
            </Field>
          )}
        </div>
      </Card>

      {role === "teacher" ? (
        <Card>
          <CardHeader title="Teaching details" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Qualification" htmlFor="qualification" error={e?.qualification}>
              <Input id="qualification" name="qualification" defaultValue={val("qualification")} placeholder="e.g. M.Sc Mathematics" />
            </Field>
            <Field label="Specialization" htmlFor="specialization" error={e?.specialization}>
              <Input id="specialization" name="specialization" defaultValue={val("specialization")} placeholder="e.g. Quantitative aptitude" />
            </Field>
            <Field label="Joined on" htmlFor="joinedOn" error={e?.joinedOn}>
              <Input id="joinedOn" name="joinedOn" type="date" max={today} defaultValue={v?.joinedOn ?? staff?.joinedOn ?? (staff ? "" : today)} />
            </Field>
          </div>
        </Card>
      ) : null}

      <div className="flex justify-end gap-3">
        <LinkButton href="/admin/staff" variant="secondary">{staff ? "Back to staff" : "Cancel"}</LinkButton>
        <SubmitButton>{staff ? "Save changes" : "Add staff"}</SubmitButton>
      </div>
    </form>
  );
}
