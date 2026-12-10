import "server-only";
import { redirect } from "next/navigation";
import { and, asc, count, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requireUser } from "@/lib/auth";
import type { Tx } from "@/lib/domain/codes";
import { EnrollError } from "@/lib/domain/enrollment";
import { deleteUpload, saveUpload, UploadError } from "@/lib/files";
import { hashPassword } from "@/lib/password";
import { getStudentByUserId } from "@/lib/queries";
import { submittedValues, type FormState } from "@/lib/validation";

type Parent = typeof s.parents.$inferSelect;

export const EARLY_STATUSES = ["lead", "demo_booked", "demo_attended"] as const;

export const optionalPincode = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z.string().regex(/^\d{6}$/, "6-digit PIN code").optional(),
);

// Signed-in student plus their student record. Use in student pages and actions.
export async function requireStudent() {
  const user = await requireUser(["student"]);
  const student = await getStudentByUserId(user.id);
  if (!student) redirect("/login");
  return { user, student };
}

// For pages that only make sense once sign-up is finished.
export async function requireOnboardedStudent() {
  const result = await requireStudent();
  if (result.student.onboardingStep !== "done") redirect("/student/onboarding");
  return result;
}

export function isEarlyStatus(status: string) {
  return (EARLY_STATUSES as readonly string[]).includes(status);
}

// A demo is for people who haven't joined yet, including someone waiting on an
// admission request who has no batch.
export function canBookDemo(status: string, activeBatches: number) {
  return activeBatches === 0 && (isEarlyStatus(status) || status === "admission_pending");
}

// The sign-up step to show. Every later step needs a class mode, so older records
// without one go back to choosing it.
export function signupStep(student: { onboardingStep: string; mode: string | null }) {
  if (student.onboardingStep === "done") return "done";
  return student.mode ? student.onboardingStep : "choose_mode";
}

// Thrown with a message that is safe to show on screen. `field` is the form field it
// belongs to.
export class StudentError extends Error {
  field?: string;
  constructor(message: string, field?: string) {
    super(message);
    this.field = field;
  }
}

function isUniqueViolation(err: unknown) {
  const code = (e: unknown) => (e as { code?: string } | null | undefined)?.code;
  return code(err) === "23505" || code((err as { cause?: unknown } | null)?.cause) === "23505";
}

// Turns a caught error into a form result, so database errors never reach the screen.
// `fields` renames error fields when a form uses different names.
export function errorState(
  err: unknown,
  fallback: string,
  formData?: FormData,
  fields: Record<string, string> = {},
): NonNullable<FormState> {
  const values = formData ? submittedValues(formData) : undefined;
  if (err instanceof StudentError) {
    const field = err.field ? (fields[err.field] ?? err.field) : undefined;
    return { ok: false, message: err.message, errors: field ? { [field]: [err.message] } : undefined, values };
  }
  if (err instanceof EnrollError) return { ok: false, message: err.message, values };
  if (isUniqueViolation(err)) return { ok: false, message: "That mobile number or email is already in use.", values };
  // The driver's message holds the SQL and its values, so only the cause is logged.
  console.error(fallback, (err as { cause?: unknown } | null)?.cause ?? err);
  return { ok: false, message: fallback, values };
}

// ---------------------------------------------------------------- demo classes

// Keeps an early student's status in step with their demos. Attended beats booked, so
// booking a second demo never moves anyone backwards, and an admitted or waiting
// student is left alone.
export async function syncDemoStatus(tx: Tx, studentId: string) {
  const [student] = await tx.select({ status: s.students.status }).from(s.students).where(eq(s.students.id, studentId)).limit(1);
  if (!student || !isEarlyStatus(student.status)) return;
  const demos = await tx.select({ status: s.demoClasses.status }).from(s.demoClasses).where(eq(s.demoClasses.studentId, studentId));
  const status = demos.some((d) => d.status === "attended")
    ? ("demo_attended" as const)
    : demos.some((d) => d.status === "booked")
      ? ("demo_booked" as const)
      : ("lead" as const);
  if (status !== student.status) {
    await tx.update(s.students).set({ status }).where(eq(s.students.id, studentId));
  }
}

// ---------------------------------------------------------------- logins

// Stops a save before it hits the unique rules on users.phone and users.email.
export async function assertLoginFree(
  tx: Tx | typeof db,
  { phone, email, exceptUserId }: { phone?: string; email?: string | null; exceptUserId?: string },
) {
  const notThisUser = exceptUserId ? ne(s.users.id, exceptUserId) : undefined;
  if (phone) {
    const [taken] = await tx.select({ id: s.users.id }).from(s.users).where(and(eq(s.users.phone, phone), notThisUser)).limit(1);
    if (taken) throw new StudentError("This mobile number is already used by another account.", "phone");
  }
  if (email) {
    const [taken] = await tx.select({ id: s.users.id }).from(s.users).where(and(eq(s.users.email, email), notThisUser)).limit(1);
    if (taken) throw new StudentError("This email is already used by another account.", "email");
  }
}

// ---------------------------------------------------------------- parents

// The record for a mobile number. Older data can hold duplicates, so one with a login wins.
export async function findParentByPhone(tx: Tx, phone: string) {
  const [parent] = await tx
    .select()
    .from(s.parents)
    .where(eq(s.parents.phone, phone))
    .orderBy(sql`${s.parents.userId} is null`, asc(s.parents.createdAt))
    .limit(1);
  return parent ?? null;
}

// Folds older duplicate records for a mobile number into one, so siblings share a login.
// Returns an email found on a removed record, in case the kept one has none.
async function mergeDuplicateParents(tx: Tx, keep: Parent) {
  const duplicates = await tx
    .select()
    .from(s.parents)
    .where(and(eq(s.parents.phone, keep.phone), ne(s.parents.id, keep.id)));
  let email: string | null = null;
  for (const dup of duplicates) {
    if (dup.userId) continue;
    const links = await tx.select().from(s.studentParents).where(eq(s.studentParents.parentId, dup.id));
    if (links.length) {
      await tx
        .insert(s.studentParents)
        .values(links.map((l) => ({ ...l, parentId: keep.id })))
        .onConflictDoNothing();
    }
    await tx.delete(s.parents).where(eq(s.parents.id, dup.id));
    email ??= dup.email;
  }
  return email;
}

// Saves a parent's details and keeps their login in step when they have one.
export async function saveParentDetails(tx: Tx, parent: Parent, next: { name: string; phone: string; email: string | null }) {
  if (parent.userId) {
    await assertLoginFree(tx, { phone: next.phone, email: next.email, exceptUserId: parent.userId });
    await tx.update(s.users).set(next).where(eq(s.users.id, parent.userId));
  }
  await tx.update(s.parents).set(next).where(eq(s.parents.id, parent.id));
}

// Gives a parent record a login. Returns false when one already existed for the mobile
// number, because that account keeps its own password.
export async function giveParentLogin(tx: Tx, parent: { id: string; name: string; phone: string; email: string | null }, password: string) {
  const [account] = await tx.select({ id: s.users.id, role: s.users.role }).from(s.users).where(eq(s.users.phone, parent.phone)).limit(1);
  if (account && account.role !== "parent") {
    throw new StudentError("This mobile number already belongs to another account, so it can't be a parent login. Untick the login box to save the parent without one.", "phone");
  }
  await assertLoginFree(tx, { email: parent.email, exceptUserId: account?.id });
  const userId =
    account?.id ??
    (
      await tx
        .insert(s.users)
        .values({
          name: parent.name,
          phone: parent.phone,
          email: parent.email,
          passwordHash: await hashPassword(password),
          role: "parent",
          // The admin typed this password, so the parent picks their own at first login.
          mustChangePassword: true,
        })
        .returning({ id: s.users.id })
    )[0].id;
  await tx.update(s.parents).set({ userId }).where(eq(s.parents.id, parent.id));
  return !account;
}

// Parents with a confirmed child outside this branch. A branch admin has no say over them:
// confirming a link or changing their details would hand over that family's login, and
// with it another branch's records. Super admins have no branch, so nobody is listed.
export async function parentsInOtherBranches(parentIds: string[], branchId: string | undefined, tx: Tx | typeof db = db) {
  if (branchId === undefined || !parentIds.length) return new Set<string>();
  const rows = await tx
    .selectDistinct({ id: s.studentParents.parentId })
    .from(s.studentParents)
    .innerJoin(s.students, eq(s.students.id, s.studentParents.studentId))
    .where(
      and(
        inArray(s.studentParents.parentId, parentIds),
        eq(s.studentParents.verified, true),
        or(isNull(s.students.branchId), ne(s.students.branchId, branchId)),
      ),
    );
  return new Set(rows.map((r) => r.id));
}

// Admin path: adds a parent to a student. A mobile number already on record reuses that
// parent, so siblings share one login. The number may be a typo or another family's, so
// their stored details stay as they are, apart from filling in a missing email. `branchId`
// is the admin's branch: a parent from another branch waits for a super admin to confirm.
export async function linkParent(
  tx: Tx,
  opts: { studentId: string; name: string; phone: string; email?: string; relation: string; password?: string; branchId: string | undefined },
) {
  const { studentId, name, phone, email, relation, password, branchId } = opts;
  const existing = await findParentByPhone(tx, phone);
  let parent: Parent;
  let verified = true;
  if (existing) {
    const mergedEmail = await mergeDuplicateParents(tx, existing);
    verified = !(await parentsInOtherBranches([existing.id], branchId, tx)).has(existing.id);
    parent = existing;
    const missingEmail = existing.email ? null : (email ?? mergedEmail);
    if (verified && missingEmail) {
      parent = { ...existing, email: missingEmail };
      await saveParentDetails(tx, existing, { name: existing.name, phone: existing.phone, email: missingEmail });
    }
  } else {
    [parent] = await tx.insert(s.parents).values({ name, phone, email: email ?? null }).returning();
  }

  const loginCreated = verified && password && !parent.userId ? await giveParentLogin(tx, parent, password) : false;
  await tx
    .insert(s.studentParents)
    .values({ studentId, parentId: parent.id, relation, verified })
    .onConflictDoUpdate({
      target: [s.studentParents.studentId, s.studentParents.parentId],
      set: verified ? { relation, verified } : { relation },
    });
  return { reused: Boolean(existing), loginCreated, verified, storedName: parent.name };
}

// Removes a parent from a student. The parent record goes too once nothing uses it. A
// parent with a login keeps it, and simply has no child left to see.
export async function unlinkParent(tx: Tx, studentId: string, parentId: string) {
  const removed = await tx
    .delete(s.studentParents)
    .where(and(eq(s.studentParents.studentId, studentId), eq(s.studentParents.parentId, parentId)))
    .returning({ parentId: s.studentParents.parentId });
  if (!removed.length) return;
  const [{ n }] = await tx.select({ n: count() }).from(s.studentParents).where(eq(s.studentParents.parentId, parentId));
  const [parent] = await tx.select({ userId: s.parents.userId }).from(s.parents).where(eq(s.parents.id, parentId)).limit(1);
  if (!n && parent && !parent.userId) await tx.delete(s.parents).where(eq(s.parents.id, parentId));
}

// ---------------------------------------------------------------- photo and resume

const FILE_FIELDS = [
  { field: "photo", remove: "removePhoto", kind: "photo", column: "photoUrl" },
  { field: "resume", remove: "removeResume", kind: "resume", column: "resumeUrl" },
] as const;

// Stores any photo or resume on the form and notes any ticked for removal. The caller
// saves `changes`, then deletes `replaced`, or deletes `added` if the save fails.
export async function storeStudentFiles(
  formData: FormData,
  student: { userId: string; photoUrl: string | null; resumeUrl: string | null },
  uploadedBy: string,
) {
  const changes: { photoUrl?: string | null; resumeUrl?: string | null } = {};
  const added: string[] = [];
  const replaced: string[] = [];

  for (const { field, remove, kind, column } of FILE_FIELDS) {
    const file = formData.get(field);
    const current = student[column];
    // An empty file input still arrives, as a nameless file with no bytes.
    if (file instanceof File && (file.size > 0 || file.name)) {
      try {
        const url = await saveUpload(file, kind, { uploadedBy, ownerUserId: student.userId });
        changes[column] = url;
        added.push(url);
        if (current) replaced.push(current);
      } catch (err) {
        await Promise.all(added.map((url) => deleteUpload(url)));
        throw err instanceof UploadError ? new StudentError(err.message, field) : err;
      }
    } else if (formData.get(remove) === "on" && current) {
      changes[column] = null;
      replaced.push(current);
    }
  }
  return { changes, added, replaced };
}
