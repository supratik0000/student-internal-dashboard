import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Tx } from "@/lib/domain/codes";
import { connectionStatus, sendEmail, sendSmsCode, sendWhatsAppCode, smsConnected } from "@/lib/notifications/senders";

export const CODE_MINUTES = 10;
export const MAX_CODE_TRIES = 5;
// Requests older than this drop off the admin dashboard.
const OPEN_DAYS = 14;

export type CodeChannel = "email" | "sms" | "whatsapp";

export const CHANNEL_LABELS: Record<CodeChannel, string> = { email: "Email", sms: "SMS", whatsapp: "WhatsApp" };

// The ways a code can be sent right now. The same for every visitor, so the page shows
// nothing about any one account.
export function codeChannels(): CodeChannel[] {
  const status = connectionStatus();
  return [status.email ? "email" : null, smsConnected() ? "sms" : null, status.whatsapp ? "whatsapp" : null].filter(
    (c): c is CodeChannel => c !== null,
  );
}

// The user id is mixed in, so the same code for two people never gives the same hash.
function hashCode(userId: string, code: string) {
  return createHash("sha256").update(`${userId}:${code}`).digest("hex");
}

// Records a "forgot password" request for this mobile, so the centre sees it, and sends a
// 6-digit code by the chosen channel when it is connected and the account can receive it
// (email needs an address on the account). Does nothing for an unknown or switched-off
// account, and the caller shows the same answer either way.
export async function requestPasswordReset(phone: string, channel: CodeChannel | null) {
  const [user] = await db
    .select({ id: s.users.id, name: s.users.name, email: s.users.email, isActive: s.users.isActive })
    .from(s.users)
    .where(eq(s.users.phone, phone))
    .limit(1);
  if (!user?.isActive) return;

  const canSend = channel !== null && codeChannels().includes(channel) && (channel !== "email" || Boolean(user.email));
  const code = canSend ? String(randomInt(0, 1_000_000)).padStart(6, "0") : null;
  const values = {
    tokenHash: code ? hashCode(user.id, code) : null,
    channel: code ? channel : null,
    attempts: 0,
    expiresAt: code ? new Date(Date.now() + CODE_MINUTES * 60 * 1000) : null,
    usedAt: null,
  };

  // One open request per person is enough for the dashboard. A new code replaces the old one.
  const [open] = await db
    .select({ id: s.passwordResets.id })
    .from(s.passwordResets)
    .where(and(eq(s.passwordResets.userId, user.id), isNull(s.passwordResets.resolvedAt)))
    .limit(1);
  if (open) await db.update(s.passwordResets).set({ ...values, createdAt: new Date() }).where(eq(s.passwordResets.id, open.id));
  else await db.insert(s.passwordResets).values({ userId: user.id, ...values });

  if (!code) return;
  if (channel === "sms") return sendSmsCode(phone, code);
  if (channel === "whatsapp") return sendWhatsAppCode(phone, code);

  const [centre] = await db.select({ name: s.centres.name, phone: s.centres.phone }).from(s.centres).limit(1);
  const centreName = centre?.name ?? "the centre";
  await sendEmail(
    user.email!,
    `${code} is your password reset code – ${centreName}`,
    [
      `Hello ${user.name},`,
      "",
      `Your code to reset the password for your ${centreName} account (${phone}) is:`,
      "",
      `    ${code}`,
      "",
      `It works for ${CODE_MINUTES} minutes. Don't share it with anyone, including the centre.`,
      "If you didn't ask for this, ignore this email. Your password stays the same.",
      centre?.phone ? `Questions? Call ${centre.phone}.` : "",
    ].join("\n"),
  );
}

export type CodeCheck =
  | { ok: true; userId: string; phone: string; role: (typeof s.userRole.enumValues)[number] }
  | { ok: false; reason: "wrong"; triesLeft: number }
  | { ok: false; reason: "expired" };

// Checks a code for this mobile. A right code is used up and closes the person's requests;
// a wrong one counts against the code, which stops working after MAX_CODE_TRIES. The row is
// locked, so parallel guesses are counted one at a time.
export async function checkResetCode(tx: Tx, phone: string, code: string): Promise<CodeCheck> {
  const [row] = await tx
    .select({
      id: s.passwordResets.id,
      tokenHash: s.passwordResets.tokenHash,
      attempts: s.passwordResets.attempts,
      expiresAt: s.passwordResets.expiresAt,
      userId: s.users.id,
      role: s.users.role,
      isActive: s.users.isActive,
    })
    .from(s.passwordResets)
    .innerJoin(s.users, eq(s.users.id, s.passwordResets.userId))
    .where(and(eq(s.users.phone, phone), isNull(s.passwordResets.resolvedAt), isNull(s.passwordResets.usedAt)))
    .for("update", { of: s.passwordResets })
    .limit(1);

  if (!row?.tokenHash || !row.expiresAt || !row.isActive || row.expiresAt < new Date() || row.attempts >= MAX_CODE_TRIES) {
    return { ok: false, reason: "expired" };
  }
  const given = Buffer.from(hashCode(row.userId, code));
  if (!timingSafeEqual(given, Buffer.from(row.tokenHash))) {
    await tx.update(s.passwordResets).set({ attempts: row.attempts + 1 }).where(eq(s.passwordResets.id, row.id));
    const triesLeft = MAX_CODE_TRIES - row.attempts - 1;
    return triesLeft > 0 ? { ok: false, reason: "wrong", triesLeft } : { ok: false, reason: "expired" };
  }
  await tx.update(s.passwordResets).set({ usedAt: new Date() }).where(eq(s.passwordResets.id, row.id));
  await closeResetRequests(tx, row.userId);
  return { ok: true, userId: row.userId, phone, role: row.role };
}

// Marks this person's open requests as dealt with: their password has just been reset.
export async function closeResetRequests(tx: Tx | typeof db, userId: string) {
  await tx
    .update(s.passwordResets)
    .set({ resolvedAt: new Date() })
    .where(and(eq(s.passwordResets.userId, userId), isNull(s.passwordResets.resolvedAt)));
}

export type ResetRequest = {
  id: string;
  createdAt: Date;
  channel: CodeChannel | null;
  userId: string;
  name: string;
  phone: string;
  role: (typeof s.userRole.enumValues)[number];
  studentId: string | null;
  childId: string | null;
  branchId: string | null;
};

// Open requests for the admin dashboard. Pass a branch to see only that branch's people:
// a parent belongs to the branch of a confirmed child.
export async function listResetRequests(branchId?: string): Promise<ResetRequest[]> {
  const { rows } = await db.execute<{
    id: string;
    created_at: string;
    channel: CodeChannel | null;
    user_id: string;
    name: string;
    phone: string;
    role: ResetRequest["role"];
    student_id: string | null;
    child_id: string | null;
    branch_id: string | null;
  }>(sql`
    select r.id, r.created_at, r.channel, u.id as user_id, u.name, u.phone, u.role,
      st.id as student_id, child.student_id as child_id,
      coalesce(st.branch_id, u.branch_id, child.branch_id) as branch_id
    from ${s.passwordResets} r
    join ${s.users} u on u.id = r.user_id
    left join ${s.students} st on st.user_id = u.id
    left join lateral (
      select s2.id as student_id, s2.branch_id
      from ${s.parents} p
      join ${s.studentParents} sp on sp.parent_id = p.id and sp.verified
      join ${s.students} s2 on s2.id = sp.student_id
      where p.user_id = u.id
      order by s2.created_at
      limit 1
    ) child on true
    where r.resolved_at is null and r.created_at > now() - make_interval(days => ${OPEN_DAYS})
    order by r.created_at desc
  `);
  return rows
    .map((r) => ({
      id: r.id,
      createdAt: new Date(r.created_at),
      channel: r.channel,
      userId: r.user_id,
      name: r.name,
      phone: r.phone,
      role: r.role,
      studentId: r.student_id,
      childId: r.child_id,
      branchId: r.branch_id,
    }))
    .filter((r) => branchId === undefined || (r.branchId === branchId && r.role !== "super_admin"));
}
