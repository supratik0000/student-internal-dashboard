import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { and, count, eq, gt, lt, ne, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";

export const SESSION_COOKIE = "sd_session";
const SESSION_DAYS = 30;

export type Role = (typeof s.userRole.enumValues)[number];

export type CurrentUser = {
  id: string;
  name: string;
  phone: string;
  role: Role;
  branchId: string | null;
  mustChangePassword: boolean;
};

export const ADMIN_ROLES: Role[] = ["super_admin", "branch_admin"];

export function homeFor(role: Role): string {
  switch (role) {
    case "super_admin":
    case "branch_admin":
      return "/admin";
    case "teacher":
      return "/teacher";
    case "student":
      return "/student";
    case "parent":
      return "/parent";
  }
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const userAgent = (await headers()).get("user-agent")?.slice(0, 300) ?? null;

  await db.insert(s.authSessions).values({ id: hashToken(token), userId, expiresAt, userAgent });
  await db.update(s.users).set({ lastLoginAt: new Date() }).where(eq(s.users.id, userId));

  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function deleteSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(s.authSessions).where(eq(s.authSessions.id, hashToken(token)));
  store.delete(SESSION_COOKIE);
}

// Logs the user out everywhere except the device making this request.
export async function deleteOtherSessions(userId: string) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  await db
    .delete(s.authSessions)
    .where(and(eq(s.authSessions.userId, userId), token ? ne(s.authSessions.id, hashToken(token)) : undefined));
}

// Reads the session cookie and returns the signed-in user, or null.
// Wrapped in React `cache` so several components in one request share one lookup.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Everything after a session read is per-request (times, "today", fresh data),
  // so tell Next.js not to try to prerender past this point.
  await connection();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const [row] = await db
    .select({
      id: s.users.id,
      name: s.users.name,
      phone: s.users.phone,
      role: s.users.role,
      branchId: s.users.branchId,
      isActive: s.users.isActive,
      mustChangePassword: s.users.mustChangePassword,
    })
    .from(s.authSessions)
    .innerJoin(s.users, eq(s.users.id, s.authSessions.userId))
    .where(and(eq(s.authSessions.id, hashToken(token)), gt(s.authSessions.expiresAt, new Date())))
    .limit(1);

  if (!row || !row.isActive) return null;
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    role: row.role,
    branchId: row.branchId,
    mustChangePassword: row.mustChangePassword,
  };
});

// For the change-password page and its action, which must stay open while
// mustChangePassword is set. Everything else uses requireUser().
export async function requireSession(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

// Use at the top of every protected page and every Server Action.
export async function requireUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await requireSession();
  if (user.mustChangePassword) redirect("/account/password");
  if (roles && !roles.includes(user.role)) redirect(homeFor(user.role));
  return user;
}

export const requireAdmin = () => requireUser(ADMIN_ROLES);

// Settings, staff, courses, subjects, fee plans and mock tests reach every branch,
// so only the super admin changes them. A branch admin manages their own branch's batches.
export const requireSuperAdmin = () => requireUser(["super_admin"]);

// Teachers and admins share attendance, tests, marks and study material. Which batches a
// teacher or branch admin may touch is checked separately (canManageBatch).
export const requireStaff = () => requireUser(["teacher", ...ADMIN_ROLES]);

// Limits kept in the login_attempts table. The key is a mobile number for logins
// and "ip:<address>" for sign-ups. Everyone on the centre's Wi-Fi shares one address, so
// the sign-up limit leaves room for whole classes registering together.
export const LOGIN_LIMIT = { max: 5, minutes: 15 };
export const SIGNUP_LIMIT = { max: 100, minutes: 60 };
const OLDEST_ATTEMPT_MINUTES = Math.max(LOGIN_LIMIT.minutes, SIGNUP_LIMIT.minutes);

// Uses up one try, or returns false when the limit is reached. A try is counted
// before the password is checked and the lock makes count-and-insert one step,
// so a burst of parallel guesses can't slip past the limit.
export async function takeAttempt(key: string, limit: { max: number; minutes: number }) {
  const now = Date.now();
  const allowed = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
    const [{ used }] = await tx
      .select({ used: count() })
      .from(s.loginAttempts)
      .where(
        and(
          eq(s.loginAttempts.phone, key),
          gt(s.loginAttempts.createdAt, new Date(now - limit.minutes * 60_000)),
        ),
      );
    if (used >= limit.max) return false;
    await tx.insert(s.loginAttempts).values({ phone: key });
    return true;
  });

  // Housekeeping only: if two requests collide here, the next one tidies up.
  await db
    .delete(s.loginAttempts)
    .where(lt(s.loginAttempts.createdAt, new Date(now - OLDEST_ATTEMPT_MINUTES * 60_000)))
    .catch(() => undefined);
  return allowed;
}

export async function clearAttempts(key: string) {
  await db.delete(s.loginAttempts).where(eq(s.loginAttempts.phone, key));
}

// The reverse proxy adds the visitor's address as the last x-forwarded-for entry.
// Anything before it was sent by the visitor, so it can be faked.
export async function clientIp() {
  const list = await headers();
  return list.get("x-forwarded-for")?.split(",").at(-1)?.trim() || list.get("x-real-ip") || "unknown";
}
