"use server";

import { refresh, updateTag } from "next/cache";
import { and, eq, like, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requireUser } from "@/lib/auth";
import { CENTRE_TAG } from "@/lib/data/centre";
import { deleteUpload, saveUpload, UploadError } from "@/lib/files";
import {
  fieldErrors,
  formFields,
  normalizePhone,
  optionalEmail,
  optionalText,
  rupees,
  submittedValues,
  uuid,
  type FormState,
} from "@/lib/validation";
import { DAYS } from "@/app/admin/courses/form-helpers";
import { REFUND_POLICY_MAX } from "./limits";

const requireSuperAdmin = () => requireUser(["super_admin"]);

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

function refused(formData: FormData, message: string): FormState {
  return { ok: false, message, values: submittedValues(formData) };
}

function fieldRefused(formData: FormData, field: string, message: string): FormState {
  return { ok: false, message, errors: { [field]: [message] }, values: submittedValues(formData) };
}

const SAVE_FAILED = "That could not be saved. Please try again.";

// Centre and branch contacts may be a mobile, a landline with its STD code or a toll-free
// number. They aren't logins, so they keep the spacing the office typed.
function isContactNumber(value: string) {
  if (!/^\+?[\d\s()-]+$/.test(value)) return false;
  const digits = normalizePhone(value);
  return /^[1-9]\d{9}$/.test(digits) || /^1800\d{7}$/.test(digits);
}

const contactPhone = z.preprocess(
  blank,
  z.string().trim().refine(isContactNumber, "Enter a mobile number, or a landline with its STD code").optional(),
);

// Accepts "www.yourcentre.com" as well as a full link.
const website = z.preprocess(
  (v) => {
    const text = typeof v === "string" ? v.trim() : v;
    if (text === "") return undefined;
    return typeof text === "string" && !/^[a-z][a-z\d+.-]*:/i.test(text) ? `https://${text}` : text;
  },
  z.httpUrl("Enter a website address, such as www.yourcentre.com").max(200, "This address is too long").optional(),
);

const centreSchema = z.object({
  name: z.string().trim().min(2, "Enter the centre name").max(150, "Keep the name under 150 characters"),
  address: optionalText,
  phone: contactPhone,
  altPhone: contactPhone,
  email: optionalEmail,
  website,
  gstNumber: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : typeof v === "string" ? v.trim().toUpperCase() : v),
    z.string().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, "Enter a valid 15-character GSTIN").optional(),
  ),
  lateFeeAmount: rupees,
  lateFeeGraceDays: z.coerce.number().int("Whole days only").min(0, "Can't be negative").max(90, "Up to 90 days"),
  feeReminderDays: z.coerce.number().int("Whole days only").min(0, "Can't be negative").max(60, "Up to 60 days"),
  refundPolicy: z.preprocess(
    blank,
    z.string().trim().max(REFUND_POLICY_MAX, `Keep the refund policy under ${REFUND_POLICY_MAX.toLocaleString("en-IN")} characters`).optional(),
  ),
});

export async function updateCentre(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const parsed = centreSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const values = {
    ...parsed.data,
    address: parsed.data.address ?? null,
    phone: parsed.data.phone ?? null,
    altPhone: parsed.data.altPhone ?? null,
    email: parsed.data.email ?? null,
    website: parsed.data.website ?? null,
    gstNumber: parsed.data.gstNumber ?? null,
    refundPolicy: parsed.data.refundPolicy ?? null,
  };
  try {
    const [centre] = await db.select({ id: s.centres.id }).from(s.centres).limit(1);
    if (centre) await db.update(s.centres).set(values).where(eq(s.centres.id, centre.id));
    else await db.insert(s.centres).values(values);
  } catch {
    return refused(formData, SAVE_FAILED);
  }
  // The browser title is cached. This clears it and refreshes the page too, so refresh()
  // isn't needed here (calling it afterwards would limit the refresh to dynamic content).
  updateTag(CENTRE_TAG);
  return { ok: true, message: "Centre details saved." };
}

export async function updateCentreLogo(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireSuperAdmin();
  const file = formData.get("logo");
  if (!(file instanceof File) || !file.size) return { ok: false, errors: { logo: ["Choose an image file."] } };
  const [centre] = await db.select({ id: s.centres.id, logoUrl: s.centres.logoUrl }).from(s.centres).limit(1);
  if (!centre) return { ok: false, message: "Save the centre details first." };

  let url: string;
  try {
    url = await saveUpload(file, "logo", { uploadedBy: user.id });
  } catch (err) {
    const message = err instanceof UploadError ? err.message : "The logo could not be uploaded. Please try again.";
    return { ok: false, errors: { logo: [message] } };
  }
  try {
    await db.update(s.centres).set({ logoUrl: url }).where(eq(s.centres.id, centre.id));
  } catch {
    await deleteUpload(url);
    return { ok: false, message: SAVE_FAILED };
  }
  await deleteUpload(centre.logoUrl);
  refresh();
  return { ok: true, message: "Logo updated." };
}

export async function removeCentreLogo(): Promise<FormState> {
  await requireSuperAdmin();
  const [centre] = await db.select({ id: s.centres.id, logoUrl: s.centres.logoUrl }).from(s.centres).limit(1);
  if (!centre?.logoUrl) return { ok: true };
  try {
    await db.update(s.centres).set({ logoUrl: null }).where(eq(s.centres.id, centre.id));
    await deleteUpload(centre.logoUrl);
  } catch {
    return { ok: false, message: "The logo could not be removed. Please try again." };
  }
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Branches
// ---------------------------------------------------------------------------

const branchSchema = z.object({
  name: z.string().trim().min(2, "Enter the branch name").max(100, "Keep the name under 100 characters"),
  address: optionalText,
  phone: contactPhone,
  email: optionalEmail,
});

async function branchNameTaken(name: string, exceptId?: string) {
  const [row] = await db
    .select({ id: s.branches.id })
    .from(s.branches)
    .where(and(sql`lower(${s.branches.name}) = lower(${name})`, exceptId ? ne(s.branches.id, exceptId) : undefined))
    .limit(1);
  return Boolean(row);
}

export async function createBranch(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const parsed = branchSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  if (await branchNameTaken(parsed.data.name)) return fieldRefused(formData, "name", "A branch with this name already exists.");
  const [centre] = await db.select({ id: s.centres.id }).from(s.centres).limit(1);
  if (!centre) return refused(formData, "Save the centre details first.");
  try {
    await db.insert(s.branches).values({ ...parsed.data, centreId: centre.id });
  } catch {
    return refused(formData, SAVE_FAILED);
  }
  refresh();
  return { ok: true, message: "Branch added." };
}

export async function updateBranch(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return refused(formData, "Branch not found.");
  const parsed = branchSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const branch = parsed.data;
  if (await branchNameTaken(branch.name, id.data)) return fieldRefused(formData, "name", "A branch with this name already exists.");
  try {
    const rows = await db
      .update(s.branches)
      .set({ name: branch.name, address: branch.address ?? null, phone: branch.phone ?? null, email: branch.email ?? null })
      .where(eq(s.branches.id, id.data))
      .returning({ id: s.branches.id });
    if (!rows.length) return refused(formData, "This branch no longer exists.");
  } catch {
    return refused(formData, SAVE_FAILED);
  }
  refresh();
  return { ok: true, message: "Branch saved." };
}

export async function setBranchActive(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const parsed = z
    .object({ id: uuid, active: z.enum(["true", "false"]).transform((v) => v === "true") })
    .safeParse(formFields(formData));
  if (!parsed.success) return { ok: false, message: "Branch not found." };
  const { id, active } = parsed.data;

  if (!active) {
    const openBatches = await db.$count(s.batches, and(eq(s.batches.branchId, id), eq(s.batches.isActive, true)));
    if (openBatches) {
      return { ok: false, message: `This branch has ${openBatches} open ${openBatches === 1 ? "batch" : "batches"}. Close or move them first.` };
    }
    // New students are placed in an active branch, so at least one has to stay.
    const others = await db.$count(s.branches, and(eq(s.branches.isActive, true), ne(s.branches.id, id)));
    if (!others) return { ok: false, message: "Keep at least one branch active." };
  }

  try {
    await db.update(s.branches).set({ isActive: active }).where(eq(s.branches.id, id));
  } catch {
    return { ok: false, message: SAVE_FAILED };
  }
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Academic sessions
// ---------------------------------------------------------------------------

function sessionName(startYear: number) {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

const sessionSchema = z
  .object({
    name: z.preprocess(blank, z.string().trim().optional()),
    startDate: z.iso.date("Enter the start date"),
    endDate: z.iso.date("Enter the end date"),
  })
  .superRefine((session, ctx) => {
    const year = Number(session.startDate.slice(0, 4));
    if (session.startDate.slice(5, 7) !== "04") {
      ctx.addIssue({ code: "custom", path: ["startDate"], message: "A session starts in April" });
    }
    if (session.endDate.slice(0, 7) !== `${year + 1}-03`) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: `A session starting in ${year} ends in March ${year + 1}` });
    }
    if (session.name && session.name !== sessionName(year)) {
      ctx.addIssue({ code: "custom", path: ["name"], message: `For these dates the name is ${sessionName(year)}` });
    }
  });

async function sessionNameTaken(name: string, exceptId?: string) {
  const [row] = await db
    .select({ id: s.academicSessions.id })
    .from(s.academicSessions)
    .where(and(eq(s.academicSessions.name, name), exceptId ? ne(s.academicSessions.id, exceptId) : undefined))
    .limit(1);
  return Boolean(row);
}

export async function createSession(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const parsed = sessionSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { startDate, endDate } = parsed.data;
  const name = sessionName(Number(startDate.slice(0, 4)));

  if (await sessionNameTaken(name)) return fieldRefused(formData, "startDate", `Session ${name} already exists.`);
  const [centre] = await db.select({ id: s.centres.id }).from(s.centres).limit(1);
  if (!centre) return refused(formData, "Save the centre details first.");
  try {
    // The first session becomes current, because receipts and student IDs need one.
    const current = await db.$count(s.academicSessions, eq(s.academicSessions.isCurrent, true));
    await db.insert(s.academicSessions).values({ centreId: centre.id, name, startDate, endDate, isCurrent: !current });
  } catch {
    return refused(formData, SAVE_FAILED);
  }
  refresh();
  return { ok: true, message: `Session ${name} added.` };
}

export async function updateSession(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return refused(formData, "Session not found.");
  const parsed = sessionSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { startDate, endDate } = parsed.data;
  const name = sessionName(Number(startDate.slice(0, 4)));

  if (await sessionNameTaken(name, id.data)) return fieldRefused(formData, "startDate", `Session ${name} already exists.`);
  try {
    const rows = await db
      .update(s.academicSessions)
      .set({ name, startDate, endDate })
      .where(eq(s.academicSessions.id, id.data))
      .returning({ id: s.academicSessions.id });
    if (!rows.length) return refused(formData, "This session no longer exists.");
  } catch {
    return refused(formData, SAVE_FAILED);
  }
  refresh();
  return { ok: true, message: "Session saved." };
}

export async function deleteSession(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Session not found." };
  const [session] = await db.select().from(s.academicSessions).where(eq(s.academicSessions.id, id.data)).limit(1);
  if (!session) return { ok: false, message: "Session not found." };

  if (session.isCurrent) return { ok: false, message: "This is the current session. Make another session current first." };
  if (await db.$count(s.batches, eq(s.batches.sessionId, session.id))) {
    return { ok: false, message: "Batches belong to this session, so it can't be deleted." };
  }
  // Receipt numbers carry the session name, e.g. MAIN/2026-27/00012.
  if (await db.$count(s.feeDues, like(s.feeDues.receiptNo, `%/${session.name}/%`))) {
    return { ok: false, message: "Receipts were issued in this session, so it can't be deleted." };
  }

  try {
    await db.delete(s.academicSessions).where(eq(s.academicSessions.id, session.id));
  } catch {
    return { ok: false, message: "This session could not be deleted. Please try again." };
  }
  refresh();
  return { ok: true };
}

export async function setCurrentSession(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Session not found." };
  try {
    const found = await db.transaction(async (tx) => {
      const [session] = await tx.select({ id: s.academicSessions.id }).from(s.academicSessions).where(eq(s.academicSessions.id, id.data)).limit(1);
      if (!session) return false;
      await tx.update(s.academicSessions).set({ isCurrent: false }).where(eq(s.academicSessions.isCurrent, true));
      await tx.update(s.academicSessions).set({ isCurrent: true }).where(eq(s.academicSessions.id, session.id));
      return true;
    });
    if (!found) return { ok: false, message: "Session not found." };
  } catch {
    return { ok: false, message: SAVE_FAILED };
  }
  refresh();
  return { ok: true };
}

const demoSettingsSchema = z.object({
  demoSlots: z.string().trim().max(200),
  demoSeats: z.coerce.number({ error: "Enter a number" }).int("Whole numbers only").min(1, "At least 1").max(50, "Up to 50"),
});

// "9:30" -> "09:30". Returns null for anything that isn't a 24-hour time.
function demoTime(raw: string) {
  const m = raw.match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

// The times, closed days and seats offered when students book a demo class.
export async function updateDemoSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const parsed = demoSettingsSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const values = submittedValues(formData);

  const typed = parsed.data.demoSlots.split(/[\s,]+/).filter(Boolean);
  const slots = [...new Set(typed.map(demoTime))].sort();
  if (!typed.length || slots.includes(null)) {
    return { ok: false, message: "Please fix the demo times.", errors: { demoSlots: ["Use 24-hour times, such as 10:00, 16:30"] }, values };
  }
  if (slots.length > 12) return { ok: false, message: "Offer up to 12 times.", errors: { demoSlots: ["Up to 12 times"] }, values };
  const closed = DAYS.filter((d) => formData.getAll("demoClosedDays").includes(d));
  if (closed.length === DAYS.length) {
    return { ok: false, message: "Leave at least one day open for demo classes.", errors: { demoClosedDays: ["Leave one day open"] }, values };
  }

  try {
    const [centre] = await db.select({ id: s.centres.id }).from(s.centres).limit(1);
    if (!centre) return { ok: false, message: "Save the centre details first." };
    await db
      .update(s.centres)
      .set({ demoSlots: slots as string[], demoClosedDays: closed, demoSeats: parsed.data.demoSeats })
      .where(eq(s.centres.id, centre.id));
  } catch {
    return refused(formData, SAVE_FAILED);
  }
  refresh();
  return { ok: true, message: "Demo class settings saved." };
}
