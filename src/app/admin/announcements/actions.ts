"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { canAccessBranch } from "@/lib/access";
import { requireAdmin, type CurrentUser } from "@/lib/auth";
import { getCentre, getBatch, getNotice } from "@/lib/queries";
import { fieldErrors, formFields, submittedValues, uuid, type FormState } from "@/lib/validation";
import { targetField, type Target } from "@/components/academics/helpers";

const noticeSchema = z.object({
  audience: z.enum(s.audience.enumValues, "Choose who this is for"),
  target: targetField("Choose where this notice goes"),
  title: z.string().trim().min(3, "Enter a title").max(200, "Keep the title under 200 characters"),
  body: z.string().trim().min(3, "Write the notice").max(4000, "Keep the notice under 4000 characters"),
});

// Turns the form's choice into the columns to save, or null if this admin can't post there.
// A branch admin has no whole-centre option, and their batches keep the batch's branch so
// the notice stays in their list.
async function resolveTarget(user: CurrentUser, target: Target) {
  if (target.kind === "all") return user.role === "super_admin" ? { branchId: null, batchId: null } : null;
  if (target.kind === "batch") {
    const batch = await getBatch(target.id);
    return batch && canAccessBranch(user, batch.branchId) ? { branchId: batch.branchId, batchId: batch.id } : null;
  }
  if (target.kind === "branch") {
    const [branch] = await db.select({ id: s.branches.id }).from(s.branches).where(eq(s.branches.id, target.id)).limit(1);
    return branch && canAccessBranch(user, branch.id) ? { branchId: branch.id, batchId: null } : null;
  }
  return null;
}

function refusedTarget(formData: FormData): FormState {
  const message = "You can only post to your own branch or its batches.";
  return { ok: false, message, errors: { target: [message] }, values: submittedValues(formData) };
}

export async function createNotice(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const parsed = noticeSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const reach = await resolveTarget(user, parsed.data.target);
  if (!reach) return refusedTarget(formData);

  const { audience, title, body } = parsed.data;
  try {
    const centre = await getCentre();
    if (!centre) return { ok: false, message: "Add the centre details in Settings first.", values: submittedValues(formData) };
    await db.insert(s.announcements).values({ centreId: centre.id, ...reach, audience, title, body, createdBy: user.id });
  } catch {
    return { ok: false, message: "Could not publish this notice. Please try again.", values: submittedValues(formData) };
  }
  refresh();
  return { ok: true, message: "Notice published." };
}

export async function updateNotice(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const notice = id.success ? await getNotice(id.data) : null;
  if (!notice || !canAccessBranch(user, notice.branchId)) return { ok: false, message: "This notice could not be found." };
  const parsed = noticeSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const reach = await resolveTarget(user, parsed.data.target);
  if (!reach) return refusedTarget(formData);

  const { audience, title, body } = parsed.data;
  try {
    await db.update(s.announcements).set({ ...reach, audience, title, body }).where(eq(s.announcements.id, notice.id));
  } catch {
    return { ok: false, message: "Could not save this notice. Please try again.", values: submittedValues(formData) };
  }
  refresh();
  return { ok: true, message: "Notice saved." };
}

export async function deleteNotice(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const notice = id.success ? await getNotice(id.data) : null;
  if (!notice || !canAccessBranch(user, notice.branchId)) return { ok: false, message: "This notice could not be found." };
  try {
    await db.delete(s.announcements).where(eq(s.announcements.id, notice.id));
  } catch {
    return { ok: false, message: "Could not delete this notice. Please try again." };
  }
  redirect("/admin/announcements");
}
