"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import {
  clearAttempts,
  clientIp,
  createSession,
  deleteOtherSessions,
  deleteSession,
  homeFor,
  LOGIN_LIMIT,
  requireSession,
  SIGNUP_LIMIT,
  takeAttempt,
} from "@/lib/auth";
import { dummyPasswordCheck, hashPassword, verifyPassword } from "@/lib/password";
import { checkResetCode, CODE_MINUTES, codeChannels, requestPasswordReset, type CodeChannel } from "@/lib/domain/password-reset";
import { fieldErrors, formFields, optionalUuid, phoneSchema, submittedValues, type FormState } from "@/lib/validation";

const TOO_MANY_TRIES = `Too many wrong passwords. Please wait up to ${LOGIN_LIMIT.minutes} minutes and try again, or ask the centre to reset your password.`;

const loginSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(1, "Enter your password"),
});

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { phone, password } = parsed.data;
  const values = submittedValues(formData);

  if (!(await takeAttempt(phone, LOGIN_LIMIT))) return { ok: false, message: TOO_MANY_TRIES, values };

  const [user] = await db
    .select({
      id: s.users.id,
      role: s.users.role,
      passwordHash: s.users.passwordHash,
      isActive: s.users.isActive,
      mustChangePassword: s.users.mustChangePassword,
    })
    .from(s.users)
    .where(eq(s.users.phone, phone))
    .limit(1);

  const wrong: FormState = { ok: false, message: "Wrong mobile number or password.", values };
  if (!user) {
    await dummyPasswordCheck(password);
    return wrong;
  }
  if (!(await verifyPassword(password, user.passwordHash))) return wrong;
  if (!user.isActive) return { ok: false, message: "This account is disabled. Please contact the centre." };

  await clearAttempts(phone);
  await createSession(user.id);
  redirect(user.mustChangePassword ? "/account/password" : homeFor(user.role));
}

const registerSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name").max(100),
    phone: phoneSchema,
    password: z.string().min(8, "Use at least 8 characters").max(100),
    confirm: z.string(),
    branchId: optionalUuid,
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "Passwords do not match" });

export async function register(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { name, phone, password } = parsed.data;
  const values = submittedValues(formData);

  const branches = await db
    .select({ id: s.branches.id })
    .from(s.branches)
    .where(eq(s.branches.isActive, true))
    .orderBy(asc(s.branches.createdAt));
  // The form only offers a choice when there is more than one branch.
  const branchId = branches.length > 1 ? parsed.data.branchId : branches[0]?.id;
  if (branches.length > 1 && !branches.some((b) => b.id === branchId)) {
    return { ok: false, message: "Please choose your branch.", errors: { branchId: ["Choose a branch"] }, values };
  }

  // Counted before the mobile check, so this form can't be used to test who is registered.
  if (!(await takeAttempt(`ip:${await clientIp()}`, SIGNUP_LIMIT))) {
    return {
      ok: false,
      message: "Too many sign-ups from this network. Please try again in an hour, or ask the centre to add you.",
      values,
    };
  }

  const [taken] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.phone, phone)).limit(1);
  if (taken) {
    return {
      ok: false,
      message: "This mobile number is already registered. Please log in instead.",
      errors: { phone: ["Already registered"] },
      values,
    };
  }

  const passwordHash = await hashPassword(password);
  let userId: string;
  try {
    userId = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(s.users)
        .values({ name, phone, passwordHash, role: "student", branchId: branchId ?? null })
        .returning({ id: s.users.id });
      await tx.insert(s.students).values({
        userId: user.id,
        branchId: branchId ?? null,
        status: "lead",
        onboardingStep: "choose_mode",
      });
      return user.id;
    });
  } catch {
    return {
      ok: false,
      message: "Your account could not be created. If this mobile number is already registered, please log in.",
      values,
    };
  }

  await createSession(userId);
  redirect("/student/onboarding");
}

// A few requests an hour per number, and per address so one visitor can't flood the office.
const RESET_LIMIT = { max: 3, minutes: 60 };
const RESET_IP_LIMIT = { max: 10, minutes: 60 };
// Code checks per number, on top of the tries each code allows.
const CODE_CHECK_LIMIT = { max: 10, minutes: 60 };

const sendCodeSchema = z.object({
  phone: phoneSchema,
  channel: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.enum(["email", "sms", "whatsapp"]).optional()),
});

const SENT_TO: Record<CodeChannel, string> = {
  email: "to the email address on the account",
  sms: "by SMS to this number",
  whatsapp: "on WhatsApp to this number",
};

// Step 1 of Forgot password: record the request for the centre, and send a 6-digit code by
// the chosen channel. The answer is the same whether or not the number has an account.
export async function sendResetCode(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = sendCodeSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { phone, channel } = parsed.data;
  const values = submittedValues(formData);

  if (!(await takeAttempt(`reset:${phone}`, RESET_LIMIT)) || !(await takeAttempt(`reset-ip:${await clientIp()}`, RESET_IP_LIMIT))) {
    return { ok: false, message: "Too many requests. Please try again in an hour, or call the centre.", values };
  }
  const sendable = channel && codeChannels().includes(channel) ? channel : null;
  try {
    await requestPasswordReset(phone, sendable);
  } catch (err) {
    // A sending problem must not tell a visitor whether the number has an account.
    console.error("sendResetCode failed", err);
  }
  if (!sendable) {
    return { ok: true, message: `If ${phone} has an account, the centre has been told and will reset your password.`, values: { ...values, step: "done" } };
  }
  return {
    ok: true,
    message: `If ${phone} has an account, a 6-digit code is on its way ${SENT_TO[sendable]}. It works for ${CODE_MINUTES} minutes. The centre has been told too.`,
    values: { ...values, step: "code" },
  };
}

const codeSchema = z
  .object({
    phone: phoneSchema,
    code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code"),
    newPassword: z.string().min(8, "Use at least 8 characters").max(100),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });

// Step 2: a right code sets the new password and logs the person in.
export async function resetWithCode(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = codeSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { phone, code, newPassword } = parsed.data;
  const values = { phone };

  if (!(await takeAttempt(`code:${phone}`, CODE_CHECK_LIMIT))) {
    return { ok: false, message: "Too many tries. Please ask for a new code in an hour, or call the centre.", values };
  }

  const passwordHash = await hashPassword(newPassword);
  let result: Awaited<ReturnType<typeof checkResetCode>>;
  try {
    result = await db.transaction(async (tx) => {
      const check = await checkResetCode(tx, phone, code);
      if (!check.ok) return check;
      await tx.update(s.users).set({ passwordHash, mustChangePassword: false }).where(eq(s.users.id, check.userId));
      // Anyone still logged in with the old password is logged out.
      await tx.delete(s.authSessions).where(eq(s.authSessions.userId, check.userId));
      await tx.delete(s.loginAttempts).where(eq(s.loginAttempts.phone, phone));
      return check;
    });
  } catch (err) {
    console.error("resetWithCode failed", err);
    return { ok: false, message: "Your password could not be changed. Please try again.", values };
  }

  if (!result.ok) {
    return result.reason === "wrong"
      ? { ok: false, message: `That code is not right. ${result.triesLeft} ${result.triesLeft === 1 ? "try" : "tries"} left.`, errors: { code: ["Not right"] }, values }
      : { ok: false, message: "This code has expired or was used up. Ask for a new one.", errors: { code: ["Expired"] }, values };
  }
  await createSession(result.userId);
  redirect(homeFor(result.role));
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(8, "Use at least 8 characters").max(100),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" })
  .refine((d) => d.newPassword !== d.currentPassword, { path: ["newPassword"], message: "Choose a password different from your current one" });

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireSession();
  const parsed = changePasswordSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const { currentPassword, newPassword } = parsed.data;

  // Same limit as the login page, so a stolen session can't be used to guess the password.
  if (!(await takeAttempt(user.phone, LOGIN_LIMIT))) return { ok: false, message: TOO_MANY_TRIES };

  const [row] = await db.select({ passwordHash: s.users.passwordHash }).from(s.users).where(eq(s.users.id, user.id)).limit(1);
  if (!row || !(await verifyPassword(currentPassword, row.passwordHash))) {
    return { ok: false, message: "Your current password is not correct.", errors: { currentPassword: ["Not correct"] } };
  }

  const passwordHash = await hashPassword(newPassword);
  try {
    await db.update(s.users).set({ passwordHash, mustChangePassword: false }).where(eq(s.users.id, user.id));
    await deleteOtherSessions(user.id);
    await clearAttempts(user.phone);
  } catch {
    return { ok: false, message: "Your password could not be changed. Please try again." };
  }

  // Someone sent here by a reset continues to their dashboard.
  if (user.mustChangePassword) redirect(homeFor(user.role));
  refresh();
  return { ok: true, message: "Password changed. Any other devices have been logged out." };
}
