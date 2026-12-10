"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";
import { createNotice, deleteNotice, updateNotice } from "./actions";

type NoticeValues = { id: string; title: string; body: string; audience: string; target: string };

export function NoticeForm({
  notice,
  branches,
  batches,
  wholeCentre,
}: {
  notice?: NoticeValues;
  branches: Array<{ id: string; name: string }>;
  batches: Array<{ id: string; label: string }>;
  // A branch admin can only post to their own branch and its batches.
  wholeCentre: boolean;
}) {
  const [state, action] = useActionState(notice ? updateNotice : createNotice, null);
  const ref = useResetOnSuccess(state);
  const e = state?.errors;
  const val = (name: "title" | "body" | "audience" | "target", fallback = "") => state?.values?.[name] ?? notice?.[name] ?? fallback;
  // A select keeps its first default, so the key remounts it when the value is refilled.
  const audience = val("audience", "all");
  const target = val("target", wholeCentre ? "all" : "");

  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      {notice ? <input type="hidden" name="id" value={notice.id} /> : null}
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Who it's for" htmlFor="nt-audience" error={e?.audience}>
          <Select key={audience} id="nt-audience" name="audience" defaultValue={audience}>
            <option value="all">Everyone</option>
            <option value="students">Students</option>
            <option value="parents">Parents</option>
            <option value="teachers">Teachers</option>
          </Select>
        </Field>
        <Field label="Where it goes" htmlFor="nt-target" error={e?.target} hint="A branch or batch notice shows only to the people in it.">
          <Select key={target} id="nt-target" name="target" defaultValue={target} required>
            {wholeCentre ? <option value="all">Whole centre</option> : <option value="">Choose where this goes</option>}
            {branches.length ? (
              <optgroup label="One branch">
                {branches.map((b) => (
                  <option key={b.id} value={`branch:${b.id}`}>{b.name}</option>
                ))}
              </optgroup>
            ) : null}
            {batches.length ? (
              <optgroup label="One batch">
                {batches.map((b) => (
                  <option key={b.id} value={`batch:${b.id}`}>{b.label}</option>
                ))}
              </optgroup>
            ) : null}
          </Select>
        </Field>
        <Field label="Title" htmlFor="nt-title" error={e?.title} className="sm:col-span-2">
          <Input id="nt-title" name="title" defaultValue={val("title")} maxLength={200} required />
        </Field>
        <Field label="Notice" htmlFor="nt-body" error={e?.body} className="sm:col-span-2">
          <Textarea id="nt-body" name="body" defaultValue={val("body")} maxLength={4000} rows={5} required />
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton size="sm" pendingText="Saving...">{notice ? "Save changes" : "Publish notice"}</SubmitButton>
      </div>
    </form>
  );
}

export function DeleteNoticeForm({ noticeId, title }: { noticeId: string; title: string }) {
  const [state, action] = useActionState(deleteNotice, null);
  return (
    <ConfirmForm action={action} confirmText={`Delete "${title}"? Nobody will see it any more.`} className="space-y-3">
      <input type="hidden" name="id" value={noticeId} />
      <FormMessage state={state} />
      <Button type="submit" variant="danger" size="sm">Delete this notice</Button>
    </ConfirmForm>
  );
}
