"use server";

import { refresh } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { branchScope, canAccessBranch } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { canReachStudent, getPlacement, searchAdmittedStudents } from "@/lib/data/jobs";
import { enqueueJobNoticeAlert } from "@/lib/notifications";
import {
  fieldErrors,
  formFields,
  optionalDate,
  optionalText,
  submittedValues,
  uuid,
  type FormState,
} from "@/lib/validation";

export type StudentMatch = { id: string; name: string; phone: string; studentCode: string | null };

// Student picker search. Only reaches students in the admin's own branch.
export async function searchStudents(term: string): Promise<{ rows: StudentMatch[]; more: boolean }> {
  const user = await requireAdmin();
  const query = z.string().trim().min(2).max(60).safeParse(term);
  if (!query.success) return { rows: [], more: false };
  return searchAdmittedStudents(query.data, branchScope(user));
}

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const placementSchema = z.object({
  studentId: z.uuid("Search for the student and choose one from the list"),
  companyName: z.string().trim().min(2, "Enter the company name").max(150),
  jobRole: optionalText,
  packageLpa: z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .regex(/^\d{1,4}(\.\d{1,2})?$/, "Enter lakhs per year, like 3.6")
      .refine((v) => Number(v) > 0, "Enter lakhs per year, like 3.6")
      .optional(),
  ),
  placedOn: optionalDate,
});

function placementRow(p: z.infer<typeof placementSchema>) {
  return {
    studentId: p.studentId,
    companyName: p.companyName,
    jobRole: p.jobRole ?? null,
    packageLpa: p.packageLpa ?? null,
    placedOn: p.placedOn ?? null,
  };
}

function studentNotFound(formData: FormData): FormState {
  return { ok: false, message: "That student could not be found.", values: submittedValues(formData) };
}

export async function createPlacement(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  if (!(await canReachStudent(user, formData.get("studentId")))) return studentNotFound(formData);
  const parsed = placementSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  try {
    await db.insert(s.placements).values(placementRow(parsed.data));
  } catch {
    return { ok: false, message: "Could not add this placement. Please try again.", values: submittedValues(formData) };
  }
  refresh();
  return { ok: true, message: "Placed student added." };
}

export async function updatePlacement(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const existing = id.success ? await getPlacement(id.data) : null;
  if (!existing || !canAccessBranch(user, existing.branchId)) {
    return { ok: false, message: "This placement could not be found." };
  }
  if (!(await canReachStudent(user, formData.get("studentId")))) return studentNotFound(formData);
  const parsed = placementSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  try {
    await db.update(s.placements).set(placementRow(parsed.data)).where(eq(s.placements.id, existing.id));
  } catch {
    return { ok: false, message: "Could not save this placement. Please try again.", values: submittedValues(formData) };
  }
  refresh();
  return { ok: true, message: "Placement saved." };
}

export async function deletePlacement(formData: FormData) {
  const user = await requireAdmin();
  const id = uuid.parse(formData.get("id"));
  const existing = await getPlacement(id);
  if (!existing || !canAccessBranch(user, existing.branchId)) return;
  await db.delete(s.placements).where(eq(s.placements.id, id));
  refresh();
}

// Students open these links, so only web addresses are accepted.
const optionalLink = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() || undefined : v),
  z.url({ protocol: /^https?$/, error: "Enter a full link starting with https://" }).max(500).optional(),
);

const noticeSchema = z.object({
  type: z.enum(s.jobType.enumValues),
  title: z.string().trim().min(2, "Enter the job title").max(200),
  organisation: z.string().trim().min(2, "Enter the company or organisation").max(200),
  description: z.preprocess(blankToUndefined, z.string().trim().max(5000, "Keep this under 5,000 characters").optional()),
  location: optionalText,
  applyLink: optionalLink,
  status: z.enum(s.jobStatus.enumValues),
  lastDate: optionalDate,
  admitCardDate: optionalDate,
  admitCardLink: optionalLink,
  examDate: optionalDate,
  resultDate: optionalDate,
});

// Blank fields become null so that clearing a date or link on the edit form takes effect.
function noticeRow(n: z.infer<typeof noticeSchema>) {
  return {
    type: n.type,
    title: n.title,
    organisation: n.organisation,
    description: n.description ?? null,
    location: n.location ?? null,
    applyLink: n.applyLink ?? null,
    status: n.status,
    lastDate: n.lastDate ?? null,
    admitCardDate: n.admitCardDate ?? null,
    admitCardLink: n.admitCardLink ?? null,
    examDate: n.examDate ?? null,
    resultDate: n.resultDate ?? null,
  };
}

// Job notices belong to the whole centre, so there is no branch to check.
export async function createNotice(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = noticeSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { type, status, title, organisation } = parsed.data;
  let noticeId: string;
  try {
    [{ id: noticeId }] = await db.insert(s.jobNotices).values(noticeRow(parsed.data)).returning({ id: s.jobNotices.id });
  } catch {
    return { ok: false, message: "Could not add this notice. Please try again.", values: submittedValues(formData) };
  }
  // Students are told about new company openings. Government jobs are not sent out.
  if (type === "private" && status !== "closed") await enqueueJobNoticeAlert({ noticeId, title, organisation });
  refresh();
  return { ok: true, message: "Job notice added." };
}

export async function updateNotice(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "This notice could not be found." };
  const parsed = noticeSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  try {
    const saved = await db
      .update(s.jobNotices)
      .set(noticeRow(parsed.data))
      .where(eq(s.jobNotices.id, id.data))
      .returning({ id: s.jobNotices.id });
    if (!saved.length) return { ok: false, message: "This notice could not be found." };
  } catch {
    return { ok: false, message: "Could not save this notice. Please try again.", values: submittedValues(formData) };
  }
  refresh();
  return { ok: true, message: "Job notice saved." };
}

const stageSchema = z.object({ id: uuid, status: z.enum(s.jobStatus.enumValues) });

export async function setNoticeStage(formData: FormData) {
  await requireAdmin();
  const { id, status } = stageSchema.parse(formFields(formData));
  await db.update(s.jobNotices).set({ status }).where(eq(s.jobNotices.id, id));
  refresh();
}

export async function deleteNotice(formData: FormData) {
  await requireAdmin();
  const id = uuid.parse(formData.get("id"));
  await db.delete(s.jobNotices).where(eq(s.jobNotices.id, id));
  refresh();
}
