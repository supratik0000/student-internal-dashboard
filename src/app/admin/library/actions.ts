"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { and, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { canAccessBranch } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import type { Tx } from "@/lib/domain/codes";
import { canReachStudent } from "@/lib/data/jobs";
import { deleteUpload, saveUpload, UploadError } from "@/lib/files";
import { todayIST } from "@/lib/format";
import { fieldErrors, formFields, optionalText, submittedValues, uuid, type FormState } from "@/lib/validation";

// Thrown inside the actions below with a message that is safe to show on screen.
class LibraryError extends Error {}

function failure(err: unknown, fallback: string, formData: FormData): FormState {
  const values = submittedValues(formData);
  if (err instanceof UploadError) return { ok: false, message: err.message, errors: { ebook: [err.message] }, values };
  return { ok: false, message: err instanceof LibraryError ? err.message : fallback, values };
}

// Holds the book's row until the transaction ends, so loans of one book run one at a time
// and two staff members can't both take the last copy.
async function lockBook(tx: Tx, bookId: string) {
  const [book] = await tx
    .select({ copiesTotal: s.libraryBooks.copiesTotal, fileUrl: s.libraryBooks.fileUrl })
    .from(s.libraryBooks)
    .where(eq(s.libraryBooks.id, bookId))
    .for("update")
    .limit(1);
  if (!book) throw new LibraryError("This book no longer exists.");
  return book;
}

async function openLoans(tx: Tx, bookId: string) {
  const [row] = await tx
    .select({ n: count() })
    .from(s.bookIssues)
    .where(and(eq(s.bookIssues.bookId, bookId), isNull(s.bookIssues.returnedOn)));
  return row.n;
}

// Brings the stored count in line with the loan records. Call with the book locked.
async function syncAvailable(tx: Tx, bookId: string, copiesTotal: number) {
  const out = await openLoans(tx, bookId);
  await tx
    .update(s.libraryBooks)
    .set({ copiesAvailable: Math.max(copiesTotal - out, 0) })
    .where(eq(s.libraryBooks.id, bookId));
}

const bookSchema = z.object({
  category: z.enum(s.bookCategory.enumValues),
  title: z.string().trim().min(2, "Enter the book title").max(250),
  author: optionalText,
  publisher: optionalText,
  isbn: z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/[\s-]/g, "").toUpperCase() || undefined : v),
    z.string().regex(/^(\d{9}[\dX]|\d{13})$/, "Enter a 10 or 13 digit ISBN").optional(),
  ),
  shelf: optionalText,
  copiesTotal: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number({ error: "Enter the number of copies" }).int("Whole numbers only").min(0).max(9999),
  ),
});

function bookRow(b: z.infer<typeof bookSchema>) {
  return {
    category: b.category,
    title: b.title,
    author: b.author ?? null,
    publisher: b.publisher ?? null,
    isbn: b.isbn ?? null,
    shelf: b.shelf ?? null,
    copiesTotal: b.copiesTotal,
  };
}

function ebookFile(formData: FormData) {
  const file = formData.get("ebook");
  return file instanceof File && file.size > 0 ? file : null;
}

// The catalogue is shared by the whole centre, so books have no branch to check.
export async function createBook(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const parsed = bookSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);

  const file = ebookFile(formData);
  let fileUrl: string | null = null;
  try {
    if (file) fileUrl = await saveUpload(file, "ebook", { uploadedBy: user.id });
    await db.insert(s.libraryBooks).values({ ...bookRow(parsed.data), fileUrl, copiesAvailable: parsed.data.copiesTotal });
  } catch (err) {
    await deleteUpload(fileUrl);
    return failure(err, "Could not add the book. Please try again.", formData);
  }
  refresh();
  return { ok: true, message: "Book added." };
}

export async function updateBook(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "This book no longer exists." };
  const parsed = bookSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);

  const file = ebookFile(formData);
  const removeEbook = formData.get("removeEbook") === "on";
  let newUrl: string | null = null;
  let oldUrl: string | null = null;
  try {
    if (file) newUrl = await saveUpload(file, "ebook", { uploadedBy: user.id });
    await db.transaction(async (tx) => {
      const book = await lockBook(tx, id.data);
      const out = await openLoans(tx, id.data);
      if (parsed.data.copiesTotal < out) {
        throw new LibraryError(`${out} ${out === 1 ? "copy is" : "copies are"} out on loan, so the total can't be lower than that.`);
      }
      const replacing = file !== null || removeEbook;
      await tx
        .update(s.libraryBooks)
        .set({
          ...bookRow(parsed.data),
          copiesAvailable: parsed.data.copiesTotal - out,
          fileUrl: replacing ? newUrl : book.fileUrl,
        })
        .where(eq(s.libraryBooks.id, id.data));
      if (replacing) oldUrl = book.fileUrl;
    });
  } catch (err) {
    await deleteUpload(newUrl);
    return failure(err, "Could not save the book. Please try again.", formData);
  }
  await deleteUpload(oldUrl);
  refresh();
  return { ok: true, message: "Book saved." };
}

export async function deleteBook(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "This book no longer exists." };

  let fileUrl: string | null = null;
  try {
    await db.transaction(async (tx) => {
      const book = await lockBook(tx, id.data);
      if ((await openLoans(tx, id.data)) > 0) {
        throw new LibraryError("This book is out on loan. Record its return before deleting it.");
      }
      const [loan] = await tx.select({ id: s.bookIssues.id }).from(s.bookIssues).where(eq(s.bookIssues.bookId, id.data)).limit(1);
      if (loan) throw new LibraryError("This book has loan records, so it can't be deleted. Set its copies to 0 to take it off the shelf.");
      await tx.delete(s.libraryBooks).where(eq(s.libraryBooks.id, id.data));
      fileUrl = book.fileUrl;
    });
  } catch (err) {
    return failure(err, "Could not delete the book. Please try again.", formData);
  }
  await deleteUpload(fileUrl);
  redirect("/admin/library");
}

const issueSchema = z.object({
  bookId: uuid,
  studentId: z.uuid("Search for the student and choose one from the list"),
  dueOn: z.iso.date("Choose the due date"),
});

export async function issueBook(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  if (!(await canReachStudent(user, formData.get("studentId")))) {
    return { ok: false, message: "That student could not be found.", values: submittedValues(formData) };
  }
  const parsed = issueSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { bookId, studentId, dueOn } = parsed.data;

  const today = todayIST();
  if (dueOn < today) {
    return { ok: false, message: "The due date can't be in the past.", errors: { dueOn: ["Choose today or a later date"] }, values: submittedValues(formData) };
  }

  try {
    await db.transaction(async (tx) => {
      const book = await lockBook(tx, bookId);
      if ((await openLoans(tx, bookId)) >= book.copiesTotal) {
        throw new LibraryError("No copies of this book are left to issue.");
      }
      const [student] = await tx
        .select({ status: s.students.status })
        .from(s.students)
        .where(eq(s.students.id, studentId))
        .limit(1);
      if (student?.status !== "active" && student?.status !== "completed") {
        throw new LibraryError("Only active or completed students can borrow books.");
      }
      const [held] = await tx
        .select({ id: s.bookIssues.id })
        .from(s.bookIssues)
        .where(and(eq(s.bookIssues.bookId, bookId), eq(s.bookIssues.studentId, studentId), isNull(s.bookIssues.returnedOn)))
        .limit(1);
      if (held) throw new LibraryError("This student already has a copy of this book.");

      await tx.insert(s.bookIssues).values({ bookId, studentId, issuedOn: today, dueOn });
      await syncAvailable(tx, bookId, book.copiesTotal);
    });
  } catch (err) {
    return failure(err, "Could not issue the book. Please try again.", formData);
  }
  refresh();
  return { ok: true, message: "Book issued." };
}

export async function returnBook(formData: FormData) {
  const user = await requireAdmin();
  const issueId = uuid.parse(formData.get("issueId"));
  const [issue] = await db
    .select({ bookId: s.bookIssues.bookId, branchId: s.students.branchId })
    .from(s.bookIssues)
    .innerJoin(s.students, eq(s.students.id, s.bookIssues.studentId))
    .where(eq(s.bookIssues.id, issueId))
    .limit(1);
  if (!issue || !canAccessBranch(user, issue.branchId)) return;

  await db.transaction(async (tx) => {
    const book = await lockBook(tx, issue.bookId);
    // Only an open loan is closed, so a second click changes nothing.
    await tx
      .update(s.bookIssues)
      .set({ returnedOn: todayIST() })
      .where(and(eq(s.bookIssues.id, issueId), isNull(s.bookIssues.returnedOn)));
    await syncAvailable(tx, issue.bookId, book.copiesTotal);
  });
  refresh();
}
