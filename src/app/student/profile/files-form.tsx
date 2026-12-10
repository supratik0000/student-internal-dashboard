"use client";

import { useActionState } from "react";
import Image from "next/image";
import { saveMyFiles } from "../actions";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";

export function FilesForm({ photoUrl, resumeUrl }: { photoUrl: string | null; resumeUrl: string | null }) {
  const [state, action] = useActionState(saveMyFiles, null);
  const ref = useResetOnSuccess(state);
  const e = state?.errors;

  return (
    <form ref={ref} action={action} className="space-y-4">
      <FormMessage state={state} />
      {photoUrl ? (
        <Image src={photoUrl} alt="Your photo" width={80} height={80} unoptimized className="size-20 rounded-xl object-cover ring-1 ring-slate-200" />
      ) : null}
      <Field label={photoUrl ? "Change photo" : "Photo"} htmlFor="photo" error={e?.photo} hint="PNG, JPG or WebP, up to 2 MB. Used on your ID card.">
        <Input id="photo" name="photo" type="file" accept="image/png,image/jpeg,image/webp" />
      </Field>
      {photoUrl ? (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="removePhoto" className="size-4 rounded border-slate-300 text-indigo-600" />
          Remove my photo
        </label>
      ) : null}
      {resumeUrl ? (
        <a href={resumeUrl} target="_blank" rel="noreferrer" className="block text-sm font-medium text-indigo-600 hover:text-indigo-700">Open my resume</a>
      ) : null}
      <Field label={resumeUrl ? "Change resume" : "Resume"} htmlFor="resume" error={e?.resume} hint="PDF or Word file, up to 5 MB.">
        <Input id="resume" name="resume" type="file" accept=".pdf,.docx" />
      </Field>
      {resumeUrl ? (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="removeResume" className="size-4 rounded border-slate-300 text-indigo-600" />
          Remove my resume
        </label>
      ) : null}
      <div className="flex justify-end">
        <SubmitButton size="sm" variant="secondary" pendingText="Uploading...">Save files</SubmitButton>
      </div>
    </form>
  );
}
