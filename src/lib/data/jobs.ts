import "server-only";
import { and, asc, count, desc, eq, getTableColumns, ilike, inArray, or, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { assertStudentAccess } from "@/lib/access";
import type { CurrentUser } from "@/lib/auth";
import { todayIST } from "@/lib/format";
import { PAGE_SIZE, pageOffset } from "@/lib/pagination";
import { uuid } from "@/lib/validation";

// Callers must check the user's role with requireUser() before calling these.

type JobStage = (typeof s.jobStatus.enumValues)[number];
type JobType = (typeof s.jobType.enumValues)[number];

// The stage a notice is really at today. Nothing is written back, so the stored stage stays
// as the admin left it. The last date is the last day to apply, which is why it only closes
// notices still taking applications: admit card, exam and result come after it by nature.
function shownStatus(today: string) {
  return sql<JobStage>`case
    when ${s.jobNotices.status} in ('upcoming', 'live') and ${s.jobNotices.lastDate} < ${today} then 'closed'
    else ${s.jobNotices.status}
  end`;
}

// Latest open notices, for the dashboard card. The full list is on the jobs page.
export async function listJobNotices(limit = 6) {
  const shown = shownStatus(todayIST());
  return db
    .select({ ...getTableColumns(s.jobNotices), status: shown })
    .from(s.jobNotices)
    .where(sql`${shown} <> 'closed'`)
    .orderBy(desc(s.jobNotices.createdAt))
    .limit(limit);
}

export type NoticeView =
  | "company-upcoming"
  | "company-live"
  | "govt-upcoming"
  | "govt-running"
  | "govt-admit-card"
  | "govt-exam"
  | "govt-result";

const soonestFirst = (date: AnyColumn) => sql`${date} asc nulls last`;
const latestFirst = (date: AnyColumn) => sql`${date} desc nulls last`;

// How each list on the student jobs page picks and sorts its notices.
const NOTICE_VIEWS: Record<NoticeView, { type: JobType; stages: JobStage[]; order: SQL }> = {
  "company-upcoming": { type: "private", stages: ["upcoming"], order: soonestFirst(s.jobNotices.lastDate) },
  // A company drive past its applications is still under way, so later stages stay with Live.
  "company-live": {
    type: "private",
    stages: ["live", "admit_card", "exam_scheduled", "result"],
    order: soonestFirst(s.jobNotices.lastDate),
  },
  "govt-upcoming": { type: "govt", stages: ["upcoming"], order: soonestFirst(s.jobNotices.lastDate) },
  "govt-running": { type: "govt", stages: ["live"], order: soonestFirst(s.jobNotices.lastDate) },
  "govt-admit-card": { type: "govt", stages: ["admit_card"], order: soonestFirst(s.jobNotices.admitCardDate) },
  "govt-exam": { type: "govt", stages: ["exam_scheduled"], order: soonestFirst(s.jobNotices.examDate) },
  "govt-result": { type: "govt", stages: ["result"], order: latestFirst(s.jobNotices.resultDate) },
};

export async function countNoticesByView() {
  // Grouped through a subquery: the shown stage carries a query parameter, so grouping by the
  // expression directly would fail because Postgres can't match it to the selected one.
  const notices = db
    .select({ type: s.jobNotices.type, stage: shownStatus(todayIST()).as("stage") })
    .from(s.jobNotices)
    .as("notices");
  const rows = await db
    .select({ type: notices.type, stage: notices.stage, n: count() })
    .from(notices)
    .groupBy(notices.type, notices.stage);

  const counts = {} as Record<NoticeView, number>;
  for (const view of Object.keys(NOTICE_VIEWS) as NoticeView[]) {
    const { type, stages } = NOTICE_VIEWS[view];
    counts[view] = rows
      .filter((r) => r.type === type && stages.includes(r.stage))
      .reduce((a, r) => a + r.n, 0);
  }
  return counts;
}

export async function listStudentNotices(view: NoticeView, page: number) {
  const { type, stages, order } = NOTICE_VIEWS[view];
  const shown = shownStatus(todayIST());
  return db
    .select({ ...getTableColumns(s.jobNotices), status: shown })
    .from(s.jobNotices)
    .where(and(eq(s.jobNotices.type, type), inArray(shown, stages)))
    .orderBy(order, desc(s.jobNotices.createdAt), asc(s.jobNotices.id))
    .limit(PAGE_SIZE)
    .offset(pageOffset(page));
}

export async function listNoticesForAdmin(filters: { q?: string; type?: JobType; stage?: JobStage; page: number }) {
  const shown = shownStatus(todayIST());
  const conditions: Array<SQL | undefined> = [];
  if (filters.type) conditions.push(eq(s.jobNotices.type, filters.type));
  if (filters.stage) conditions.push(eq(shown, filters.stage));
  if (filters.q) {
    const q = `%${filters.q.trim()}%`;
    conditions.push(or(ilike(s.jobNotices.title, q), ilike(s.jobNotices.organisation, q), ilike(s.jobNotices.location, q)));
  }
  const where = and(...conditions);

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        ...getTableColumns(s.jobNotices),
        shownStatus: shown,
        interested: sql<number>`(select count(*)::int from ${s.jobApplications} a where a.notice_id = ${s.jobNotices}.id)`,
      })
      .from(s.jobNotices)
      .where(where)
      .orderBy(desc(s.jobNotices.createdAt), asc(s.jobNotices.id))
      .limit(PAGE_SIZE)
      .offset(pageOffset(filters.page)),
    db.select({ total: count() }).from(s.jobNotices).where(where),
  ]);
  return { rows, total };
}

export async function getJobNotice(id: string) {
  const [row] = await db
    .select({ ...getTableColumns(s.jobNotices), shownStatus: shownStatus(todayIST()) })
    .from(s.jobNotices)
    .where(eq(s.jobNotices.id, id))
    .limit(1);
  return row ?? null;
}

// Newest first. Rows with no date go last, then newest added, then id so pages stay stable.
const placedOrder = [latestFirst(s.placements.placedOn), desc(s.placements.createdAt), asc(s.placements.id)];

// Names and packages: only call this for admitted students.
export async function listPlacedStudents(page: number) {
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: s.placements.id,
        name: s.users.name,
        companyName: s.placements.companyName,
        jobRole: s.placements.jobRole,
        packageLpa: s.placements.packageLpa,
        placedOn: s.placements.placedOn,
      })
      .from(s.placements)
      .innerJoin(s.students, eq(s.students.id, s.placements.studentId))
      .innerJoin(s.users, eq(s.users.id, s.students.userId))
      .orderBy(...placedOrder)
      .limit(PAGE_SIZE)
      .offset(pageOffset(page)),
    db.select({ total: count() }).from(s.placements),
  ]);
  return { rows, total };
}

export async function listPlacements(filters: { q?: string; branchId?: string; page: number }) {
  const conditions: Array<SQL | undefined> = [];
  if (filters.branchId) conditions.push(eq(s.students.branchId, filters.branchId));
  if (filters.q) {
    const q = `%${filters.q.trim()}%`;
    conditions.push(
      or(
        ilike(s.users.name, q),
        ilike(s.users.phone, q),
        ilike(s.students.studentCode, q),
        ilike(s.placements.companyName, q),
      ),
    );
  }
  const where = and(...conditions);

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: s.placements.id,
        studentId: s.placements.studentId,
        name: s.users.name,
        phone: s.users.phone,
        studentCode: s.students.studentCode,
        companyName: s.placements.companyName,
        jobRole: s.placements.jobRole,
        packageLpa: s.placements.packageLpa,
        placedOn: s.placements.placedOn,
      })
      .from(s.placements)
      .innerJoin(s.students, eq(s.students.id, s.placements.studentId))
      .innerJoin(s.users, eq(s.users.id, s.students.userId))
      .where(where)
      .orderBy(...placedOrder)
      .limit(PAGE_SIZE)
      .offset(pageOffset(filters.page)),
    db
      .select({ total: count() })
      .from(s.placements)
      .innerJoin(s.students, eq(s.students.id, s.placements.studentId))
      .innerJoin(s.users, eq(s.users.id, s.students.userId))
      .where(where),
  ]);
  return { rows, total };
}

export async function getPlacement(id: string) {
  const [row] = await db
    .select({
      id: s.placements.id,
      studentId: s.placements.studentId,
      branchId: s.students.branchId,
      name: s.users.name,
      phone: s.users.phone,
      studentCode: s.students.studentCode,
      companyName: s.placements.companyName,
      jobRole: s.placements.jobRole,
      packageLpa: s.placements.packageLpa,
      placedOn: s.placements.placedOn,
    })
    .from(s.placements)
    .innerJoin(s.students, eq(s.students.id, s.placements.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(eq(s.placements.id, id))
    .limit(1);
  return row ?? null;
}

const PICKER_SIZE = 8;

// Search behind the student picker on the placement and library forms.
export async function searchAdmittedStudents(term: string, branchId?: string) {
  const q = `%${term}%`;
  const rows = await db
    .select({
      id: s.students.id,
      name: s.users.name,
      phone: s.users.phone,
      studentCode: s.students.studentCode,
    })
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(
      and(
        inArray(s.students.status, ["active", "completed"]),
        branchId ? eq(s.students.branchId, branchId) : undefined,
        or(ilike(s.users.name, q), ilike(s.users.phone, q), ilike(s.students.studentCode, q)),
      ),
    )
    .orderBy(asc(s.users.name), asc(s.students.id))
    .limit(PICKER_SIZE + 1);
  return { rows: rows.slice(0, PICKER_SIZE), more: rows.length > PICKER_SIZE };
}

// True when this admin may act on the student named in a form. A missing or malformed id
// is left for the action's zod schema to report as a field error.
export async function canReachStudent(user: CurrentUser, value: FormDataEntryValue | null) {
  const id = uuid.safeParse(value);
  if (!id.success) return true;
  try {
    await assertStudentAccess(user, id.data);
    return true;
  } catch {
    return false;
  }
}

// Company notices still open to new interest: upcoming or live, and the last date not passed.
export function takesInterest(notice: { type: JobType; status: JobStage }) {
  return notice.type === "private" && (notice.status === "upcoming" || notice.status === "live");
}

// Which of these notices the student has said they want to apply for.
export async function interestedNoticeIds(studentId: string, noticeIds: string[]) {
  if (!noticeIds.length) return new Set<string>();
  const rows = await db
    .select({ id: s.jobApplications.noticeId })
    .from(s.jobApplications)
    .where(and(eq(s.jobApplications.studentId, studentId), inArray(s.jobApplications.noticeId, noticeIds)));
  return new Set(rows.map((r) => r.id));
}

// Students who want to apply for a notice, newest first. Pass a branch for branch admins.
export async function listInterestedStudents(noticeId: string, branchId?: string) {
  return db
    .select({
      studentId: s.students.id,
      name: s.users.name,
      phone: s.users.phone,
      email: s.users.email,
      studentCode: s.students.studentCode,
      college: s.students.college,
      resumeUrl: s.students.resumeUrl,
      createdAt: s.jobApplications.createdAt,
      batches: sql<string | null>`(
        select string_agg(b.name, ', ' order by b.name)
        from ${s.enrollments} e join ${s.batches} b on b.id = e.batch_id
        where e.student_id = ${s.students.id} and e.status in ('active', 'completed')
      )`,
    })
    .from(s.jobApplications)
    .innerJoin(s.students, eq(s.students.id, s.jobApplications.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(and(eq(s.jobApplications.noticeId, noticeId), branchId ? eq(s.students.branchId, branchId) : undefined))
    .orderBy(desc(s.jobApplications.createdAt));
}
