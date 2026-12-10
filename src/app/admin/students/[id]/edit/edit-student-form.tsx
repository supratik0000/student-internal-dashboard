"use client";

import { useActionState, useState } from "react";
import Image from "next/image";
import { updateStudent } from "../../actions";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { LinkButton } from "@/components/ui/button";

type EditableStudent = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  mode: string | null;
  branchId: string | null;
  branchName: string | null;
  status: string;
  studentCode: string | null;
  dateOfBirth: string | null;
  admissionDate: string | null;
  gender: string | null;
  college: string | null;
  qualification: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  notes: string | null;
  photoUrl: string | null;
  resumeUrl: string | null;
};

type TextField = keyof Omit<EditableStudent, "id" | "branchName" | "status" | "photoUrl" | "resumeUrl">;

export function EditStudentForm({
  today,
  student,
  branches,
  canChangeBranch,
  activeBatches,
}: {
  today: string;
  student: EditableStudent;
  branches: Array<{ id: string; name: string }>;
  canChangeBranch: boolean;
  activeBatches: Array<{ name: string; mode: string }>;
}) {
  const [state, action] = useActionState(updateStudent, null);
  const [mode, setMode] = useState(student.mode ?? "");
  const e = state?.errors;
  const v = (k: TextField) => state?.values?.[k] ?? student[k] ?? "";
  const clash = mode ? activeBatches.find((b) => b.mode !== mode) : undefined;

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="studentId" value={student.id} />
      <FormMessage state={state} />

      <Card>
        <CardHeader title="Login and contact" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Full name" htmlFor="name" error={e?.name}>
            <Input id="name" name="name" defaultValue={v("name")} required />
          </Field>
          <Field label="Mobile number" htmlFor="phone" error={e?.phone} hint="Used to log in.">
            <Input id="phone" name="phone" type="tel" inputMode="numeric" defaultValue={v("phone")} required />
          </Field>
          <Field label="Email" htmlFor="email" error={e?.email}>
            <Input id="email" name="email" type="email" defaultValue={v("email")} />
          </Field>
          <Field
            label="Student ID"
            htmlFor="studentCode"
            error={e?.studentCode}
            hint={student.studentCode ? "Use this to keep the number on an existing ID card." : "Created on admission. Fill this in to keep an existing number."}
          >
            <Input id="studentCode" name="studentCode" defaultValue={v("studentCode")} className="font-mono" />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Admission" />
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <Field
            label="Class mode"
            htmlFor="mode"
            error={e?.mode}
            hint={clash ? `${clash.name} is an ${clash.mode} batch. The student page will offer to fix this.` : undefined}
          >
            <Select id="mode" name="mode" value={mode} onChange={(ev) => setMode(ev.target.value)}>
              {student.mode ? null : <option value="">Not chosen yet</option>}
              <option value="offline">Offline (at the centre)</option>
              <option value="online">Online</option>
            </Select>
          </Field>
          <Field label="Branch" htmlFor="branchId" error={e?.branchId} hint={canChangeBranch ? undefined : "Only a super admin can move a student to another branch."}>
            {canChangeBranch ? (
              <Select id="branchId" name="branchId" defaultValue={v("branchId")}>
                {student.branchId ? null : <option value="">No branch</option>}
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            ) : (
              <Input id="branchId" value={student.branchName ?? "No branch"} disabled readOnly />
            )}
          </Field>
          <Field label="Admission date" htmlFor="admissionDate" error={e?.admissionDate}>
            <Input id="admissionDate" name="admissionDate" type="date" defaultValue={v("admissionDate")} required={student.status === "active"} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Personal details" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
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
          <Field label="College / School" htmlFor="college" error={e?.college}>
            <Input id="college" name="college" defaultValue={v("college")} />
          </Field>
          <Field label="Highest qualification" htmlFor="qualification" error={e?.qualification}>
            <Input id="qualification" name="qualification" defaultValue={v("qualification")} placeholder="e.g. B.Com, 12th" />
          </Field>
          <Field label="Address" htmlFor="address" error={e?.address} className="sm:col-span-2">
            <Textarea id="address" name="address" rows={2} defaultValue={v("address")} />
          </Field>
          <Field label="City" htmlFor="city" error={e?.city}>
            <Input id="city" name="city" defaultValue={v("city")} />
          </Field>
          <Field label="PIN code" htmlFor="pincode" error={e?.pincode}>
            <Input id="pincode" name="pincode" inputMode="numeric" maxLength={6} defaultValue={v("pincode")} />
          </Field>
          <Field label="Notes" htmlFor="notes" error={e?.notes} hint="Only admins see this." className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={3} maxLength={2000} defaultValue={v("notes")} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Photo and resume" description="Choosing a new file replaces the old one when you save." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="space-y-3">
            {student.photoUrl ? (
              <Image src={student.photoUrl} alt="Current photo" width={80} height={80} unoptimized className="size-20 rounded-xl object-cover ring-1 ring-slate-200" />
            ) : null}
            <Field label="Photo" htmlFor="photo" error={e?.photo} hint="PNG, JPG or WebP, up to 2 MB.">
              <Input id="photo" name="photo" type="file" accept="image/png,image/jpeg,image/webp" />
            </Field>
            {student.photoUrl ? (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" name="removePhoto" className="size-4 rounded border-slate-300 text-indigo-600" />
                Remove the photo
              </label>
            ) : null}
          </div>
          <div className="space-y-3">
            {student.resumeUrl ? (
              <a href={student.resumeUrl} target="_blank" rel="noreferrer" className="block text-sm font-medium text-indigo-600 hover:text-indigo-700">Open current resume</a>
            ) : null}
            <Field label="Resume" htmlFor="resume" error={e?.resume} hint="PDF or Word file, up to 5 MB.">
              <Input id="resume" name="resume" type="file" accept=".pdf,.docx" />
            </Field>
            {student.resumeUrl ? (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" name="removeResume" className="size-4 rounded border-slate-300 text-indigo-600" />
                Remove the resume
              </label>
            ) : null}
          </div>
        </div>
      </Card>

      <div className="flex justify-end gap-3">
        <LinkButton href={`/admin/students/${student.id}`} variant="secondary">Cancel</LinkButton>
        <SubmitButton pendingText="Saving changes...">Save changes</SubmitButton>
      </div>
    </form>
  );
}
