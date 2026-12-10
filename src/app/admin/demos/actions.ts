"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { assertStudentAccess } from "@/lib/access";
import { requireAdmin, type CurrentUser } from "@/lib/auth";
import { errorState, syncDemoStatus } from "@/lib/domain/student";
import { fieldErrors, formFields, optionalText, optionalUuid, submittedValues, uuid, type FormState } from "@/lib/validation";

// The demo's student, once this admin is known to have access to them.
async function findDemo(admin: CurrentUser, demoId: string) {
  const [demo] = await db
    .select({ studentId: s.demoClasses.studentId, mode: s.demoClasses.mode })
    .from(s.demoClasses)
    .where(eq(s.demoClasses.id, demoId))
    .limit(1);
  if (!demo) return null;
  try {
    await assertStudentAccess(admin, demo.studentId);
  } catch {
    return null;
  }
  return demo;
}

const demoUpdateSchema = z.object({
  demoId: uuid,
  status: z.enum(s.demoStatus.enumValues),
  feedback: optionalText,
});

export async function updateDemo(formData: FormData) {
  const admin = await requireAdmin();
  const { demoId, status, feedback } = demoUpdateSchema.parse(formFields(formData));
  const demo = await findDemo(admin, demoId);
  if (!demo) return;
  await db.transaction(async (tx) => {
    await tx
      .update(s.demoClasses)
      .set({ status, ...(feedback !== undefined ? { feedback } : {}) })
      .where(eq(s.demoClasses.id, demoId));
    await syncDemoStatus(tx, demo.studentId);
  });
  refresh();
}

const optionalLink = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.url({ protocol: /^https?$/, error: "Paste the full link, starting with https://" }).optional(),
);

const demoDetailsSchema = z.object({
  demoId: uuid,
  date: z.iso.date("Choose a date"),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time"),
  teacherId: optionalUuid,
  meetLink: optionalLink,
  feedback: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(2000, "Keep the feedback under 2000 characters").optional(),
  ),
});

export async function saveDemoDetails(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("demoId"));
  const demo = id.success ? await findDemo(admin, id.data) : null;
  if (!demo) return { ok: false, message: "Demo class not found." };
  const parsed = demoDetailsSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const d = parsed.data;

  if (d.teacherId) {
    const [teacher] = await db.select({ id: s.teachers.id }).from(s.teachers).where(eq(s.teachers.id, d.teacherId)).limit(1);
    if (!teacher) {
      return { ok: false, message: "Choose a teacher from the list.", errors: { teacherId: ["Choose a teacher"] }, values: submittedValues(formData) };
    }
  }

  try {
    await db
      .update(s.demoClasses)
      .set({
        scheduledAt: new Date(`${d.date}T${d.time}:00+05:30`),
        teacherId: d.teacherId ?? null,
        meetLink: demo.mode === "online" ? (d.meetLink ?? null) : null,
        feedback: d.feedback ?? null,
      })
      .where(eq(s.demoClasses.id, d.demoId));
  } catch (err) {
    return errorState(err, "Could not save the demo class. Please try again.", formData);
  }
  redirect("/admin/demos");
}
