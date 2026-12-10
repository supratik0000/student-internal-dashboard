"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { reassignPapersOf } from "@/lib/data/paper-checking";
import { branchScope, canAccessBranch } from "@/lib/access";
import { requireAdmin, requireSuperAdmin, type CurrentUser } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { closeResetRequests, listResetRequests } from "@/lib/domain/password-reset";
import { parentsInOtherBranches } from "@/lib/domain/student";
import {
  fieldErrors,
  formFields,
  optionalDate,
  optionalEmail,
  optionalText,
  optionalUuid,
  phoneSchema,
  submittedValues,
  uuid,
  type FormState,
} from "@/lib/validation";
import { isStaffRole, STAFF_ROLES, type StaffRole } from "@/lib/data/staff";

const SAVE_FAILED = "Could not save. This mobile number or email may already be in use.";

const newPassword = z.string().min(8, "Use at least 8 characters").max(100);

const staffFields = {
  name: z.string().trim().min(2, "Enter the full name").max(100),
  phone: phoneSchema,
  email: optionalEmail,
  branchId: optionalUuid,
  qualification: optionalText,
  specialization: optionalText,
  joinedOn: optionalDate,
};

const createStaffSchema = z.object({
  ...staffFields,
  role: z.enum(STAFF_ROLES, "Choose a role"),
  password: newPassword,
});

const updateStaffSchema = z.object({ ...staffFields, userId: uuid });

// Checks the mobile, email and branch before writing, so the admin gets a clear
// message on the right field. `current` is the saved record when editing.
async function findProblems(
  d: { phone: string; email?: string; branchId?: string },
  role: StaffRole,
  current?: { id: string; branchId: string | null },
) {
  const errors: Record<string, string[]> = {};
  const notThisUser = current ? ne(s.users.id, current.id) : undefined;

  const [phoneOwner] = await db
    .select({ id: s.users.id })
    .from(s.users)
    .where(and(eq(s.users.phone, d.phone), notThisUser))
    .limit(1);
  if (phoneOwner) errors.phone = ["Another account already uses this number"];

  if (d.email) {
    const [emailOwner] = await db
      .select({ id: s.users.id })
      .from(s.users)
      .where(and(eq(s.users.email, d.email), notThisUser))
      .limit(1);
    if (emailOwner) errors.email = ["Another account already uses this email"];
  }

  if (role === "branch_admin" && !d.branchId) errors.branchId = ["Choose the branch this admin runs"];
  if (role !== "super_admin" && d.branchId && d.branchId !== current?.branchId) {
    const [branch] = await db
      .select({ id: s.branches.id })
      .from(s.branches)
      .where(and(eq(s.branches.id, d.branchId), eq(s.branches.isActive, true)))
      .limit(1);
    if (!branch) errors.branchId = ["Choose an active branch"];
  }

  return Object.keys(errors).length ? errors : null;
}

export async function createStaff(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const parsed = createStaffSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const d = parsed.data;
  const values = submittedValues(formData);

  const errors = await findProblems(d, d.role);
  if (errors) return { ok: false, message: "Please fix the highlighted fields.", errors, values };

  const passwordHash = await hashPassword(d.password);
  let userId: string;
  try {
    userId = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(s.users)
        .values({
          name: d.name,
          phone: d.phone,
          email: d.email ?? null,
          passwordHash,
          role: d.role,
          branchId: d.role === "super_admin" ? null : (d.branchId ?? null),
          // The admin typed this password, so the person picks their own at first login.
          mustChangePassword: true,
        })
        .returning({ id: s.users.id });
      if (d.role === "teacher") {
        await tx.insert(s.teachers).values({
          userId: user.id,
          qualification: d.qualification ?? null,
          specialization: d.specialization ?? null,
          joinedOn: d.joinedOn ?? null,
        });
      }
      return user.id;
    });
  } catch {
    return { ok: false, message: SAVE_FAILED, values };
  }

  revalidatePath("/admin/staff");
  redirect(`/admin/staff/${userId}`);
}

export async function updateStaff(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSuperAdmin();
  const parsed = updateStaffSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const d = parsed.data;
  const values = submittedValues(formData);

  const [current] = await db
    .select({ id: s.users.id, role: s.users.role, branchId: s.users.branchId })
    .from(s.users)
    .where(eq(s.users.id, d.userId))
    .limit(1);
  if (!current || !isStaffRole(current.role)) return { ok: false, message: "This staff member was not found." };
  const role = current.role;

  const errors = await findProblems(d, role, current);
  if (errors) return { ok: false, message: "Please fix the highlighted fields.", errors, values };

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(s.users)
        .set({
          name: d.name,
          phone: d.phone,
          email: d.email ?? null,
          branchId: role === "super_admin" ? null : (d.branchId ?? null),
        })
        .where(eq(s.users.id, d.userId));
      if (role === "teacher") {
        const teaching = {
          qualification: d.qualification ?? null,
          specialization: d.specialization ?? null,
          joinedOn: d.joinedOn ?? null,
        };
        await tx
          .insert(s.teachers)
          .values({ userId: d.userId, ...teaching })
          .onConflictDoUpdate({ target: s.teachers.userId, set: teaching });
      }
    });
  } catch {
    return { ok: false, message: SAVE_FAILED, values };
  }

  refresh();
  return { ok: true, message: "Details saved." };
}

// Loads the account an admin wants to act on. Returns null when it doesn't exist or
// is out of reach: a branch admin only reaches their own branch, never a super admin.
async function manageableUser(admin: CurrentUser, rawId: FormDataEntryValue | null) {
  const id = uuid.safeParse(rawId);
  if (!id.success) return null;

  const [target] = await db
    .select({
      id: s.users.id,
      phone: s.users.phone,
      role: s.users.role,
      branchId: s.users.branchId,
      studentBranchId: s.students.branchId,
    })
    .from(s.users)
    .leftJoin(s.students, eq(s.students.userId, s.users.id))
    .where(eq(s.users.id, id.data))
    .limit(1);
  if (!target) return null;

  const branchId = branchScope(admin);
  if (branchId === undefined) return target;
  if (target.role === "super_admin") return null;
  if (target.role === "student") return canAccessBranch(admin, target.studentBranchId) ? target : null;
  if (target.role !== "parent") return canAccessBranch(admin, target.branchId) ? target : null;

  // Parents have no branch of their own: they belong where their confirmed children study.
  const [child] = await db
    .select({ parentId: s.parents.id })
    .from(s.parents)
    .innerJoin(s.studentParents, eq(s.studentParents.parentId, s.parents.id))
    .innerJoin(s.students, eq(s.students.id, s.studentParents.studentId))
    .where(and(eq(s.parents.userId, target.id), eq(s.studentParents.verified, true), eq(s.students.branchId, branchId)))
    .limit(1);
  if (!child) return null;
  // Their login also opens another branch's records, so that needs a super admin.
  return (await parentsInOtherBranches([child.parentId], branchId)).size ? null : target;
}

export async function adminResetPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const target = await manageableUser(admin, formData.get("userId"));
  if (!target) return { ok: false, message: "You cannot manage this account." };
  if (target.id === admin.id) return { ok: false, message: "Use Change password for your own account." };

  const parsed = z.object({ password: newPassword }).safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);

  const passwordHash = await hashPassword(parsed.data.password);
  try {
    await db.transaction(async (tx) => {
      await tx.update(s.users).set({ passwordHash, mustChangePassword: true }).where(eq(s.users.id, target.id));
      await tx.delete(s.authSessions).where(eq(s.authSessions.userId, target.id));
      // Someone locked out by wrong tries can log in straight away.
      await tx.delete(s.loginAttempts).where(eq(s.loginAttempts.phone, target.phone));
      // Their Forgot password request, if any, is now dealt with.
      await closeResetRequests(tx, target.id);
    });
  } catch {
    return { ok: false, message: "The password could not be reset. Please try again." };
  }

  refresh();
  return { ok: true, message: "Password reset. They must choose their own when they next log in." };
}

const accountActiveSchema = z.object({ isActive: z.enum(["true", "false"]) });

export async function setAccountActive(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const target = await manageableUser(admin, formData.get("userId"));
  if (!target) return { ok: false, message: "You cannot manage this account." };

  const parsed = accountActiveSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);
  const isActive = parsed.data.isActive === "true";
  if (!isActive && target.id === admin.id) return { ok: false, message: "You cannot disable your own login." };

  try {
    const lastSuperAdmin = await db.transaction(async (tx) => {
      if (!isActive && target.role === "super_admin") {
        // Row locks stop two super admins disabling each other at the same moment.
        const superAdmins = await tx
          .select({ id: s.users.id })
          .from(s.users)
          .where(and(eq(s.users.role, "super_admin"), eq(s.users.isActive, true)))
          .for("update");
        if (!superAdmins.some((a) => a.id !== target.id)) return true;
      }
      await tx.update(s.users).set({ isActive }).where(eq(s.users.id, target.id));
      if (!isActive) await tx.delete(s.authSessions).where(eq(s.authSessions.userId, target.id));
      // Papers waiting with this person go to the next least busy checker.
      if (!isActive) await reassignPapersOf(tx, target.id);
      return false;
    });
    if (lastSuperAdmin) return { ok: false, message: "This is the last super admin, so this login must stay enabled." };
  } catch {
    return { ok: false, message: "The login could not be changed. Please try again." };
  }

  refresh();
  return { ok: true, message: isActive ? "Login enabled." : "Login disabled and signed out." };
}

// Clears a Forgot password request from the dashboard without resetting anything, for
// example when the person found their password.
export async function dismissResetRequest(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return;
  const visible = await listResetRequests(branchScope(admin));
  if (!visible.some((r) => r.id === id.data)) return;
  await db.update(s.passwordResets).set({ resolvedAt: new Date() }).where(eq(s.passwordResets.id, id.data));
  refresh();
}
