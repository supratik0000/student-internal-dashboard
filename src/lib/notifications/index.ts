import "server-only";
import { and, asc, count, desc, eq, exists, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { addDays, type Tx } from "@/lib/domain/codes";
import { duePayable } from "@/lib/data/fees";
import { todayIST } from "@/lib/format";
import { PAGE_SIZE, pageOffset } from "@/lib/pagination";
import { connectedChannels, sendEmail, sendWhatsApp, type LiveChannel } from "./senders";
import { renderEmail, whatsappValues, type MessagePayload, type Template } from "./templates";

// A message that keeps failing is tried this many times, once per run, then marked failed.
const MAX_ATTEMPTS = 3;
// Sent per run. Anything beyond this stays queued for the next run. A centre of about
// 1000 students can queue a few thousand messages at the start of a month.
const SEND_BATCH = 500;
// A channel that fails this many messages in a row is probably down or set up wrongly,
// so the run stops using it instead of wasting every message's tries.
const STOP_AFTER_FAILURES = 5;
// An absence alert is pointless after this long, for example once sending is connected.
const ABSENCE_ALERT_DAYS = 3;
const INSERT_CHUNK = 500;

export type NotificationStatus = (typeof s.notificationStatus.enumValues)[number];

type Contact = {
  studentId: string;
  parentId: string | null;
  userId: string | null;
  name: string;
  phone: string;
  email: string | null;
};

type NewMessage = typeof s.notifications.$inferInsert;

// One queued row per way of reaching this person. The dedupe key stops a repeat, so
// running this again never queues the same message twice.
function messagesFor(contact: Contact, template: Template, key: string, payload: Omit<MessagePayload, "recipientName" | "parentId">) {
  const addresses: Array<[LiveChannel, string | null]> = [
    ["whatsapp", contact.phone],
    ["email", contact.email],
  ];
  return addresses
    .filter((pair): pair is [LiveChannel, string] => Boolean(pair[1]))
    .map(([channel, toAddress]): NewMessage => ({
      channel,
      toAddress,
      userId: contact.userId,
      template,
      dedupeKey: `${key}:${contact.parentId ?? "student"}:${channel}`,
      payload: { ...payload, recipientName: contact.name, parentId: contact.parentId ?? undefined } satisfies MessagePayload,
    }));
}

async function insertQueued(rows: NewMessage[]) {
  let queued = 0;
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    const added = await db
      .insert(s.notifications)
      .values(rows.slice(i, i + INSERT_CHUNK))
      .onConflictDoNothing({ target: s.notifications.dedupeKey })
      .returning({ id: s.notifications.id });
    queued += added.length;
  }
  return queued;
}

// Only confirmed parents count. An unconfirmed link is a mobile number a student typed,
// so that person must not be told about this child. A switched-off login is left out too.
async function parentContacts(studentIds: string[]): Promise<Contact[]> {
  return db
    .select({
      studentId: s.studentParents.studentId,
      parentId: s.parents.id,
      userId: s.parents.userId,
      name: s.parents.name,
      phone: s.parents.phone,
      email: s.parents.email,
    })
    .from(s.studentParents)
    .innerJoin(s.parents, eq(s.parents.id, s.studentParents.parentId))
    .leftJoin(s.users, eq(s.users.id, s.parents.userId))
    .where(
      and(
        inArray(s.studentParents.studentId, studentIds),
        eq(s.studentParents.verified, true),
        or(isNull(s.parents.userId), eq(s.users.isActive, true)),
      ),
    );
}

// Queues an alert for each parent of the students marked absent. The attendance is
// already saved when this runs, so a problem here is logged and never fails that save.
export async function enqueueAbsenceAlerts(input: { batchId: string; date: string; studentIds: string[] }) {
  const { batchId, date, studentIds } = input;
  if (!studentIds.length) return 0;
  try {
    const [batch] = await db.select({ name: s.batches.name }).from(s.batches).where(eq(s.batches.id, batchId)).limit(1);
    if (!batch) return 0;
    const [contacts, students] = await Promise.all([
      parentContacts(studentIds),
      db
        .select({ id: s.students.id, name: s.users.name })
        .from(s.students)
        .innerJoin(s.users, eq(s.users.id, s.students.userId))
        .where(inArray(s.students.id, studentIds)),
    ]);
    const names = new Map(students.map((student) => [student.id, student.name]));
    return await insertQueued(
      contacts.flatMap((contact) =>
        messagesFor(contact, "absence_alert", `absence:${batchId}:${date}:${contact.studentId}`, {
          studentId: contact.studentId,
          studentName: names.get(contact.studentId) ?? "Your child",
          batchId,
          batchName: batch.name,
          date,
        }),
      ),
    );
  } catch (err) {
    console.error("enqueueAbsenceAlerts failed", (err as { cause?: unknown } | null)?.cause ?? err);
    return 0;
  }
}

// Queues a reminder for fees due within the centre's reminder days, and another once
// they are overdue. A student with no confirmed parent gets their own reminder. The due
// date is part of the key, so moving a due date earns a new reminder.
export async function enqueueFeeReminders() {
  const [centre] = await db.select({ days: s.centres.feeReminderDays }).from(s.centres).limit(1);
  if (!centre) return 0;
  const today = todayIST();

  const dues = await db
    .select({
      id: s.feeDues.id,
      title: s.feeDues.title,
      dueDate: s.feeDues.dueDate,
      payable: sql<number>`(${duePayable})::int`,
      studentId: s.students.id,
      userId: s.users.id,
      studentName: s.users.name,
      phone: s.users.phone,
      email: s.users.email,
    })
    .from(s.feeDues)
    .innerJoin(s.students, eq(s.students.id, s.feeDues.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(
      and(
        eq(s.feeDues.status, "unpaid"),
        lte(s.feeDues.dueDate, addDays(today, centre.days)),
        sql`${duePayable} > 0`,
        ne(s.students.status, "dropped"),
        eq(s.users.isActive, true),
      ),
    );
  if (!dues.length) return 0;

  const parents = await parentContacts([...new Set(dues.map((due) => due.studentId))]);
  const byStudent = new Map<string, Contact[]>();
  for (const parent of parents) byStudent.set(parent.studentId, [...(byStudent.get(parent.studentId) ?? []), parent]);

  return insertQueued(
    dues.flatMap((due) => {
      const template: Template = due.dueDate < today ? "fee_overdue" : "fee_due_soon";
      const self: Contact = { studentId: due.studentId, parentId: null, userId: due.userId, name: due.studentName, phone: due.phone, email: due.email };
      return (byStudent.get(due.studentId) ?? [self]).flatMap((contact) =>
        messagesFor(contact, template, `${template}:${due.id}:${due.dueDate}`, {
          studentId: due.studentId,
          studentName: due.studentName,
          dueId: due.id,
          title: due.title,
          amount: due.payable,
          dueDate: due.dueDate,
        }),
      );
    }),
  );
}

// Queues an alert about a new job notice for admitted students, the same people who see
// placements. The notice is already saved when this runs, so a problem here is logged and
// never fails that save.
export async function enqueueJobNoticeAlert(input: { noticeId: string; title: string; organisation: string }) {
  const { noticeId, title, organisation } = input;
  try {
    const students = await db
      .select({ studentId: s.students.id, userId: s.users.id, name: s.users.name, phone: s.users.phone, email: s.users.email })
      .from(s.students)
      .innerJoin(s.users, eq(s.users.id, s.students.userId))
      .where(and(inArray(s.students.status, ["active", "completed"]), eq(s.users.isActive, true)));
    return await insertQueued(
      students.flatMap((student) =>
        messagesFor({ ...student, parentId: null }, "job_notice", `job_notice:${noticeId}:${student.studentId}`, {
          studentId: student.studentId,
          studentName: student.name,
          noticeId,
          title,
          organisation,
        }),
      ),
    );
  } catch (err) {
    console.error("enqueueJobNoticeAlert failed", (err as { cause?: unknown } | null)?.cause ?? err);
    return 0;
  }
}

// ---------------------------------------------------------------- sending

type QueuedRow = typeof s.notifications.$inferSelect;

// Who the message goes to right now. A message can wait a long time when sending isn't
// connected, so a parent removed since then gets nothing, and new details are used.
async function currentRecipient(tx: Tx, row: QueuedRow, payload: MessagePayload) {
  if (payload.parentId) {
    const [parent] = await tx
      .select({ name: s.parents.name, phone: s.parents.phone, email: s.parents.email })
      .from(s.studentParents)
      .innerJoin(s.parents, eq(s.parents.id, s.studentParents.parentId))
      .leftJoin(s.users, eq(s.users.id, s.parents.userId))
      .where(
        and(
          eq(s.studentParents.studentId, payload.studentId),
          eq(s.studentParents.parentId, payload.parentId),
          eq(s.studentParents.verified, true),
          or(isNull(s.parents.userId), eq(s.users.isActive, true)),
        ),
      )
      .limit(1);
    if (!parent) return null;
    const to = row.channel === "whatsapp" ? parent.phone : parent.email;
    return to ? { to, name: parent.name } : null;
  }

  const [student] = await tx
    .select({ name: s.users.name, phone: s.users.phone, email: s.users.email })
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(and(eq(s.students.id, payload.studentId), eq(s.users.isActive, true)))
    .limit(1);
  if (!student) return null;
  const to = row.channel === "whatsapp" ? student.phone : student.email;
  return to ? { to, name: student.name } : null;
}

// Fills in today's details. Returns null when the message no longer applies: the fee
// was paid, the due date moved, the absence was corrected, or the job closed.
async function currentDetails(tx: Tx, row: QueuedRow, payload: MessagePayload): Promise<MessagePayload | null> {
  const today = todayIST();

  if (row.template === "job_notice") {
    if (!payload.noticeId) return null;
    const [notice] = await tx
      .select({ title: s.jobNotices.title, organisation: s.jobNotices.organisation, status: s.jobNotices.status, lastDate: s.jobNotices.lastDate })
      .from(s.jobNotices)
      .where(eq(s.jobNotices.id, payload.noticeId))
      .limit(1);
    if (!notice || notice.status === "closed" || (notice.lastDate && notice.lastDate < today)) return null;
    return { ...payload, title: notice.title, organisation: notice.organisation };
  }

  if (row.template === "absence_alert") {
    if (!payload.batchId || !payload.date || payload.date < addDays(today, -ABSENCE_ALERT_DAYS)) return null;
    const [mark] = await tx
      .select({ status: s.attendance.status })
      .from(s.attendance)
      .where(and(eq(s.attendance.batchId, payload.batchId), eq(s.attendance.studentId, payload.studentId), eq(s.attendance.date, payload.date)))
      .limit(1);
    return mark?.status === "absent" ? payload : null;
  }

  if (!payload.dueId) return null;
  const [due] = await tx
    .select({
      title: s.feeDues.title,
      dueDate: s.feeDues.dueDate,
      status: s.feeDues.status,
      payable: sql<number>`(${duePayable})::int`,
      studentStatus: s.students.status,
    })
    .from(s.feeDues)
    .innerJoin(s.students, eq(s.students.id, s.feeDues.studentId))
    .where(eq(s.feeDues.id, payload.dueId))
    .limit(1);
  if (!due || due.status !== "unpaid" || due.payable <= 0 || due.studentStatus === "dropped") return null;
  if (due.dueDate !== payload.dueDate) return null;
  // Once the date passes, the overdue reminder takes over from this one.
  if (row.template === "fee_due_soon" && due.dueDate < today) return null;
  return { ...payload, title: due.title, amount: due.payable };
}

async function deliver(row: QueuedRow, to: string, payload: MessagePayload, centre: { name: string; phone: string | null }) {
  const template = row.template as Template;
  if (row.channel === "email") {
    const { subject, text } = renderEmail(template, payload, centre);
    await sendEmail(to, subject, text);
  } else {
    await sendWhatsApp(to, template, whatsappValues(template, payload, centre.name));
  }
}

type Outcome = "sent" | "retrying" | "failed" | "dropped" | "busy";

// The row stays locked until its result is saved, so a manual run and the hourly run
// can overlap, even on two servers, without sending anything twice.
async function sendOne(id: string, centre: { name: string; phone: string | null }): Promise<Outcome> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(s.notifications)
      .where(and(eq(s.notifications.id, id), eq(s.notifications.status, "queued")))
      .for("update", { skipLocked: true })
      .limit(1);
    if (!row) return "busy";

    const saved = row.payload as MessagePayload;
    const recipient = await currentRecipient(tx, row, saved);
    const details = recipient ? await currentDetails(tx, row, saved) : null;
    // Nothing to tell anyone any more. This isn't a failure, so it leaves the queue quietly.
    if (!recipient || !details) {
      await tx.delete(s.notifications).where(eq(s.notifications.id, id));
      return "dropped";
    }

    const payload = { ...details, recipientName: recipient.name };
    try {
      await deliver(row, recipient.to, payload, centre);
    } catch (err) {
      const attempts = (saved.attempts ?? 0) + 1;
      const gaveUp = attempts >= MAX_ATTEMPTS;
      await tx
        .update(s.notifications)
        .set({
          status: gaveUp ? "failed" : "queued",
          error: (err instanceof Error ? err.message : "Could not send this message.").slice(0, 300),
          payload: { ...saved, attempts },
        })
        .where(eq(s.notifications.id, id));
      return gaveUp ? "failed" : "retrying";
    }

    await tx
      .update(s.notifications)
      .set({ status: "sent", sentAt: new Date(), error: null, toAddress: recipient.to, payload })
      .where(eq(s.notifications.id, id));
    return "sent";
  });
}

export type SendResult = { connected: boolean; sent: number; failed: number; dropped: number; waiting: number };

// Sends what is queued on the connected channels, or just one message. With nothing
// connected this does nothing and every message stays queued.
export async function sendQueued(onlyId?: string): Promise<SendResult> {
  const channels = connectedChannels();
  const result: SendResult = { connected: channels.length > 0, sent: 0, failed: 0, dropped: 0, waiting: 0 };

  if (channels.length) {
    const [centre] = await db.select({ name: s.centres.name, phone: s.centres.phone }).from(s.centres).limit(1);
    const batch = await db
      .select({ id: s.notifications.id, channel: s.notifications.channel })
      .from(s.notifications)
      .where(and(eq(s.notifications.status, "queued"), inArray(s.notifications.channel, channels), onlyId ? eq(s.notifications.id, onlyId) : undefined))
      .orderBy(asc(s.notifications.createdAt))
      .limit(SEND_BATCH);

    const failuresInARow = new Map<string, number>();
    for (const { id, channel } of batch) {
      const failures = failuresInARow.get(channel) ?? 0;
      if (failures >= STOP_AFTER_FAILURES) continue;
      const outcome = await sendOne(id, centre ?? { name: "Your centre", phone: null });
      if (outcome === "sent") result.sent += 1;
      if (outcome === "failed") result.failed += 1;
      if (outcome === "dropped") result.dropped += 1;
      failuresInARow.set(channel, outcome === "failed" || outcome === "retrying" ? failures + 1 : 0);
    }
  }

  const [{ n }] = await db.select({ n: count() }).from(s.notifications).where(eq(s.notifications.status, "queued"));
  result.waiting = n;
  return result;
}

// ---------------------------------------------------------------- admin screen

// A message belongs to its student's branch. Compared as text, so a row with an
// unexpected payload is simply left out instead of breaking the list.
function inBranch(branchId?: string) {
  if (!branchId) return undefined;
  return exists(
    db
      .select({ id: s.students.id })
      .from(s.students)
      .where(and(sql`${s.students.id}::text = ${s.notifications.payload}->>'studentId'`, eq(s.students.branchId, branchId))),
  );
}

export async function countNotifications(branchId?: string) {
  const rows = await db
    .select({ status: s.notifications.status, n: count() })
    .from(s.notifications)
    .where(inBranch(branchId))
    .groupBy(s.notifications.status);
  const totals: Record<NotificationStatus, number> = { queued: 0, sent: 0, failed: 0 };
  for (const row of rows) totals[row.status] = row.n;
  return totals;
}

export async function listNotifications(filters: { status: NotificationStatus; page: number; branchId?: string }) {
  // The queue reads oldest first, the way it will be sent. The others show the latest first.
  const order = filters.status === "queued" ? asc(s.notifications.createdAt) : desc(sql`coalesce(${s.notifications.sentAt}, ${s.notifications.createdAt})`);
  return db
    .select({
      id: s.notifications.id,
      channel: s.notifications.channel,
      toAddress: s.notifications.toAddress,
      template: s.notifications.template,
      payload: s.notifications.payload,
      status: s.notifications.status,
      error: s.notifications.error,
      sentAt: s.notifications.sentAt,
      createdAt: s.notifications.createdAt,
    })
    .from(s.notifications)
    .where(and(eq(s.notifications.status, filters.status), inBranch(filters.branchId)))
    .orderBy(order, asc(s.notifications.id))
    .limit(PAGE_SIZE)
    .offset(pageOffset(filters.page));
}

// Puts failed messages back in the queue with their tries reset. Pass an id for one
// message or leave it out for all of them. Returns the ids moved.
export async function requeueFailed(opts: { id?: string; branchId?: string }) {
  const moved = await db
    .update(s.notifications)
    .set({ status: "queued", error: null, payload: sql`${s.notifications.payload} || '{"attempts":0}'::jsonb` })
    .where(and(eq(s.notifications.status, "failed"), opts.id ? eq(s.notifications.id, opts.id) : undefined, inBranch(opts.branchId)))
    .returning({ id: s.notifications.id });
  return moved.map((row) => row.id);
}
