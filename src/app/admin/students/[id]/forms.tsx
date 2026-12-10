"use client";

import { useActionState, useState } from "react";
import { addParent, deleteStudent, moveToBatch, setStudentStatus, updateParent } from "../actions";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";

const RELATIONS = ["Father", "Mother", "Guardian", "Brother", "Sister"];

export type StatusAction = {
  status: string;
  label: string;
  variant?: "primary" | "secondary" | "danger";
  confirmText?: string;
};

export function StudentStatusActions({ studentId, actions }: { studentId: string; actions: StatusAction[] }) {
  const [state, action] = useActionState(setStudentStatus, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="studentId" value={studentId} />
      <div className="flex flex-wrap justify-end gap-2">
        {actions.map((a) => (
          <SubmitButton
            key={a.status}
            name="status"
            value={a.status}
            variant={a.variant ?? "secondary"}
            size="sm"
            onClick={(ev) => {
              if (a.confirmText && !confirm(a.confirmText)) ev.preventDefault();
            }}
          >
            {a.label}
          </SubmitButton>
        ))}
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function DeleteStudentForm({ studentId, name }: { studentId: string; name: string }) {
  const [state, action] = useActionState(deleteStudent, null);
  return (
    <ConfirmForm action={action} confirmText={`Delete ${name} and their login for good? This can't be undone.`} className="space-y-3">
      <input type="hidden" name="studentId" value={studentId} />
      <FormMessage state={state} />
      <SubmitButton size="sm" variant="danger" pendingText="Deleting...">Delete this student</SubmitButton>
    </ConfirmForm>
  );
}

// The password box is shown by CSS, so resetting the form hides it again.
function LoginFields({ id, checked, error }: { id: string; checked: boolean; error?: string[] }) {
  return (
    <div className="group space-y-3">
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" name="createLogin" defaultChecked={checked} className="size-4 rounded border-slate-300 text-indigo-600" />
        Give this parent a login to see fees, attendance and marks
      </label>
      <div className="hidden group-has-[:checked]:block">
        <Field label="Parent login password" htmlFor={id} error={error} hint="At least 8 characters. They log in with their mobile number and choose their own password at first login.">
          <Input id={id} name="password" type="text" autoComplete="off" minLength={8} />
        </Field>
      </div>
    </div>
  );
}

export function AddParentForm({ studentId }: { studentId: string }) {
  const [state, action] = useActionState(addParent, null);
  const ref = useResetOnSuccess(state);
  const e = state?.errors;
  const v = state?.values;
  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      <input type="hidden" name="studentId" value={studentId} />
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" htmlFor="parent-name" error={e?.name}>
          <Input id="parent-name" name="name" defaultValue={v?.name} required />
        </Field>
        <Field label="Relation" htmlFor="parent-relation" error={e?.relation}>
          <Select id="parent-relation" name="relation" defaultValue={v?.relation ?? "Father"}>
            {RELATIONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        </Field>
        <Field label="Mobile number" htmlFor="parent-phone" error={e?.phone}>
          <Input id="parent-phone" name="phone" type="tel" inputMode="numeric" defaultValue={v?.phone} required />
        </Field>
        <Field label="Email" htmlFor="parent-email" error={e?.email}>
          <Input id="parent-email" name="email" type="email" defaultValue={v?.email} />
        </Field>
      </div>
      <LoginFields id="parent-password" checked={v?.createLogin === "on"} error={e?.password} />
      <div className="flex justify-end">
        <SubmitButton size="sm" variant="secondary">Add parent</SubmitButton>
      </div>
    </form>
  );
}

export function EditParentForm({
  studentId,
  parent,
}: {
  studentId: string;
  parent: { id: string; name: string; phone: string; email: string | null; relation: string; hasLogin: boolean };
}) {
  const [state, action] = useActionState(updateParent, null);
  const e = state?.errors;
  const v = (k: "name" | "phone" | "email" | "relation") => state?.values?.[k] ?? parent[k] ?? "";
  const relations = RELATIONS.includes(parent.relation) ? RELATIONS : [parent.relation, ...RELATIONS];
  const id = (name: string) => `parent-${parent.id}-${name}`;
  return (
    <form action={action} className="mt-3 space-y-3">
      <input type="hidden" name="studentId" value={studentId} />
      <input type="hidden" name="parentId" value={parent.id} />
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" htmlFor={id("name")} error={e?.name}>
          <Input id={id("name")} name="name" defaultValue={v("name")} required />
        </Field>
        <Field label="Relation" htmlFor={id("relation")} error={e?.relation}>
          <Select id={id("relation")} name="relation" defaultValue={v("relation")}>
            {relations.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        </Field>
        <Field label="Mobile number" htmlFor={id("phone")} error={e?.phone} hint={parent.hasLogin ? "Also changes their login mobile." : undefined}>
          <Input id={id("phone")} name="phone" type="tel" inputMode="numeric" defaultValue={v("phone")} required />
        </Field>
        <Field label="Email" htmlFor={id("email")} error={e?.email}>
          <Input id={id("email")} name="email" type="email" defaultValue={v("email")} />
        </Field>
      </div>
      {parent.hasLogin ? null : <LoginFields id={id("password")} checked={state?.values?.createLogin === "on"} error={e?.password} />}
      <div className="flex justify-end">
        <SubmitButton size="sm" variant="secondary">Save parent</SubmitButton>
      </div>
    </form>
  );
}

export function MoveBatchForm({
  studentId,
  enrollmentId,
  studentMode,
  today,
  batches,
}: {
  studentId: string;
  enrollmentId: string;
  studentMode: string | null;
  today: string;
  batches: Array<{ id: string; label: string; mode: string }>;
}) {
  const [state, action] = useActionState(moveToBatch, null);
  const [batchId, setBatchId] = useState("");
  const e = state?.errors;
  const id = (name: string) => `move-${enrollmentId}-${name}`;
  const targetMode = batches.find((b) => b.id === batchId)?.mode;
  const modeDiffers = Boolean(studentMode && targetMode && targetMode !== studentMode);

  return (
    <form action={action} className="mt-3 w-full space-y-3 rounded-lg bg-slate-50 p-3">
      <input type="hidden" name="studentId" value={studentId} />
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="New batch" htmlFor={id("batch")} error={e?.batchId}>
          <Select id={id("batch")} name="batchId" value={batchId} onChange={(ev) => setBatchId(ev.target.value)} required>
            <option value="">Choose a batch</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Start date" htmlFor={id("start")} error={e?.startDate}>
          <Input id={id("start")} name="startDate" type="date" defaultValue={state?.values?.startDate ?? today} required />
        </Field>
      </div>
      {modeDiffers ? (
        <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          <p>This is an {targetMode} batch, but the student is set to {studentMode} classes.</p>
          <label className="mt-1 flex items-center gap-2">
            <input type="checkbox" name="updateMode" defaultChecked className="size-4 rounded border-slate-300 text-indigo-600" />
            Change their class mode to {targetMode}
          </label>
        </div>
      ) : null}
      <div className="flex justify-end">
        <SubmitButton size="sm" variant="secondary" pendingText="Moving...">Move student</SubmitButton>
      </div>
    </form>
  );
}
