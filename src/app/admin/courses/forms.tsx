"use client";

import { useActionState, useId } from "react";
import {
  addSubjects,
  createBatch,
  createCourse,
  createFeePlan,
  deleteSubject,
  renameSubject,
  updateBatch,
  updateCourse,
  updateFeePlan,
} from "./actions";
import { ActionButton } from "@/components/ui/action-button";
import { DAYS, filler } from "@/lib/form-helpers";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";

type Option = { id: string; label: string };

export type CourseValues = {
  id: string;
  name: string;
  code: string | null;
  durationMonths: number | null;
  totalFee: number;
  description: string | null;
};

export function CourseForm({ course }: { course?: CourseValues }) {
  const [state, action] = useActionState(course ? updateCourse : createCourse, null);
  const ref = useResetOnSuccess(course ? null : state);
  const id = useId();
  const e = state?.errors;
  const val = filler(state, course);
  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      <FormMessage state={state} />
      {course ? <input type="hidden" name="id" value={course.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Course name" htmlFor={`${id}-name`} error={e?.name} className="sm:col-span-2">
          <Input id={`${id}-name`} name="name" defaultValue={val("name")} maxLength={120} required />
        </Field>
        <Field label="Short code" htmlFor={`${id}-code`} error={e?.code}>
          <Input id={`${id}-code`} name="code" defaultValue={val("code")} placeholder="e.g. FSWD" maxLength={10} />
        </Field>
        <Field label="Duration (months)" htmlFor={`${id}-duration`} error={e?.durationMonths}>
          <Input id={`${id}-duration`} name="durationMonths" type="number" min={1} max={60} defaultValue={val("durationMonths")} />
        </Field>
        <Field
          label="Full fee (₹)"
          htmlFor={`${id}-fee`}
          error={e?.totalFee}
          hint={course ? "Fee plans keep their own amounts." : "Enter 0 if the fee isn't decided yet."}
        >
          <Input id={`${id}-fee`} name="totalFee" type="number" min={0} step={1} defaultValue={val("totalFee")} required />
        </Field>
        {course ? null : (
          <Field label="Subjects" htmlFor={`${id}-subjects`} error={e?.subjects} hint="Separate with commas" className="sm:col-span-3">
            <Input id={`${id}-subjects`} name="subjects" defaultValue={val("subjects")} placeholder="e.g. Excel, SQL, Power BI" />
          </Field>
        )}
        <Field label="Description" htmlFor={`${id}-desc`} error={e?.description} hint="Shown on the public home page." className="sm:col-span-4">
          <Textarea id={`${id}-desc`} name="description" rows={3} defaultValue={val("description")} maxLength={2000} />
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton size="sm">{course ? "Save course" : "Add course"}</SubmitButton>
      </div>
    </form>
  );
}

export function AddSubjectForm({ courseId }: { courseId: string }) {
  const [state, action] = useActionState(addSubjects, null);
  const ref = useResetOnSuccess(state);
  const id = useId();
  return (
    <form ref={ref} action={action} className="space-y-3 border-t border-slate-100 p-5">
      <FormMessage state={state} />
      <input type="hidden" name="courseId" value={courseId} />
      <Field label="Add subjects" htmlFor={id} error={state?.errors?.names} hint="Separate with commas to add several.">
        <Input id={id} name="names" defaultValue={state?.values?.names} placeholder="e.g. Excel, SQL" required />
      </Field>
      <div className="flex justify-end">
        <SubmitButton size="sm" variant="secondary">Add</SubmitButton>
      </div>
    </form>
  );
}

export function SubjectRow({ subject }: { subject: { id: string; name: string; testCount: number } }) {
  const [state, action] = useActionState(renameSubject, null);
  const message = state?.errors?.name?.[0] ?? (state?.ok ? undefined : state?.message);
  return (
    <li className="flex flex-wrap items-start gap-2 px-5 py-3">
      <form action={action} className="flex min-w-0 flex-1 basis-56 items-start gap-2">
        <input type="hidden" name="id" value={subject.id} />
        <div className="min-w-0 flex-1">
          <Input name="name" aria-label="Subject name" defaultValue={state?.values?.name ?? subject.name} maxLength={80} required />
          {message ? <p role="alert" className="mt-1 text-xs text-red-600">{message}</p> : null}
        </div>
        <SubmitButton size="sm" variant="secondary" className="mt-1">Rename</SubmitButton>
      </form>
      <div className="mt-1">
        {subject.testCount ? (
          <p className="text-xs text-slate-500">Used by {subject.testCount} {subject.testCount === 1 ? "test" : "tests"}</p>
        ) : (
          <ActionButton action={deleteSubject} fields={{ id: subject.id }} confirmText={`Delete the subject ${subject.name}?`} variant="danger">
            Delete
          </ActionButton>
        )}
      </div>
    </li>
  );
}

export type FeePlanValues = {
  id: string;
  name: string;
  type: string;
  totalAmount: number;
  instalmentCount: number;
  advanceAmount: number;
};

// The two conditional fields react to the Type dropdown with CSS, which also keeps
// them right after the form resets itself.
export function FeePlanForm({ courseId, plan }: { courseId: string; plan?: FeePlanValues }) {
  const [state, action] = useActionState(plan ? updateFeePlan : createFeePlan, null);
  const ref = useResetOnSuccess(plan ? null : state);
  const id = useId();
  const e = state?.errors;
  const val = filler(state, plan);
  return (
    <form ref={ref} action={action} className="group space-y-3 p-5">
      <FormMessage state={state} />
      <input type="hidden" name="courseId" value={courseId} />
      {plan ? <input type="hidden" name="id" value={plan.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Plan name" htmlFor={`${id}-name`} error={e?.name} className="lg:col-span-2">
          <Input id={`${id}-name`} name="name" defaultValue={val("name")} placeholder="e.g. 3 Instalments" maxLength={80} required />
        </Field>
        <Field label="Type" htmlFor={`${id}-type`} error={e?.type}>
          <Select id={`${id}-type`} name="type" defaultValue={val("type", "instalments")}>
            <option value="one_time">One-time</option>
            <option value="instalments">Instalments</option>
            <option value="monthly">Monthly</option>
            <option value="advance">Advance</option>
          </Select>
        </Field>
        <Field label="Total (₹)" htmlFor={`${id}-total`} error={e?.totalAmount}>
          <Input id={`${id}-total`} name="totalAmount" type="number" min={1} step={1} defaultValue={val("totalAmount")} required />
        </Field>
        <Field
          label="No. of parts"
          htmlFor={`${id}-count`}
          error={e?.instalmentCount}
          className="group-has-[option[value^=one]:checked]:hidden"
        >
          <Input id={`${id}-count`} name="instalmentCount" type="number" min={1} max={36} defaultValue={val("instalmentCount", "3")} />
        </Field>
        <Field
          label="Advance (₹)"
          htmlFor={`${id}-advance`}
          error={e?.advanceAmount}
          className="hidden group-has-[option[value=advance]:checked]:block"
        >
          <Input id={`${id}-advance`} name="advanceAmount" type="number" min={0} step={1} defaultValue={val("advanceAmount")} />
        </Field>
      </div>
      <p className="text-xs text-slate-500">
        One part is due each month from the student&apos;s start date. Instalment and monthly plans split the total equally.
        An advance plan takes the advance first and splits the rest across the remaining parts.
        {plan ? " Changes apply to new enrollments. Dues already created stay as they are." : ""}
      </p>
      <div className="flex justify-end">
        <SubmitButton size="sm" variant="secondary">{plan ? "Save plan" : "Add fee plan"}</SubmitButton>
      </div>
    </form>
  );
}

export type BatchOptions = {
  courses: Option[];
  branches: Option[];
  teachers: Option[];
  sessions: Option[];
  currentSessionId: string | null;
  // A branch admin's batches always stay in their branch.
  branchLocked: boolean;
};

export type BatchValues = {
  id: string;
  courseId: string;
  name: string;
  mode: string;
  branchId: string | null;
  teacherId: string | null;
  sessionId: string | null;
  days: string[];
  startTime: string | null;
  endTime: string | null;
  startDate: string | null;
  endDate: string | null;
  capacity: number | null;
  meetLink: string | null;
  classroomUrl: string | null;
};

export function BatchForm({ batch, options, courseId }: { batch?: BatchValues; options: BatchOptions; courseId?: string }) {
  const [state, action] = useActionState(batch ? updateBatch : createBatch, null);
  const ref = useResetOnSuccess(batch ? null : state);
  const id = useId();
  const e = state?.errors;
  // Times come back from the database with seconds, which a time input would show.
  const val = filler(state, batch && { ...batch, startTime: batch.startTime?.slice(0, 5), endTime: batch.endTime?.slice(0, 5) });
  const typedDays = state?.values?.days;
  const days = typedDays === undefined ? (batch?.days ?? []) : typedDays.split(",");
  const { courses, branches, teachers, sessions, currentSessionId, branchLocked } = options;
  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      <FormMessage state={state} />
      {batch ? <input type="hidden" name="id" value={batch.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Course" htmlFor={`${id}-course`} error={e?.courseId}>
          <Select id={`${id}-course`} name="courseId" defaultValue={val("courseId", courseId)} required>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Batch name" htmlFor={`${id}-name`} error={e?.name}>
          <Input id={`${id}-name`} name="name" defaultValue={val("name")} placeholder="e.g. Morning Batch" maxLength={120} required />
        </Field>
        <Field label="Mode" htmlFor={`${id}-mode`} error={e?.mode}>
          <Select id={`${id}-mode`} name="mode" defaultValue={val("mode", "offline")}>
            <option value="offline">Offline</option>
            <option value="online">Online</option>
          </Select>
        </Field>
        <Field label="Branch" htmlFor={`${id}-branch`} error={e?.branchId}>
          <Select id={`${id}-branch`} name="branchId" defaultValue={val("branchId", batch ? "" : branches[0]?.id)}>
            {branchLocked ? null : <option value="">No branch</option>}
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Teacher" htmlFor={`${id}-teacher`} error={e?.teacherId}>
          <Select id={`${id}-teacher`} name="teacherId" defaultValue={val("teacherId")}>
            <option value="">Not assigned</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Session" htmlFor={`${id}-session`} error={e?.sessionId}>
          <Select id={`${id}-session`} name="sessionId" defaultValue={val("sessionId", batch ? "" : (currentSessionId ?? ""))}>
            <option value="">No session</option>
            {sessions.map((sess) => (
              <option key={sess.id} value={sess.id}>{sess.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Starts at" htmlFor={`${id}-start`} error={e?.startTime}>
          <Input id={`${id}-start`} name="startTime" type="time" defaultValue={val("startTime")} />
        </Field>
        <Field label="Ends at" htmlFor={`${id}-end`} error={e?.endTime}>
          <Input id={`${id}-end`} name="endTime" type="time" defaultValue={val("endTime")} />
        </Field>
        <Field label="Start date" htmlFor={`${id}-sdate`} error={e?.startDate}>
          <Input id={`${id}-sdate`} name="startDate" type="date" defaultValue={val("startDate")} />
        </Field>
        <Field label="End date" htmlFor={`${id}-edate`} error={e?.endDate}>
          <Input id={`${id}-edate`} name="endDate" type="date" defaultValue={val("endDate")} />
        </Field>
        <Field label="Seats" htmlFor={`${id}-cap`} error={e?.capacity}>
          <Input id={`${id}-cap`} name="capacity" type="number" min={1} max={1000} defaultValue={val("capacity")} />
        </Field>
        <Field label="Google Meet link (online)" htmlFor={`${id}-meet`} error={e?.meetLink} className="sm:col-span-2">
          <Input id={`${id}-meet`} name="meetLink" type="url" defaultValue={val("meetLink")} placeholder="https://meet.google.com/..." />
        </Field>
        <Field label="Google Classroom link" htmlFor={`${id}-classroom`} error={e?.classroomUrl} className="sm:col-span-2">
          <Input id={`${id}-classroom`} name="classroomUrl" type="url" defaultValue={val("classroomUrl")} placeholder="https://classroom.google.com/..." />
        </Field>
      </div>
      <fieldset>
        <legend className="text-sm font-medium text-slate-700">Days</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {DAYS.map((d) => (
            <label key={d} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm ring-1 ring-slate-200 has-[:checked]:bg-indigo-50 has-[:checked]:ring-indigo-300">
              <input type="checkbox" name="days" value={d} defaultChecked={days.includes(d)} className="size-3.5 rounded border-slate-300 text-indigo-600" />
              {d}
            </label>
          ))}
        </div>
        {e?.days ? <p className="mt-1.5 text-xs text-red-600">{e.days[0]}</p> : null}
      </fieldset>
      <div className="flex justify-end">
        <SubmitButton size="sm">{batch ? "Save batch" : "Add batch"}</SubmitButton>
      </div>
    </form>
  );
}
