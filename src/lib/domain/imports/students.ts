import "server-only";
import { randomInt } from "node:crypto";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { branchScope } from "@/lib/access";
import type { CurrentUser } from "@/lib/auth";
import { nextStudentCode, type Tx } from "@/lib/domain/codes";
import { enrollWithPlan } from "@/lib/domain/enrollment";
import {
  addTable,
  cellDate,
  cellText,
  excelDataUri,
  ExcelError,
  newWorkbook,
  type ImportColumn,
  type SheetRow,
} from "@/lib/domain/excel";
import { formatDate, todayIST } from "@/lib/format";
import { hashPassword } from "@/lib/password";
import { errorState, linkParent, optionalPincode } from "@/lib/domain/student";
import { normalizePhone, optionalEmail, phoneSchema } from "@/lib/validation";
import type { Checked, ImportResult, NewLogin, RowNote } from "@/lib/domain/imports/types";

export const STUDENT_SHEET = "Students";

export const STUDENT_COLUMNS: ImportColumn[] = [
  { key: "studentCode", header: "Student ID", aliases: ["ID", "Student code"], help: "Your existing student ID. Leave blank to have a new one made.", example: "STU-2024-0012" },
  { key: "name", header: "Name", required: true, aliases: ["Student name", "Full name"], width: 26, help: "The student's full name.", example: "Riya Das" },
  { key: "phone", header: "Mobile", required: true, aliases: ["Phone", "Mobile number", "Mobile no", "Phone number"], help: "10-digit mobile number. It becomes the student's login. A number already in the app is skipped.", example: "9830012345" },
  { key: "email", header: "Email", width: 26, help: "Optional. Each email can be used by only one account.", example: "riya@example.com" },
  { key: "mode", header: "Class mode", aliases: ["Mode"], options: ["Offline", "Online"], help: "Offline or Online. Blank means Offline.", example: "Offline" },
  { key: "status", header: "Status", options: ["Active", "Completed", "Dropped"], help: "Active, Completed or Dropped. Blank means Active.", example: "Active" },
  { key: "branch", header: "Branch", listName: "Branch", help: "Pick from the list. Blank uses your first branch.", example: "Main Branch" },
  { key: "batch", header: "Batch", listName: "Batch", width: 26, help: "Optional. Pick an open batch from the list. The student is placed in it without adding any fees.", example: "FSWD Morning" },
  { key: "admissionDate", header: "Admission date", help: "DD-MM-YYYY. Blank means today.", example: "15-04-2024" },
  { key: "dateOfBirth", header: "Date of birth", aliases: ["DOB"], help: "DD-MM-YYYY.", example: "02-09-2005" },
  { key: "gender", header: "Gender", options: ["Male", "Female", "Other"], help: "Male, Female or Other.", example: "Female" },
  { key: "college", header: "College", width: 24, help: "College or school.", example: "City College" },
  { key: "qualification", header: "Qualification", help: "Highest qualification.", example: "B.Com" },
  { key: "address", header: "Address", width: 30, help: "Home address.", example: "12 Park Road" },
  { key: "city", header: "City", help: "City.", example: "Kolkata" },
  { key: "pincode", header: "PIN code", aliases: ["Pincode", "PIN"], help: "6-digit PIN code.", example: "700001" },
  { key: "parentName", header: "Parent name", width: 24, help: "Needed if a parent mobile is given.", example: "Suman Das" },
  { key: "parentRelation", header: "Parent relation", options: ["Father", "Mother", "Guardian", "Brother", "Sister"], help: "Blank means Guardian.", example: "Father" },
  { key: "parentPhone", header: "Parent mobile", aliases: ["Parent phone"], help: "10-digit mobile. A parent already saved with this number is reused and updated with these details, so siblings share one parent.", example: "9830098300" },
  { key: "parentEmail", header: "Parent email", width: 26, help: "Used for email reminders and alerts.", example: "suman@example.com" },
];

export const STUDENT_NOTES = [
  "Fill in the Students sheet, one student on each row. Do not change the headings.",
  "Each new student gets a temporary password, shown once after the import, and must choose their own at first login.",
];

const SHOWN = ["Student ID", "Name", "Mobile", "Branch", "Batch", "Admission date", "Parent"];

const blank = (v: unknown) => (v === "" ? undefined : v);
const lower = (fallback: string) => (v: unknown) => (typeof v === "string" && v ? v.toLowerCase() : fallback);
const text = (label: string) => z.preprocess(blank, z.string().max(500, `${label} is too long`).optional());
const dateFormat = (label: string) => `${label} must look like 15-04-2024`;

const rowSchema = z.object({
  studentCode: z.preprocess(
    blank,
    z.string().max(40, "Student ID is too long").regex(/^[\w./-]+( [\w./-]+)*$/, "Student ID can only use letters, numbers, spaces and . / - _").optional(),
  ),
  name: z.string().min(2, "Enter the student's name").max(100, "Name is too long"),
  phone: phoneSchema,
  email: optionalEmail,
  mode: z.preprocess(lower("offline"), z.enum(["offline", "online"], "Class mode must be Offline or Online")),
  status: z.preprocess(lower("active"), z.enum(["active", "completed", "dropped"], "Status must be Active, Completed or Dropped")),
  admissionDate: z.iso.date(dateFormat("Admission date")).optional(),
  dateOfBirth: z.iso.date(dateFormat("Date of birth")).optional(),
  gender: text("Gender"),
  college: text("College"),
  qualification: text("Qualification"),
  address: text("Address"),
  city: text("City"),
  pincode: optionalPincode,
  parentName: text("Parent name"),
  parentRelation: text("Parent relation"),
  parentPhone: z.preprocess(blank, phoneSchema.optional()),
  parentEmail: optionalEmail,
});

type StudentData = Omit<z.infer<typeof rowSchema>, "admissionDate"> & {
  admissionDate: string;
  branchId: string | null;
  batchId?: string;
};

function unique(values: string[]) {
  return [...new Set(values.filter(Boolean))];
}

// Everything already in the app that the rows are checked against.
async function loadContext(rows: SheetRow[]) {
  const column = (key: string) => rows.map((r) => cellText(r.cells[key]));
  const phones = unique(column("phone").map(normalizePhone));
  const emails = unique(column("email").map((e) => e.toLowerCase()));
  const codes = unique(column("studentCode"));

  const [takenPhones, takenEmails, takenCodes, branches, batches] = await Promise.all([
    db.select({ phone: s.users.phone }).from(s.users).where(inArray(s.users.phone, phones)),
    db.select({ email: sql<string>`lower(${s.users.email})` }).from(s.users).where(inArray(sql`lower(${s.users.email})`, emails)),
    db.select({ code: s.students.studentCode }).from(s.students).where(inArray(s.students.studentCode, codes)),
    db.select({ id: s.branches.id, name: s.branches.name, isActive: s.branches.isActive }).from(s.branches).orderBy(asc(s.branches.createdAt)),
    db
      .select({
        id: s.batches.id,
        name: s.batches.name,
        branchId: s.batches.branchId,
        capacity: s.batches.capacity,
        // Written as ${table}.id because Drizzle strips the table from a column in a select with no joins.
        taken: sql<number>`(select count(*)::int from ${s.enrollments} e where e.batch_id = ${s.batches}.id and e.status = 'active')`,
      })
      .from(s.batches)
      .where(eq(s.batches.isActive, true)),
  ]);

  return {
    takenPhones: new Set(takenPhones.map((r) => r.phone)),
    takenEmails: new Set(takenEmails.map((r) => r.email)),
    takenCodes: new Set(takenCodes.map((r) => r.code)),
    branches,
    batches,
  };
}

// Checks every row without saving anything. Mobile numbers already in use are skipped,
// not treated as errors, so a corrected file can be uploaded again safely.
export async function checkStudents(rows: SheetRow[], admin: CurrentUser): Promise<Checked<StudentData>> {
  const ctx = await loadContext(rows);
  const today = todayIST();
  const scope = branchScope(admin);
  if (admin.role === "branch_admin" && !admin.branchId) throw new ExcelError("Your account isn't linked to a branch.");

  const fallbackBranch = ctx.branches.find((b) => (scope ? b.id === scope : b.isActive)) ?? null;
  const seats = new Map(ctx.batches.map((b) => [b.id, b.taken]));
  const seenPhones = new Map<string, number>();
  const seenEmails = new Map<string, number>();
  const seenCodes = new Map<string, number>();

  const result: Checked<StudentData> = { columns: SHOWN, valid: [], skipped: [], errors: [] };

  for (const { row, cells } of rows) {
    const value = (key: string) => cellText(cells[key]);
    const who = value("name") || value("phone") || "No name";
    const fail = (messages: string[]) => result.errors.push({ row, who, note: messages.join(" ") });
    const skip = (note: string) => result.skipped.push({ row, who, note });

    const parsed = rowSchema.safeParse({
      ...Object.fromEntries(STUDENT_COLUMNS.map((c) => [c.key, value(c.key)])),
      admissionDate: cellDate(cells.admissionDate),
      dateOfBirth: cellDate(cells.dateOfBirth),
    });

    // Duplicates are looked at first: a row that would be skipped needs no fixing.
    const phone = normalizePhone(value("phone"));
    const firstSeen = seenPhones.get(phone);
    if (firstSeen) {
      skip(`Same mobile number as row ${firstSeen}.`);
      continue;
    }
    if (ctx.takenPhones.has(phone)) {
      skip("This mobile number is already registered.");
      continue;
    }
    if (phone) seenPhones.set(phone, row);

    const problems = parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
    const d = parsed.data;

    if (d?.admissionDate && d.admissionDate > today) problems.push("Admission date can't be in the future.");
    if (d?.dateOfBirth && d.dateOfBirth > today) problems.push("Date of birth can't be in the future.");
    if (d?.parentName && !d.parentPhone) problems.push("Add the parent's mobile number.");
    if (d?.parentPhone && !d.parentName) problems.push("Add the parent's name.");

    const email = value("email").toLowerCase();
    if (email) {
      if (ctx.takenEmails.has(email)) problems.push("This email is already used by another account.");
      else if (seenEmails.has(email)) problems.push(`Same email as row ${seenEmails.get(email)}.`);
      else seenEmails.set(email, row);
    }

    const code = value("studentCode");
    if (code) {
      if (ctx.takenCodes.has(code)) problems.push("This student ID is already in use.");
      else if (seenCodes.has(code)) problems.push(`Same student ID as row ${seenCodes.get(code)}.`);
      else seenCodes.set(code, row);
      // New IDs carry on from the highest number, which needs these to end in four digits.
      if (/^STU-\d{4}-/.test(code) && !/^STU-\d{4}-\d{4}$/.test(code)) {
        problems.push("A student ID starting STU-2026- must end in four digits, such as STU-2026-0012.");
      }
    }

    const branchName = value("branch");
    const namedBranch = branchName ? ctx.branches.find((b) => b.name.toLowerCase() === branchName.toLowerCase()) : null;
    const branch = branchName ? namedBranch : fallbackBranch;
    if (branchName && (!namedBranch || (scope && namedBranch.id !== scope))) {
      problems.push(scope ? "This branch isn't yours." : `There is no branch called ${branchName}.`);
    }

    const batchName = value("batch");
    let batchId: string | undefined;
    if (batchName) {
      const matches = ctx.batches.filter(
        (b) => b.name.toLowerCase() === batchName.toLowerCase() && (!b.branchId || b.branchId === branch?.id),
      );
      const batch = matches[0];
      if (!batch) problems.push(`There is no open batch called ${batchName} in this branch.`);
      else if (matches.length > 1) problems.push(`More than one batch is called ${batchName}. Rename one, or leave Batch blank and enroll this student afterwards.`);
      else if (d && d.status !== "active") problems.push("Leave Batch blank for a completed or dropped student.");
      else if (batch.capacity !== null && (seats.get(batch.id) ?? 0) >= batch.capacity) problems.push(`${batch.name} has no seats left.`);
      else batchId = batch.id;
    }

    if (!d || problems.length) {
      fail(problems);
      continue;
    }

    if (batchId) seats.set(batchId, (seats.get(batchId) ?? 0) + 1);
    const admissionDate = d.admissionDate ?? today;
    result.valid.push({
      row,
      who,
      data: { ...d, admissionDate, branchId: branch?.id ?? null, batchId },
      cells: [
        d.studentCode ?? "New ID",
        d.name,
        d.phone,
        branch?.name ?? "—",
        batchName || "—",
        formatDate(admissionDate),
        d.parentName ? `${d.parentName} (${d.parentPhone})` : "—",
      ],
    });
  }
  return result;
}

// Leaves out letters and numbers that are easy to mix up when read aloud or typed.
const PASSWORD_LETTERS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function temporaryPassword() {
  return Array.from({ length: 10 }, () => PASSWORD_LETTERS[randomInt(PASSWORD_LETTERS.length)]).join("");
}

async function saveStudent(tx: Tx, d: StudentData, passwordHash: string, branchId: string | undefined) {
  const [user] = await tx
    .insert(s.users)
    .values({
      name: d.name,
      phone: d.phone,
      email: d.email ?? null,
      passwordHash,
      role: "student",
      branchId: d.branchId,
      // This password was generated, so the student picks their own at first login.
      mustChangePassword: true,
    })
    .returning({ id: s.users.id });

  const studentCode = d.studentCode ?? (await nextStudentCode(tx));
  const [student] = await tx
    .insert(s.students)
    .values({
      userId: user.id,
      studentCode,
      branchId: d.branchId,
      mode: d.mode,
      status: d.status,
      // These are existing students, so they skip the sign-up steps.
      onboardingStep: "done",
      admissionDate: d.admissionDate,
      dateOfBirth: d.dateOfBirth,
      gender: d.gender,
      college: d.college,
      qualification: d.qualification,
      address: d.address,
      city: d.city,
      pincode: d.pincode,
    })
    .returning({ id: s.students.id });

  if (d.parentName && d.parentPhone) {
    await linkParent(tx, {
      studentId: student.id,
      name: d.parentName,
      phone: d.parentPhone,
      email: d.parentEmail,
      relation: d.parentRelation ?? "Guardian",
      branchId,
    });
  }
  if (d.batchId) await enrollWithPlan(tx, { studentId: student.id, batchId: d.batchId, startDate: d.admissionDate });
  return studentCode;
}

async function loginsFile(logins: NewLogin[]) {
  const workbook = newWorkbook();
  addTable(
    workbook,
    "New logins",
    [
      { header: "Student ID", width: 20 },
      { header: "Name", width: 28 },
      { header: "Mobile (login)", width: 18 },
      { header: "Temporary password", width: 22 },
    ],
    logins.map((l) => [l.studentCode, l.name, l.phone, l.password]),
  );
  return excelDataUri(workbook);
}

// Saves each valid row on its own, so one bad row can't undo the others. The rows are
// checked again here, because anything can have changed since the preview.
export async function saveStudents(rows: SheetRow[], admin: CurrentUser): Promise<ImportResult> {
  const check = await checkStudents(rows, admin);
  const errors: RowNote[] = [...check.errors];
  const logins: NewLogin[] = [];

  // Hashing is slow on purpose, so a few run side by side to keep big files moving.
  const HASH_GROUP = 4;
  for (let i = 0; i < check.valid.length; i += HASH_GROUP) {
    const group = await Promise.all(
      check.valid.slice(i, i + HASH_GROUP).map(async (item) => {
        const password = temporaryPassword();
        return { item, password, passwordHash: await hashPassword(password) };
      }),
    );
    for (const { item, password, passwordHash } of group) {
      try {
        const studentCode = await db.transaction((tx) => saveStudent(tx, item.data, passwordHash, branchScope(admin)));
        logins.push({ studentCode, name: item.data.name, phone: item.data.phone, password });
      } catch (err) {
        errors.push({ row: item.row, who: item.who, note: errorState(err, "This row could not be saved.").message ?? "This row could not be saved." });
      }
    }
  }

  return {
    imported: logins.length,
    skipped: check.skipped,
    errors: errors.sort((a, b) => a.row - b.row),
    logins,
    loginsFile: logins.length ? await loginsFile(logins) : null,
  };
}
