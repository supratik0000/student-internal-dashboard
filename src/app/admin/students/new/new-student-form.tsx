"use client";

import { useActionState, useState } from "react";
import { createStudent } from "../actions";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Button, LinkButton } from "@/components/ui/button";

type Option = { id: string; label: string; courseId: string };

export function NewStudentForm({
  today,
  branches,
  batches,
  plans,
}: {
  today: string;
  branches: Array<{ id: string; name: string }>;
  batches: Array<Option & { mode: string }>;
  plans: Option[];
}) {
  const [state, action] = useActionState(createStudent, null);
  const e = state?.errors;
  const v = state?.values;
  const [mode, setMode] = useState("offline");
  const [batchId, setBatchId] = useState("");
  const [planId, setPlanId] = useState("");
  const batch = batches.find((b) => b.id === batchId);
  const coursePlans = plans.filter((p) => p.courseId === batch?.courseId);

  return (
    <form action={action} className="space-y-6">
      <FormMessage state={state} />

      <Card>
        <CardHeader title="Student details" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Full name" htmlFor="name" error={e?.name}>
            <Input id="name" name="name" defaultValue={v?.name} required />
          </Field>
          <Field label="Mobile number" htmlFor="phone" error={e?.phone} hint="Used to log in.">
            <Input id="phone" name="phone" type="tel" inputMode="numeric" defaultValue={v?.phone} required />
          </Field>
          <Field label="Login password" htmlFor="password" error={e?.password} hint="At least 8 characters. Share it with the student. They choose their own at first login.">
            <Input id="password" name="password" type="text" autoComplete="off" minLength={8} required />
          </Field>
          <Field label="Email (optional)" htmlFor="email" error={e?.email}>
            <Input id="email" name="email" type="email" defaultValue={v?.email} />
          </Field>
          <Field label="Class mode" htmlFor="mode" error={e?.mode}>
            <Select id="mode" name="mode" value={mode} onChange={(ev) => setMode(ev.target.value)}>
              <option value="offline">Offline (at the centre)</option>
              <option value="online">Online</option>
            </Select>
          </Field>
          {branches.length ? (
            <Field label="Branch" htmlFor="branchId" error={e?.branchId}>
              <Select id="branchId" name="branchId" defaultValue={v?.branchId ?? branches[0].id}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label="Date of birth" htmlFor="dateOfBirth" error={e?.dateOfBirth}>
            <Input id="dateOfBirth" name="dateOfBirth" type="date" max={today} defaultValue={v?.dateOfBirth} />
          </Field>
          <Field label="Gender" htmlFor="gender" error={e?.gender}>
            <Select id="gender" name="gender" defaultValue={v?.gender ?? ""}>
              <option value="">Prefer not to say</option>
              <option>Female</option>
              <option>Male</option>
              <option>Other</option>
            </Select>
          </Field>
          <Field label="College / School" htmlFor="college" error={e?.college}>
            <Input id="college" name="college" defaultValue={v?.college} />
          </Field>
          <Field label="Highest qualification" htmlFor="qualification" error={e?.qualification}>
            <Input id="qualification" name="qualification" defaultValue={v?.qualification} placeholder="e.g. B.Com, 12th" />
          </Field>
          <Field label="City" htmlFor="city" error={e?.city}>
            <Input id="city" name="city" defaultValue={v?.city} />
          </Field>
          <Field label="Address" htmlFor="address" error={e?.address} className="sm:col-span-2">
            <Textarea id="address" name="address" rows={2} defaultValue={v?.address} />
          </Field>
          <Field label="PIN code" htmlFor="pincode" error={e?.pincode}>
            <Input id="pincode" name="pincode" inputMode="numeric" maxLength={6} defaultValue={v?.pincode} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Admission" description="Pick a batch to admit the student now. Leave it empty to keep the admission pending." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Batch" htmlFor="batchId" error={e?.batchId}>
            <Select
              id="batchId"
              name="batchId"
              value={batchId}
              onChange={(ev) => {
                setBatchId(ev.target.value);
                setPlanId("");
              }}
            >
              <option value="">No batch yet</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>{b.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Fee plan" htmlFor="feePlanId" error={e?.feePlanId} hint={batchId ? "Creates the fee dues automatically." : "Choose a batch first."}>
            <Select id="feePlanId" name="feePlanId" disabled={!batchId} value={planId} onChange={(ev) => setPlanId(ev.target.value)}>
              <option value="">No fee plan</option>
              {coursePlans.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Discount (₹)" htmlFor="discount" error={e?.discount} hint={planId ? "Taken off the whole fee and shared across the dues." : "Choose a fee plan first."}>
            <Input id="discount" name="discount" type="number" min={0} step={1} placeholder="0" disabled={!planId} defaultValue={v?.discount} />
          </Field>
          <Field label="Admission / start date" htmlFor="admissionDate" error={e?.admissionDate}>
            <Input id="admissionDate" name="admissionDate" type="date" defaultValue={v?.admissionDate ?? today} required />
          </Field>
          {batch && batch.mode !== mode ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200 sm:col-span-2">
              <p>This is an {batch.mode} batch, but the student is set to {mode} classes.</p>
              <Button type="button" variant="secondary" size="sm" onClick={() => setMode(batch.mode)}>
                Change class mode to {batch.mode}
              </Button>
            </div>
          ) : null}
        </div>
      </Card>

      <Card>
        <CardHeader title="Parent / guardian (optional)" description="You can add more parents later from the student's page. A mobile number already on record links to that parent, so brothers and sisters share one login." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Name" htmlFor="parentName" error={e?.parentName}>
            <Input id="parentName" name="parentName" defaultValue={v?.parentName} />
          </Field>
          <Field label="Relation" htmlFor="parentRelation" error={e?.parentRelation}>
            <Select id="parentRelation" name="parentRelation" defaultValue={v?.parentRelation ?? "Father"}>
              <option>Father</option>
              <option>Mother</option>
              <option>Guardian</option>
              <option>Brother</option>
              <option>Sister</option>
            </Select>
          </Field>
          <Field label="Mobile number" htmlFor="parentPhone" error={e?.parentPhone}>
            <Input id="parentPhone" name="parentPhone" type="tel" inputMode="numeric" defaultValue={v?.parentPhone} />
          </Field>
          <Field label="Email" htmlFor="parentEmail" error={e?.parentEmail}>
            <Input id="parentEmail" name="parentEmail" type="email" defaultValue={v?.parentEmail} />
          </Field>
          <div className="group space-y-3 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" name="parentLogin" defaultChecked={v?.parentLogin === "on"} className="size-4 rounded border-slate-300 text-indigo-600" />
              Give this parent a login to see fees, attendance and marks
            </label>
            <div className="hidden max-w-sm group-has-[:checked]:block">
              <Field label="Parent login password" htmlFor="parentPassword" error={e?.parentPassword} hint="At least 8 characters. They log in with their mobile number and choose their own password at first login.">
                <Input id="parentPassword" name="parentPassword" type="text" autoComplete="off" minLength={8} />
              </Field>
            </div>
          </div>
        </div>
      </Card>

      <div className="flex justify-end gap-3">
        <LinkButton href="/admin/students" variant="secondary">Cancel</LinkButton>
        <SubmitButton pendingText="Saving student...">Save student</SubmitButton>
      </div>
    </form>
  );
}
