"use client";

import { useActionState } from "react";
import { createBook, deleteBook, issueBook, updateBook } from "./actions";
import { StudentPicker } from "../placements/student-picker";
import { Button } from "@/components/ui/button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";

// Checked here too, because a much larger file would be refused before it reached the action.
const MAX_EBOOK_BYTES = 10 * 1024 * 1024;

type BookValues = {
  id: string;
  category: string;
  title: string;
  author: string;
  publisher: string;
  isbn: string;
  shelf: string;
  copiesTotal: string;
  fileUrl: string | null;
  onLoan: number;
};

export function BookForm({ book }: { book?: BookValues }) {
  const [state, action] = useActionState(book ? updateBook : createBook, null);
  const ref = useResetOnSuccess(state);
  const e = state?.errors;
  const val = (name: "category" | "title" | "author" | "publisher" | "isbn" | "shelf" | "copiesTotal", fallback = "") =>
    state?.values?.[name] ?? book?.[name] ?? fallback;
  // A select keeps its first default, so the key remounts it when the saved or refilled value changes.
  const category = val("category", "govt");

  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      {book ? <input type="hidden" name="id" value={book.id} /> : null}
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Title" htmlFor="bk-title" error={e?.title} className="sm:col-span-3">
          <Input id="bk-title" name="title" defaultValue={val("title")} maxLength={250} required />
        </Field>
        <Field label="Category" htmlFor="bk-category" error={e?.category}>
          <Select key={category} id="bk-category" name="category" defaultValue={category}>
            <option value="govt">Govt</option>
            <option value="technical">Technical</option>
          </Select>
        </Field>
        <Field label="Author" htmlFor="bk-author" error={e?.author} className="sm:col-span-2">
          <Input id="bk-author" name="author" defaultValue={val("author")} maxLength={200} />
        </Field>
        <Field label="Publisher" htmlFor="bk-publisher" error={e?.publisher} className="sm:col-span-2">
          <Input id="bk-publisher" name="publisher" defaultValue={val("publisher")} maxLength={200} />
        </Field>
        <Field label="ISBN" htmlFor="bk-isbn" error={e?.isbn}>
          <Input id="bk-isbn" name="isbn" defaultValue={val("isbn")} maxLength={20} />
        </Field>
        <Field label="Shelf" htmlFor="bk-shelf" error={e?.shelf}>
          <Input id="bk-shelf" name="shelf" defaultValue={val("shelf")} maxLength={50} placeholder="e.g. G-1" />
        </Field>
        <Field
          label="Copies"
          htmlFor="bk-copies"
          error={e?.copiesTotal}
          hint={book?.onLoan ? `${book.onLoan} out on loan now` : "Use 0 for an e-book with no printed copy"}
        >
          <Input id="bk-copies" name="copiesTotal" type="number" min={book?.onLoan ?? 0} max={9999} step={1} defaultValue={val("copiesTotal", "1")} required />
        </Field>
        <Field label={book?.fileUrl ? "Replace e-book" : "E-book"} htmlFor="bk-ebook" error={e?.ebook} hint="Optional PDF, up to 10 MB">
          <Input
            id="bk-ebook"
            name="ebook"
            type="file"
            accept="application/pdf,.pdf"
            className="h-auto"
            onChange={(ev) => {
              const file = ev.target.files?.[0];
              ev.target.setCustomValidity(file && file.size > MAX_EBOOK_BYTES ? "Please choose a PDF file up to 10 MB." : "");
            }}
          />
        </Field>
      </div>
      {book?.fileUrl ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <a href={book.fileUrl} target="_blank" rel="noreferrer" className="font-medium text-indigo-600 hover:text-indigo-700">Open current e-book</a>
          <label className="flex items-center gap-1.5 text-slate-600">
            <input type="checkbox" name="removeEbook" className="size-3.5 rounded border-slate-300 text-indigo-600" />
            Remove the e-book
          </label>
        </div>
      ) : null}
      <div className="flex justify-end">
        <SubmitButton size="sm">{book ? "Save changes" : "Add book"}</SubmitButton>
      </div>
    </form>
  );
}

export function IssueForm({ bookId, defaultDue, today }: { bookId: string; defaultDue: string; today: string }) {
  const [state, action] = useActionState(issueBook, null);
  const ref = useResetOnSuccess(state);
  const e = state?.errors;
  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      <input type="hidden" name="bookId" value={bookId} />
      <FormMessage state={state} />
      <Field label="Student" htmlFor="is-student" error={e?.studentId}>
        <StudentPicker id="is-student" state={state} />
      </Field>
      <Field label="Due date" htmlFor="is-due" error={e?.dueOn}>
        <Input id="is-due" name="dueOn" type="date" min={today} defaultValue={state?.values?.dueOn ?? defaultDue} required />
      </Field>
      <div className="flex justify-end">
        <SubmitButton size="sm" pendingText="Issuing...">Issue book</SubmitButton>
      </div>
    </form>
  );
}

export function DeleteBookForm({ bookId, title }: { bookId: string; title: string }) {
  const [state, action] = useActionState(deleteBook, null);
  return (
    <ConfirmForm action={action} confirmText={`Delete "${title}"? Its e-book goes with it.`} className="space-y-3">
      <input type="hidden" name="id" value={bookId} />
      <FormMessage state={state} />
      <Button type="submit" variant="danger" size="sm">Delete this book</Button>
    </ConfirmForm>
  );
}
