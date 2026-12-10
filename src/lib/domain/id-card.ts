import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, or, type SQL } from "drizzle-orm";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { canAccessBranch } from "@/lib/access";
import { ADMIN_ROLES, type CurrentUser } from "@/lib/auth";
import { appUrl } from "@/lib/env";
import { todayIST } from "@/lib/format";
import { PAGE_SIZE, pageOffset } from "@/lib/pagination";
import { getCentre, getCurrentSession } from "@/lib/queries";
import { signToken, verifyToken } from "@/lib/signing";

// Callers must check the user's role with requireUser() before calling these.
// checkCard is the exception: it backs the public verify page and returns only what that page shows.

export type DocumentCentre = {
  name: string;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  altPhone: string | null;
  email: string | null;
  website: string | null;
  refundPolicy: string | null;
};

// Everything the card layout prints, so the layout stays a plain component.
export type IdCardData = {
  studentId: string;
  name: string;
  studentCode: string;
  photoUrl: string | null;
  courses: string;
  batches: string;
  sessionName: string;
  validUntil: string;
  qrSvg: string;
  centre: DocumentCentre;
};

export type CardCheck =
  | { state: "invalid" }
  | {
      state: "valid" | "expired";
      name: string;
      studentCode: string;
      centreName: string;
      sessionName: string;
      validUntil: string;
    };

// Older records can hold any text as a logo link, which would print as a broken image.
export function imageSrc(url: string | null | undefined) {
  return url && /^(\/files\/|https?:\/\/)/.test(url) ? url : null;
}

export async function getDocumentCentre(): Promise<DocumentCentre | null> {
  const centre = await getCentre();
  if (!centre) return null;
  return {
    name: centre.name,
    logoUrl: imageSrc(centre.logoUrl),
    address: centre.address,
    phone: centre.phone,
    altPhone: centre.altPhone,
    email: centre.email,
    website: centre.website,
    refundPolicy: centre.refundPolicy,
  };
}

export function isLocalOrigin(origin: string) {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(origin);
}

// The address printed into QR codes. A local APP_URL is skipped because a phone can't open it,
// and the address this page was opened on is at least as good.
export async function appOrigin() {
  const configured = appUrl();
  if (/^https?:\/\//.test(configured) && URL.canParse(configured) && !isLocalOrigin(configured)) {
    return new URL(configured).origin;
  }
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000").split(",")[0].trim();
  const proto = (h.get("x-forwarded-proto") ?? "https").split(",")[0].trim();
  return `${proto}://${host}`;
}

// Admins in their branch, the student, or a parent whose link to the student is confirmed.
export async function canViewCard(user: CurrentUser, studentId: string) {
  const [student] = await db
    .select({ userId: s.students.userId, branchId: s.students.branchId })
    .from(s.students)
    .where(eq(s.students.id, studentId))
    .limit(1);
  if (!student) return false;
  if (ADMIN_ROLES.includes(user.role)) return canAccessBranch(user, student.branchId);
  if (user.role === "student") return student.userId === user.id;
  if (user.role !== "parent") return false;

  const [link] = await db
    .select({ id: s.parents.id })
    .from(s.parents)
    .innerJoin(s.studentParents, eq(s.studentParents.parentId, s.parents.id))
    .where(
      and(
        eq(s.parents.userId, user.id),
        eq(s.studentParents.studentId, studentId),
        eq(s.studentParents.verified, true),
      ),
    )
    .limit(1);
  return Boolean(link);
}

const cardColumns = {
  id: s.students.id,
  name: s.users.name,
  phone: s.users.phone,
  studentCode: s.students.studentCode,
  photoUrl: s.students.photoUrl,
};

type CardFilters = { q?: string; batchId?: string; branchId?: string };

// Cards go to students with an active admission and a working account.
function cardFilter(filters: CardFilters) {
  const conditions: Array<SQL | undefined> = [
    eq(s.students.status, "active"),
    isNotNull(s.students.studentCode),
    eq(s.users.isActive, true),
  ];
  if (filters.branchId) conditions.push(eq(s.students.branchId, filters.branchId));
  if (filters.batchId) {
    conditions.push(
      inArray(
        s.students.id,
        db
          .select({ id: s.enrollments.studentId })
          .from(s.enrollments)
          .where(and(eq(s.enrollments.batchId, filters.batchId), eq(s.enrollments.status, "active"))),
      ),
    );
  }
  if (filters.q) {
    const q = `%${filters.q}%`;
    conditions.push(or(ilike(s.users.name, q), ilike(s.users.phone, q), ilike(s.students.studentCode, q)));
  }
  return and(...conditions);
}

function selectCardStudents(where: SQL | undefined) {
  return db
    .select(cardColumns)
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(where)
    .orderBy(asc(s.users.name));
}

type CardRow = Awaited<ReturnType<typeof selectCardStudents>>[number];

// Adds each student's courses, batches and card session.
async function withCourses(rows: CardRow[]) {
  if (!rows.length) return [];
  const [lines, current] = await Promise.all([
    db
      .select({
        studentId: s.enrollments.studentId,
        courseName: s.courses.name,
        batchName: s.batches.name,
        session: { id: s.academicSessions.id, name: s.academicSessions.name, endDate: s.academicSessions.endDate },
      })
      .from(s.enrollments)
      .innerJoin(s.batches, eq(s.batches.id, s.enrollments.batchId))
      .innerJoin(s.courses, eq(s.courses.id, s.batches.courseId))
      .leftJoin(s.academicSessions, eq(s.academicSessions.id, s.batches.sessionId))
      .where(and(inArray(s.enrollments.studentId, rows.map((r) => r.id)), eq(s.enrollments.status, "active")))
      .orderBy(desc(s.enrollments.enrolledOn)),
    getCurrentSession(),
  ]);

  return rows.map((row) => {
    const own = lines.filter((l) => l.studentId === row.id);
    // An active student's card runs to the end of the latest session they belong to: their
    // batch's session, or the current one once that has passed.
    const sessions = [...own.map((l) => l.session), current].flatMap((x) => (x ? [x] : []));
    return {
      ...row,
      courses: [...new Set(own.map((l) => l.courseName))].join(", "),
      batches: [...new Set(own.map((l) => l.batchName))].join(", "),
      session: sessions.sort((a, b) => b.endDate.localeCompare(a.endDate))[0] ?? null,
    };
  });
}

async function toCards(rows: CardRow[]): Promise<IdCardData[]> {
  const [students, centre, origin] = await Promise.all([withCourses(rows), getDocumentCentre(), appOrigin()]);
  if (!centre) return [];

  const cards = students.map(async (st) => {
    if (!st.session) return [];
    const url = `${origin}/verify/${signToken(`${st.id}|${st.session.id}`)}`;
    const card: IdCardData = {
      studentId: st.id,
      name: st.name,
      studentCode: st.studentCode ?? "",
      photoUrl: imageSrc(st.photoUrl),
      courses: st.courses,
      batches: st.batches,
      sessionName: st.session.name,
      validUntil: st.session.endDate,
      qrSvg: await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 1 }),
      centre,
    };
    return [card];
  });
  return (await Promise.all(cards)).flat();
}

// One page of card holders, with the total counted in SQL.
export async function listCardStudents(filters: CardFilters, page: number) {
  const where = cardFilter(filters);
  const [[{ total }], rows] = await Promise.all([
    db
      .select({ total: count() })
      .from(s.students)
      .innerJoin(s.users, eq(s.users.id, s.students.userId))
      .where(where),
    selectCardStudents(where).limit(PAGE_SIZE).offset(pageOffset(page)),
  ]);
  return { rows: await withCourses(rows), total };
}

export async function listCardBatches(branchId?: string) {
  return db
    .select({ id: s.batches.id, name: s.batches.name, courseName: s.courses.name })
    .from(s.batches)
    .innerJoin(s.courses, eq(s.courses.id, s.batches.courseId))
    .where(branchId ? eq(s.batches.branchId, branchId) : undefined)
    .orderBy(asc(s.courses.name), asc(s.batches.name));
}

export async function getCardBatch(batchId: string) {
  const [row] = await db
    .select({ id: s.batches.id, name: s.batches.name, branchId: s.batches.branchId })
    .from(s.batches)
    .where(eq(s.batches.id, batchId))
    .limit(1);
  return row ?? null;
}

export async function getIdCard(studentId: string) {
  const [card] = await toCards(await selectCardStudents(and(eq(s.students.id, studentId), cardFilter({}))));
  return card ?? null;
}

export async function listBatchCards(batchId: string, branchId?: string) {
  return toCards(await selectCardStudents(cardFilter({ batchId, branchId })));
}

const cardToken = z.tuple([z.uuid(), z.uuid()]);

// Accepts only the exact token this app issues. Base64 has spare bits, so a changed last
// character can decode to the same bytes and would otherwise still pass the signature check.
function readCardToken(token: string) {
  const payload = verifyToken(token);
  if (!payload || signToken(payload) !== token) return null;
  const parsed = cardToken.safeParse(payload.split("|"));
  return parsed.success ? { studentId: parsed.data[0], sessionId: parsed.data[1] } : null;
}

// A card printed for a student stays genuine after the course is completed, until its session
// ends. Dropped students and switched-off accounts fail straight away.
export async function checkCard(token: string): Promise<CardCheck> {
  const ids = readCardToken(token);
  if (!ids) return { state: "invalid" };

  const [row] = await db
    .select({
      name: s.users.name,
      isActive: s.users.isActive,
      status: s.students.status,
      studentCode: s.students.studentCode,
      centreName: s.centres.name,
      sessionName: s.academicSessions.name,
      validUntil: s.academicSessions.endDate,
    })
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .innerJoin(s.academicSessions, eq(s.academicSessions.id, ids.sessionId))
    .innerJoin(s.centres, eq(s.centres.id, s.academicSessions.centreId))
    .where(eq(s.students.id, ids.studentId))
    .limit(1);

  if (!row?.studentCode || !row.isActive) return { state: "invalid" };
  if (row.status !== "active" && row.status !== "completed") return { state: "invalid" };

  return {
    state: todayIST() > row.validUntil ? "expired" : "valid",
    name: row.name,
    studentCode: row.studentCode,
    centreName: row.centreName,
    sessionName: row.sessionName,
    validUntil: row.validUntil,
  };
}
