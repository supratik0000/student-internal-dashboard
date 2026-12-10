"use client";

import { useActionState } from "react";
import { createNotice, createPlacement, setNoticeStage, updateNotice, updatePlacement, type StudentMatch } from "./actions";
import { JOB_STAGES, JOB_TYPES } from "./stages";
import { StudentPicker } from "./student-picker";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";

type PlacementValues = {
  id: string;
  student: StudentMatch;
  companyName: string;
  jobRole: string;
  packageLpa: string;
  placedOn: string;
};

export function PlacementForm({ placement }: { placement?: PlacementValues }) {
  const [state, action] = useActionState(placement ? updatePlacement : createPlacement, null);
  const ref = useResetOnSuccess(state);
  const e = state?.errors;
  const val = (name: "companyName" | "jobRole" | "packageLpa" | "placedOn") =>
    state?.values?.[name] ?? placement?.[name] ?? "";

  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      {placement ? <input type="hidden" name="id" value={placement.id} /> : null}
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Student" htmlFor="pl-student" error={e?.studentId} className="sm:col-span-2">
          <StudentPicker id="pl-student" state={state} initial={placement?.student} />
        </Field>
        <Field label="Company" htmlFor="pl-company" error={e?.companyName}>
          <Input id="pl-company" name="companyName" defaultValue={val("companyName")} maxLength={150} required />
        </Field>
        <Field label="Role" htmlFor="pl-role" error={e?.jobRole}>
          <Input id="pl-role" name="jobRole" defaultValue={val("jobRole")} maxLength={150} placeholder="e.g. Junior Developer" />
        </Field>
        <Field label="Package (lakhs per year)" htmlFor="pl-package" error={e?.packageLpa}>
          <Input id="pl-package" name="packageLpa" defaultValue={val("packageLpa")} inputMode="decimal" placeholder="e.g. 3.6" />
        </Field>
        <Field label="Date placed" htmlFor="pl-date" error={e?.placedOn}>
          <Input id="pl-date" name="placedOn" type="date" defaultValue={val("placedOn")} />
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton size="sm">{placement ? "Save changes" : "Add placed student"}</SubmitButton>
      </div>
    </form>
  );
}

type NoticeValues = {
  id: string;
  type: string;
  title: string;
  organisation: string;
  description: string;
  location: string;
  applyLink: string;
  status: string;
  lastDate: string;
  admitCardDate: string;
  admitCardLink: string;
  examDate: string;
  resultDate: string;
};

export function NoticeForm({ notice }: { notice?: NoticeValues }) {
  const [state, action] = useActionState(notice ? updateNotice : createNotice, null);
  const ref = useResetOnSuccess(state);
  const e = state?.errors;
  const val = (name: Exclude<keyof NoticeValues, "id">, fallback = "") =>
    state?.values?.[name] ?? notice?.[name] ?? fallback;
  // A select keeps its first default, so the key remounts it when the saved or refilled value changes.
  const type = val("type", "private");
  const status = val("status", "upcoming");

  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      {notice ? <input type="hidden" name="id" value={notice.id} /> : null}
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Type" htmlFor="jn-type" error={e?.type}>
          <Select key={type} id="jn-type" name="type" defaultValue={type}>
            {JOB_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Stage" htmlFor="jn-status" error={e?.status}>
          <Select key={status} id="jn-status" name="status" defaultValue={status}>
            {JOB_STAGES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Title" htmlFor="jn-title" error={e?.title} className="sm:col-span-2">
          <Input id="jn-title" name="title" defaultValue={val("title")} maxLength={200} placeholder="e.g. SSC CGL 2026" required />
        </Field>
        <Field label="Organisation" htmlFor="jn-org" error={e?.organisation} className="sm:col-span-2">
          <Input id="jn-org" name="organisation" defaultValue={val("organisation")} maxLength={200} required />
        </Field>
        <Field label="Location" htmlFor="jn-location" error={e?.location} className="sm:col-span-2">
          <Input id="jn-location" name="location" defaultValue={val("location")} maxLength={200} />
        </Field>
        <Field label="Description" htmlFor="jn-desc" error={e?.description} className="sm:col-span-4">
          <Textarea id="jn-desc" name="description" defaultValue={val("description")} maxLength={5000} rows={4} />
        </Field>
        <Field label="Apply link" htmlFor="jn-apply" error={e?.applyLink} className="sm:col-span-2">
          <Input id="jn-apply" name="applyLink" type="url" defaultValue={val("applyLink")} placeholder="https://..." />
        </Field>
        <Field
          label="Last date"
          htmlFor="jn-last"
          error={e?.lastDate}
          hint="Last day to apply. After this, an Upcoming or Live notice shows as closed."
          className="sm:col-span-2"
        >
          <Input id="jn-last" name="lastDate" type="date" defaultValue={val("lastDate")} />
        </Field>
        <Field label="Admit card date" htmlFor="jn-admit-date" error={e?.admitCardDate}>
          <Input id="jn-admit-date" name="admitCardDate" type="date" defaultValue={val("admitCardDate")} />
        </Field>
        <Field label="Admit card link" htmlFor="jn-admit-link" error={e?.admitCardLink} className="sm:col-span-3">
          <Input id="jn-admit-link" name="admitCardLink" type="url" defaultValue={val("admitCardLink")} placeholder="https://..." />
        </Field>
        <Field label="Exam date" htmlFor="jn-exam" error={e?.examDate}>
          <Input id="jn-exam" name="examDate" type="date" defaultValue={val("examDate")} />
        </Field>
        <Field label="Result date" htmlFor="jn-result" error={e?.resultDate}>
          <Input id="jn-result" name="resultDate" type="date" defaultValue={val("resultDate")} />
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton size="sm">{notice ? "Save changes" : "Add job notice"}</SubmitButton>
      </div>
    </form>
  );
}

// Saves as soon as a new stage is picked.
export function NoticeStageForm({ id, status }: { id: string; status: string }) {
  return (
    <form action={setNoticeStage}>
      <input type="hidden" name="id" value={id} />
      <select
        key={status}
        name="status"
        defaultValue={status}
        aria-label="Move to stage"
        className="h-8 rounded-lg border-0 bg-white px-2 text-xs text-slate-900 ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-indigo-600"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      >
        {JOB_STAGES.map((t) => (
          <option key={t.value} value={t.value}>{t.label}</option>
        ))}
      </select>
    </form>
  );
}
