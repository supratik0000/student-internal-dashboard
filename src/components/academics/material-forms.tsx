"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";
import { createMaterial, deleteMaterial, updateMaterial } from "@/app/actions/academics";

// Checked here too, because a much larger file would be refused before it reached the action.
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const TOO_LARGE = "Please choose a PDF, Word, Excel, PowerPoint or image file up to 10 MB.";

type MaterialValues = {
  id: string;
  target: string;
  title: string;
  description: string;
  linkUrl: string;
  fileUrl: string | null;
};

export function MaterialForm({
  material,
  courses,
  batches,
}: {
  material?: MaterialValues;
  courses: Array<{ id: string; name: string }>;
  batches: Array<{ id: string; label: string }>;
}) {
  const [state, action] = useActionState(material ? updateMaterial : createMaterial, null);
  const ref = useResetOnSuccess(state);
  const e = state?.errors;
  const val = (name: "target" | "title" | "description" | "linkUrl") => state?.values?.[name] ?? material?.[name] ?? "";
  // A select keeps its first default, so the key remounts it when the value is refilled.
  const target = val("target");

  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      {material ? <input type="hidden" name="id" value={material.id} /> : null}
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Title" htmlFor="mt-title" error={e?.title}>
          <Input id="mt-title" name="title" defaultValue={val("title")} maxLength={200} required />
        </Field>
        <Field label="For" htmlFor="mt-target" error={e?.target} hint="A course reaches every batch in it.">
          <Select key={target} id="mt-target" name="target" defaultValue={target} required>
            <option value="">Choose a course or batch</option>
            {courses.length ? (
              <optgroup label="Whole course">
                {courses.map((c) => (
                  <option key={c.id} value={`course:${c.id}`}>{c.name}</option>
                ))}
              </optgroup>
            ) : null}
            <optgroup label="One batch">
              {batches.map((b) => (
                <option key={b.id} value={`batch:${b.id}`}>{b.label}</option>
              ))}
            </optgroup>
          </Select>
        </Field>
        <Field label="Description" htmlFor="mt-description" error={e?.description} className="sm:col-span-2">
          <Textarea id="mt-description" name="description" defaultValue={val("description")} maxLength={1000} />
        </Field>
        <Field
          label={material?.fileUrl ? "Replace file" : "File"}
          htmlFor="mt-file"
          error={e?.file}
          hint="PDF, Word, Excel, PowerPoint or an image, up to 10 MB. Files open only for people signed in to this app."
        >
          <Input
            id="mt-file"
            name="file"
            type="file"
            accept=".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.webp"
            className="h-auto"
            onChange={(ev) => {
              const file = ev.target.files?.[0];
              ev.target.setCustomValidity(file && file.size > MAX_FILE_BYTES ? TOO_LARGE : "");
            }}
          />
        </Field>
        <Field label="Or a link" htmlFor="mt-link" error={e?.linkUrl} hint="Students leave this app to open a link, such as a video or a shared folder.">
          <Input id="mt-link" name="linkUrl" type="url" defaultValue={val("linkUrl")} maxLength={500} placeholder="https://" />
        </Field>
      </div>
      {material?.fileUrl ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <a href={material.fileUrl} target="_blank" rel="noreferrer" className="font-medium text-indigo-600 hover:text-indigo-700">Open current file</a>
          <label className="flex items-center gap-1.5 text-slate-600">
            <input type="checkbox" name="removeFile" className="size-3.5 rounded border-slate-300 text-indigo-600" />
            Remove the file
          </label>
        </div>
      ) : null}
      <div className="flex justify-end">
        <SubmitButton size="sm">{material ? "Save changes" : "Add material"}</SubmitButton>
      </div>
    </form>
  );
}

export function DeleteMaterialForm({ materialId, title }: { materialId: string; title: string }) {
  const [state, action] = useActionState(deleteMaterial, null);
  return (
    <ConfirmForm action={action} confirmText={`Delete "${title}"? Students will no longer see it, and any uploaded file is removed.`} className="space-y-3">
      <input type="hidden" name="id" value={materialId} />
      <FormMessage state={state} />
      <Button type="submit" variant="danger" size="sm">Delete this material</Button>
    </ConfirmForm>
  );
}
