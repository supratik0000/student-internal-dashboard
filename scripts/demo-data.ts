// Adds 10 made-up students, with their batches, fees, attendance, marks, parents and more,
// so every screen has something to show. Run after npm run db:centre.
//   npm run db:demo              add the demo students
//   npm run db:demo -- --remove  remove everything this script added
//
// Their mobiles are DEMO_PHONE_PREFIX from .env plus 101 to 110, and 201 to 209 for parents.
// Their password is SEED_DEFAULT_PASSWORD from .env, like the sample accounts.
import { copyFile, mkdir, stat, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { and, eq, inArray, like, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { hashPassword } from "@/lib/password";
import { samplePhones } from "./sample-phones";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const demoPhone = samplePhones("DEMO_PHONE_PREFIX");
const STUDENT_PHONES = `${demoPhone(100).slice(0, -2)}%`;
const PARENT_PHONES = `${demoPhone(200).slice(0, -2)}%`;
const ASSETS = path.join(process.cwd(), "scripts", "assets");
const UPLOADS = process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads");

// ---------------------------------------------------------------- dates (India time)
const today = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function addMonths(iso: string, months: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last));
  return t.toISOString().slice(0, 10);
}
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// Class dates from `from` up to and including `to`.
function classDates(days: string[], from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (days.includes(WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()])) out.push(d);
  return out;
}
// A time on a date in India, as a timestamp.
const istTime = (iso: string, hhmm: string) => new Date(`${iso}T${hhmm}:00+05:30`);

// ---------------------------------------------------------------- the demo itself
const BATCHES = {
  java: { code: "JAVA", name: "Java Full Stack – Weekend", mode: "offline", branch: "Baguiati", days: ["Sat", "Sun"], start: "10:00", end: "13:00", startDate: addDays(today, -63), endDate: null, teacher: 0, active: true },
  ai: { code: "AI", name: "AI & GenAI – Evening Online", mode: "online", branch: "Baguiati", days: ["Mon", "Wed", "Fri"], start: "19:00", end: "21:00", startDate: addDays(today, -49), endDate: null, teacher: 1, active: true },
  tuition: { code: "CST", name: "Class 12 Computer Science", mode: "offline", branch: "Salt Lake (near IEM)", days: ["Tue", "Thu", "Sat"], start: "16:00", end: "17:30", startDate: addDays(today, -84), endDate: null, teacher: 0, active: true },
  placement: { code: "PLACE", name: "Placement Preparation – Batch 1", mode: "offline", branch: "Baguiati", days: ["Mon", "Tue", "Wed", "Thu", "Fri"], start: "18:00", end: "19:30", startDate: addDays(today, -130), endDate: addDays(today, -15), teacher: 1, active: false },
} as const;
type BatchKey = keyof typeof BATCHES;

type Fee = { title: string; amount: number; dueDate: string; discount?: number; paidOn?: string; lateFee?: number; waived?: boolean };
type Demo = {
  name: string;
  gender: "Male" | "Female";
  college: string;
  qualification: string;
  mode: "offline" | "online";
  status: "lead" | "demo_booked" | "demo_attended" | "admission_pending" | "active" | "completed" | "dropped";
  branch: string;
  batch?: BatchKey;
  enrolledDaysAgo?: number;
  absentEvery?: number;
  photo?: number;
  resume?: boolean;
  fees?: (start: string, lateFee: number) => Fee[];
  wanted?: string;
  notes?: string;
};

const STUDENTS: Demo[] = [
  {
    name: "Ananya Chatterjee", gender: "Female", college: "Institute of Engineering & Management", qualification: "B.Tech CSE (3rd year)",
    mode: "offline", status: "active", branch: "Baguiati", batch: "java", enrolledDaysAgo: 63, absentEvery: 9, photo: 1, resume: true,
    fees: (start) => [{ title: "JAVA – One-time", amount: 33300, dueDate: start, paidOn: start }],
  },
  {
    name: "Rohit Banerjee", gender: "Male", college: "Techno India University", qualification: "B.Tech IT (2nd year)",
    mode: "offline", status: "active", branch: "Baguiati", batch: "java", enrolledDaysAgo: 56, absentEvery: 2, photo: 2,
    notes: "Missed several weekend classes. Call the parent.",
    fees: (start, late) => [
      { title: "JAVA – Instalment 1 of 3", amount: 11667, discount: 500, dueDate: start, paidOn: addDays(start, 1) },
      { title: "JAVA – Instalment 2 of 3", amount: 11667, discount: 500, dueDate: addDays(today, -20), lateFee: late },
      { title: "JAVA – Instalment 3 of 3", amount: 11666, discount: 500, dueDate: addDays(today, 10) },
    ],
  },
  {
    name: "Sneha Ghosh", gender: "Female", college: "Heritage Institute of Technology", qualification: "B.Tech ECE (4th year)",
    mode: "online", status: "active", branch: "Baguiati", batch: "ai", enrolledDaysAgo: 49, absentEvery: 12, photo: 3,
    fees: (start) => [
      { title: "AI – Advance", amount: 15000, dueDate: start, paidOn: start },
      { title: "AI – Balance 1 of 2", amount: 15000, dueDate: addDays(today, 2) },
      { title: "AI – Balance 2 of 2", amount: 15000, dueDate: addDays(today, 32) },
    ],
  },
  {
    name: "Arnab Ghosh", gender: "Male", college: "St. Xavier's College", qualification: "B.Sc Computer Science (3rd year)",
    mode: "online", status: "active", branch: "Baguiati", batch: "ai", enrolledDaysAgo: 49, absentEvery: 5, photo: 4,
    fees: (start) => [
      { title: "AI – Instalment 1 of 3", amount: 15000, dueDate: start, paidOn: start },
      // Paid a few days late, so the dashboard shows money collected this month.
      { title: "AI – Instalment 2 of 3", amount: 15000, dueDate: addMonths(start, 1), paidOn: addDays(today, -3) },
      { title: "AI – Instalment 3 of 3", amount: 15000, dueDate: addMonths(start, 2) },
    ],
  },
  {
    name: "Priyanka Saha", gender: "Female", college: "Salt Lake School", qualification: "Class 12 (CBSE)",
    mode: "offline", status: "active", branch: "Salt Lake (near IEM)", batch: "tuition", enrolledDaysAgo: 84, absentEvery: 7, photo: 5,
    fees: (start) =>
      Array.from({ length: 12 }, (_, i) => {
        const dueDate = addMonths(start, i);
        if (i < 2) return { title: `CST – Month ${i + 1} of 12`, amount: 2000, dueDate, paidOn: addDays(dueDate, 3) };
        // Month 3 was late, and the late fee was waived.
        if (i === 2) return { title: `CST – Month ${i + 1} of 12`, amount: 2000, dueDate, waived: true };
        return { title: `CST – Month ${i + 1} of 12`, amount: 2000, dueDate };
      }),
  },
  {
    name: "Sayan Mukherjee", gender: "Male", college: "Jadavpur University", qualification: "B.Tech Mechanical (2025)",
    mode: "offline", status: "completed", branch: "Baguiati", batch: "placement", enrolledDaysAgo: 130, absentEvery: 10, photo: 6, resume: true,
    fees: (start) => [{ title: "PLACE – One-time", amount: 11400, dueDate: start, paidOn: start }],
  },
  {
    name: "Riya Das", gender: "Female", college: "JIS College of Engineering", qualification: "B.Tech CSE (2nd year)",
    mode: "offline", status: "dropped", branch: "Baguiati", batch: "java", enrolledDaysAgo: 56, absentEvery: 3, photo: 7,
    notes: "Left after the first month for personal reasons.",
    fees: (start) => [
      { title: "JAVA – Instalment 1 of 3", amount: 11667, dueDate: start, paidOn: start },
      { title: "JAVA – Instalment 2 of 3", amount: 11667, dueDate: addDays(today, -20) },
      { title: "JAVA – Instalment 3 of 3", amount: 11666, dueDate: addDays(today, 10) },
    ],
  },
  {
    name: "Kunal Roy", gender: "Male", college: "Netaji Subhash Engineering College", qualification: "B.Tech CSE (4th year)",
    mode: "online", status: "admission_pending", branch: "Baguiati", wanted: "AI",
  },
  {
    name: "Moumita Paul", gender: "Female", college: "Bethune College", qualification: "B.Sc Mathematics (3rd year)",
    mode: "online", status: "demo_booked", branch: "Baguiati",
  },
  {
    name: "Aditya Sen", gender: "Male", college: "Asutosh College", qualification: "BCA (1st year)",
    mode: "offline", status: "lead", branch: "Salt Lake (near IEM)",
  },
];

// ---------------------------------------------------------------- numbering, as the app does it
function branchPrefix(name: string) {
  return (name.split(/\s+/)[0].replace(/[^a-z0-9]/gi, "") || "CTR").slice(0, 4).toUpperCase();
}
async function highest(tx: Tx, column: "receipt" | "code", prefix: string) {
  const col = column === "receipt" ? sql`receipt_no` : sql`student_code`;
  const table = column === "receipt" ? sql`fee_dues` : sql`students`;
  const suffix = sql`substr(${col}, ${prefix.length + 1})`;
  const { rows } = await tx.execute<{ n: string | null }>(
    sql`select max(${suffix}::bigint)::text as n from ${table} where ${col} like ${`${prefix}%`} and ${suffix} ~ '^[0-9]{1,15}$'`,
  );
  return Number(rows[0]?.n ?? 0);
}
async function nextReceipt(tx: Tx, branch: string, session: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('receipt_no'))`);
  const prefix = `${branchPrefix(branch)}/${session}/`;
  return `${prefix}${String((await highest(tx, "receipt", prefix)) + 1).padStart(5, "0")}`;
}
async function nextCode(tx: Tx, session: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('student_code'))`);
  const prefix = `STU-${session.slice(0, 4)}-`;
  return `${prefix}${String((await highest(tx, "code", prefix)) + 1).padStart(4, "0")}`;
}

async function storeFile(tx: Tx, file: string, kind: "photo" | "resume" | "study_material", mimeType: string, ownerUserId: string | null, uploadedBy: string | null) {
  const id = randomUUID();
  const ext = path.extname(file);
  await mkdir(UPLOADS, { recursive: true });
  await copyFile(path.join(ASSETS, file), path.join(UPLOADS, `${id}${ext}`));
  await tx.insert(s.uploadedFiles).values({
    id, kind, originalName: file, mimeType, sizeBytes: (await stat(path.join(ASSETS, file))).size, storageKey: `${id}${ext}`, ownerUserId, uploadedBy,
  });
  return `/files/${id}`;
}

// ---------------------------------------------------------------- remove
const NOTICE_TITLES = ["Analyst – 2026 Batch", "GenC Hiring Drive 2026", "WBPSC Clerkship Exam 2026"];
const BOOK_TITLES = ["Head First Java", "Cracking the Coding Interview"];
const ANNOUNCEMENT_TITLES = ["Salt Lake branch is now open", "Parent-teacher meeting on Sunday"];
const MATERIAL_TITLES = ["Prompt engineering guide"];

// Mock tests: [question, choices, right choice, explanation]
type Q = [string, string[], number, string];
const APTITUDE: Q[] = [
  ["What is 15% of 240?", ["24", "36", "30", "40"], 1, "15% of 240 = 0.15 × 240 = 36."],
  ["A train 120 m long passes a pole in 6 seconds. What is its speed?", ["20 m/s", "18 m/s", "24 m/s", "12 m/s"], 0, "Speed = distance ÷ time = 120 ÷ 6 = 20 m/s."],
  ["If 5 pens cost ₹60, how much do 8 pens cost?", ["₹84", "₹96", "₹90", "₹100"], 1, "One pen costs ₹12, so 8 pens cost ₹96."],
  ["Find the odd one out: 3, 5, 7, 9, 11", ["3", "5", "9", "11"], 2, "All except 9 are prime numbers."],
  ["What comes next: 2, 6, 12, 20, 30, ?", ["40", "42", "44", "36"], 1, "The gaps grow by 2: 4, 6, 8, 10, so the next gap is 12."],
  ["Simple interest on ₹5,000 at 8% a year for 3 years is:", ["₹1,200", "₹1,000", "₹1,500", "₹800"], 0, "SI = 5000 × 8 × 3 ÷ 100 = ₹1,200."],
  ["If CAT is written as DBU, how is DOG written?", ["EPH", "EPI", "FPH", "DPH"], 0, "Each letter moves one place forward: D→E, O→P, G→H."],
  ["The average of 10, 20, 30, 40 and 50 is:", ["25", "30", "35", "40"], 1, "150 ÷ 5 = 30."],
  ["A can finish a job in 10 days and B in 15 days. Working together they take:", ["5 days", "6 days", "8 days", "12.5 days"], 1, "1/10 + 1/15 = 1/6 of the job a day, so 6 days."],
  ["Choose the word closest in meaning to RAPID:", ["Slow", "Quick", "Late", "Calm"], 1, "Rapid means quick."],
];
const JAVA_QUIZ: Q[] = [
  ["Which keyword is used to inherit a class in Java?", ["implements", "extends", "inherits", "super"], 1, "A class extends another class; it implements an interface."],
  ["How big is an int in Java?", ["16 bits", "32 bits", "64 bits", "It depends on the computer"], 1, "Java fixes int at 32 bits on every platform."],
  ["Which of these is not a Java access modifier?", ["public", "private", "protected", "friend"], 3, "friend is a C++ idea; Java has no such keyword."],
  ["What does JVM stand for?", ["Java Virtual Machine", "Java Variable Method", "Joint Virtual Memory", "Java Visual Model"], 0, "The JVM runs compiled Java bytecode."],
  ["Which collection does not allow duplicate elements?", ["ArrayList", "LinkedList", "HashSet", "Vector"], 2, "A Set keeps each element once."],
  ["Which method is where a Java program starts?", ["start()", "main()", "run()", "init()"], 1, "public static void main(String[] args) is the entry point."],
];
const WRITTEN_TITLE = "Programming Theory – Written Test";
const MOCK_TITLES = ["Aptitude Practice Test 1", "Java Basics Quiz", "Placement Mock Test 1", WRITTEN_TITLE];
// Written questions: text, marks, and the model answer the checker sees.
const WRITTEN: Array<[string, number, string]> = [
  ["What is the difference between a class and an object? Give one example.", 4, "A class is a blueprint that describes fields and methods; an object is one instance made from it. Example: class Car { ... } and Car myCar = new Car();"],
  ["Explain method overloading and method overriding, with a short example of each.", 6, "Overloading: same method name, different parameters, in one class (add(int, int) and add(double, double)). Overriding: a subclass gives its own version of a parent method with the same signature (Dog.speak() overrides Animal.speak())."],
  ["Write a program that prints the even numbers from 1 to 20.", 5, "for (int i = 2; i <= 20; i += 2) { System.out.println(i); } Any correct loop earns full marks; give part marks for the right idea with small mistakes."],
  ["Name the four pillars of object-oriented programming and explain any two.", 5, "Encapsulation, inheritance, polymorphism and abstraction. 1 mark for naming all four, 2 marks for each explanation."],
];

async function remove() {
  const users = await db.select({ id: s.users.id }).from(s.users).where(or(like(s.users.phone, STUDENT_PHONES), like(s.users.phone, PARENT_PHONES)));
  const userIds = users.map((u) => u.id);
  const files = userIds.length
    ? await db.select({ id: s.uploadedFiles.id, key: s.uploadedFiles.storageKey }).from(s.uploadedFiles).where(inArray(s.uploadedFiles.ownerUserId, userIds))
    : [];
  const batchNames = Object.values(BATCHES).map((b) => b.name);
  const materialFiles = await db
    .select({ url: s.studyMaterials.fileUrl })
    .from(s.studyMaterials)
    .innerJoin(s.batches, eq(s.batches.id, s.studyMaterials.batchId))
    .where(inArray(s.batches.name, batchNames));

  await db.transaction(async (tx) => {
    if (userIds.length) await tx.delete(s.users).where(inArray(s.users.id, userIds));
    await tx.delete(s.parents).where(like(s.parents.phone, PARENT_PHONES));
    // Deleting a batch also deletes its enrollments, attendance, tests, material and notices.
    await tx.delete(s.batches).where(inArray(s.batches.name, batchNames));
    await tx.delete(s.jobNotices).where(inArray(s.jobNotices.title, NOTICE_TITLES));
    await tx.delete(s.libraryBooks).where(inArray(s.libraryBooks.title, BOOK_TITLES));
    await tx.delete(s.announcements).where(inArray(s.announcements.title, ANNOUNCEMENT_TITLES));
    await tx.delete(s.studyMaterials).where(inArray(s.studyMaterials.title, MATERIAL_TITLES));
    // Deleting a mock test also deletes its questions and everyone's results.
    await tx.delete(s.mockTests).where(inArray(s.mockTests.title, MOCK_TITLES));
    const materialIds = materialFiles.map((m) => m.url?.replace("/files/", "")).filter((x): x is string => Boolean(x));
    const allFiles = [...files.map((f) => f.id), ...materialIds];
    if (allFiles.length) await tx.delete(s.uploadedFiles).where(inArray(s.uploadedFiles.id, allFiles));
  });
  for (const f of files) await unlink(path.join(UPLOADS, f.key)).catch(() => {});
  for (const m of materialFiles) if (m.url) await unlink(path.join(UPLOADS, `${m.url.replace("/files/", "")}.pdf`)).catch(() => {});
  console.log(`Removed ${users.length} demo accounts and their records.`);
}

// Mock tests: one open to everyone, one for the Java batch, and one opening later, with
// finished sittings for two students.
async function addMockTests(tx: Tx, adminId: string | null, javaBatchId: string, ids: Record<string, { studentId: string }>) {
  const hours = (h: number) => new Date(Date.now() + h * 60 * 60 * 1000);
  const mock = async (title: string, values: Partial<typeof s.mockTests.$inferInsert>, questions: Q[]) => {
    const [test] = await tx
      .insert(s.mockTests)
      .values({ title, durationMinutes: 15, isPublished: true, createdBy: adminId, ...values })
      .returning({ id: s.mockTests.id, negativeMarks: s.mockTests.negativeMarks });
    const rows = await tx
      .insert(s.mockQuestions)
      .values(questions.map(([text, options, correctIndex, explanation], i) => ({ testId: test.id, position: i + 1, text, options, correctIndex, explanation })))
      .returning({ id: s.mockQuestions.id, correctIndex: s.mockQuestions.correctIndex });
    return { id: test.id, penalty: Number(test.negativeMarks), rows };
  };
  // A finished sitting, marked the way the app marks it. `picks` holds a choice per question, or null to skip.
  const sat = async (test: Awaited<ReturnType<typeof mock>>, student: string, picks: Array<number | null>, minutes: number) => {
    const answers: Record<string, number> = {};
    let correct = 0;
    let wrong = 0;
    test.rows.forEach((q, i) => {
      const pick = picks[i];
      if (pick === null || pick === undefined) return;
      answers[q.id] = pick;
      if (pick === q.correctIndex) correct++;
      else wrong++;
    });
    const startedAt = hours(-30);
    await tx.insert(s.mockAttempts).values({
      testId: test.id,
      studentId: ids[student].studentId,
      questionOrder: test.rows.map((q) => q.id),
      answers,
      startedAt,
      deadlineAt: new Date(startedAt.getTime() + 15 * 60 * 1000),
      submittedAt: new Date(startedAt.getTime() + minutes * 60 * 1000),
      score: (correct - wrong * test.penalty).toFixed(2),
      maxScore: test.rows.length.toFixed(2),
      correct,
      wrong,
    });
  };
  const aptitude = await mock(MOCK_TITLES[0], {
    instructions: "10 questions, 15 minutes. Each right answer earns 1 mark; a wrong answer loses 0.25. Skipped questions lose nothing.",
    negativeMarks: "0.25",
    opensAt: hours(-48),
    closesAt: hours(24 * 30),
  }, APTITUDE);
  const java = await mock(MOCK_TITLES[1], { batchId: javaBatchId, durationMinutes: 10, closesAt: hours(24 * 14) }, JAVA_QUIZ);
  await mock(MOCK_TITLES[2], { durationMinutes: 30, negativeMarks: "0.25", opensAt: hours(72) }, APTITUDE.slice(0, 5));
  await sat(aptitude, "Ananya Chatterjee", [1, 0, 1, 2, 1, 0, 0, 1, 2, null], 11);
  await sat(aptitude, "Rohit Banerjee", [1, 1, 1, 0, 1, 0, 1, 3, 1, 1], 14);
  await sat(java, "Ananya Chatterjee", [1, 1, 3, 0, 2, 1], 6);
  await addWrittenTest(tx, adminId);
}

// A written test open to everyone for a month, for trying the answer sheet upload and
// paper checking. Its webcam check is off; it can be turned on in the test's settings.
async function addWrittenTest(tx: Tx, adminId: string | null) {
  const [test] = await tx
    .insert(s.mockTests)
    .values({
      title: WRITTEN_TITLE,
      kind: "written",
      instructions: "Answer all questions on paper. Write the question number before each answer. When the writing time ends you get 15 minutes to photograph and upload your pages.",
      durationMinutes: 30,
      uploadMinutes: 15,
      closesAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      isPublished: true,
      createdBy: adminId,
    })
    .returning({ id: s.mockTests.id });
  await tx.insert(s.mockQuestions).values(
    WRITTEN.map(([text, marks, explanation], i) => ({ testId: test.id, position: i + 1, text, marks: marks.toFixed(2), explanation })),
  );
}

// Demo data added before mock tests existed gets just the sample tests.
async function addMissingMockTests() {
  const [mockExists] = await db.select({ id: s.mockTests.id }).from(s.mockTests).where(inArray(s.mockTests.title, MOCK_TITLES.slice(0, 3))).limit(1);
  if (mockExists) {
    // Demo data from before written tests existed gets just the written sample.
    const [written] = await db.select({ id: s.mockTests.id }).from(s.mockTests).where(eq(s.mockTests.title, WRITTEN_TITLE)).limit(1);
    if (written) return;
    const [admin] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "super_admin")).limit(1);
    await db.transaction((tx) => addWrittenTest(tx, admin?.id ?? null));
    console.log("Added the sample written test.");
    return;
  }
  const [java] = await db.select({ id: s.batches.id }).from(s.batches).where(eq(s.batches.name, BATCHES.java.name)).limit(1);
  const names = ["Ananya Chatterjee", "Rohit Banerjee"];
  const found = await db
    .select({ name: s.users.name, studentId: s.students.id })
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(and(like(s.users.phone, STUDENT_PHONES), inArray(s.users.name, names)));
  if (!java || found.length !== names.length) {
    console.log("Some demo records are missing, so the sample mock tests were not added.");
    return;
  }
  const [admin] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "super_admin")).limit(1);
  const ids = Object.fromEntries(found.map((f) => [f.name, { studentId: f.studentId }]));
  await db.transaction((tx) => addMockTests(tx, admin?.id ?? null, java.id, ids));
  console.log("Added the sample mock tests.");
}

// ---------------------------------------------------------------- add
async function add() {
  const [exists] = await db.select({ id: s.users.id }).from(s.users).where(like(s.users.phone, STUDENT_PHONES)).limit(1);
  if (exists) {
    await addMissingMockTests();
    console.log("Demo students are already there. Run npm run db:demo -- --remove first to add them again.");
    return;
  }
  const password = process.env.SEED_DEFAULT_PASSWORD;
  if (!password) throw new Error("SEED_DEFAULT_PASSWORD is missing from .env");
  const passwordHash = await hashPassword(password);

  const [centre] = await db.select().from(s.centres).limit(1);
  const [session] = await db.select().from(s.academicSessions).where(eq(s.academicSessions.isCurrent, true)).limit(1);
  const [admin] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "super_admin")).limit(1);
  if (!centre || !session) throw new Error("Run npm run db:seed and npm run db:centre first.");
  const branches = await db.select({ id: s.branches.id, name: s.branches.name }).from(s.branches);
  const branchId = (name: string) => (branches.find((b) => b.name === name) ?? branches[0]).id;
  const teachers = await db
    .select({ id: s.teachers.id, userId: s.teachers.userId })
    .from(s.teachers)
    .innerJoin(s.users, eq(s.users.id, s.teachers.userId))
    .where(and(eq(s.users.isActive, true), eq(s.users.role, "teacher")))
    .orderBy(s.users.name);
  const courses = await db.select({ id: s.courses.id, code: s.courses.code }).from(s.courses);
  const courseId = (code: string) => {
    const c = courses.find((x) => x.code === code);
    if (!c) throw new Error(`Course ${code} is missing. Run npm run db:centre first.`);
    return c.id;
  };
  const lateFee = centre.lateFeeAmount || 100;

  await db.transaction(async (tx) => {
    // Batches
    const batchIds = {} as Record<BatchKey, string>;
    for (const [key, b] of Object.entries(BATCHES) as [BatchKey, (typeof BATCHES)[BatchKey]][]) {
      const teacher = teachers[b.teacher] ?? teachers[0];
      const [row] = await tx
        .insert(s.batches)
        .values({
          courseId: courseId(b.code), branchId: branchId(b.branch), sessionId: session.id, teacherId: teacher?.id ?? null,
          name: b.name, mode: b.mode, days: [...b.days], startTime: b.start, endTime: b.end, startDate: b.startDate, endDate: b.endDate,
          capacity: 30, isActive: b.active,
          meetLink: b.mode === "online" ? "https://meet.google.com/abc-defg-hij" : null,
          classroomUrl: b.mode === "online" ? "https://classroom.google.com/" : null,
        })
        .returning({ id: s.batches.id });
      batchIds[key] = row.id;
    }

    // Students, their enrollments, fees and attendance
    const ids: Record<string, { studentId: string; userId: string }> = {};
    for (const [i, d] of STUDENTS.entries()) {
      const phone = demoPhone(101 + i);
      const [user] = await tx
        .insert(s.users)
        .values({ name: d.name, phone, email: `demo.student${i + 1}@example.com`, passwordHash, role: "student", branchId: branchId(d.branch) })
        .returning({ id: s.users.id });
      const admitted = d.status === "active" || d.status === "completed" || d.status === "dropped";
      const start = d.enrolledDaysAgo ? addDays(today, -d.enrolledDaysAgo) : null;
      const [student] = await tx
        .insert(s.students)
        .values({
          userId: user.id,
          studentCode: admitted ? await nextCode(tx, session.name) : null,
          branchId: branchId(d.branch),
          mode: d.mode,
          status: d.status,
          onboardingStep: d.status === "lead" ? "choose_demo" : "done",
          dateOfBirth: `${2003 + (i % 4)}-0${1 + (i % 9)}-1${i % 9}`,
          gender: d.gender,
          college: d.college,
          qualification: d.qualification,
          address: `${12 + i * 7}, Demo Road`,
          city: "Kolkata",
          pincode: d.branch === "Baguiati" ? "700059" : "700091",
          admissionDate: admitted ? start : null,
          wantedCourseId: d.wanted ? courseId(d.wanted) : null,
          notes: d.notes ? `${d.notes} (Demo data)` : "Demo data",
        })
        .returning({ id: s.students.id });
      ids[d.name] = { studentId: student.id, userId: user.id };

      if (d.photo) {
        const photoUrl = await storeFile(tx, `demo-photo-${String(d.photo).padStart(2, "0")}.png`, "photo", "image/png", user.id, admin?.id ?? null);
        const resumeUrl = d.resume ? await storeFile(tx, "demo-resume.pdf", "resume", "application/pdf", user.id, admin?.id ?? null) : null;
        await tx.update(s.students).set({ photoUrl, resumeUrl }).where(eq(s.students.id, student.id));
      }

      if (!d.batch || !start) continue;
      const b = BATCHES[d.batch];
      const enrollmentStatus = d.status === "completed" ? "completed" : d.status === "dropped" ? "dropped" : "active";
      const [enrollment] = await tx
        .insert(s.enrollments)
        .values({ studentId: student.id, batchId: batchIds[d.batch], enrolledOn: start, status: enrollmentStatus })
        .returning({ id: s.enrollments.id });

      for (const fee of d.fees?.(start, lateFee) ?? []) {
        const paid = Boolean(fee.paidOn);
        await tx.insert(s.feeDues).values({
          studentId: student.id,
          enrollmentId: enrollment.id,
          title: fee.title,
          amount: fee.amount,
          discount: fee.discount ?? 0,
          lateFee: fee.lateFee ?? 0,
          lateFeeWaived: fee.waived ?? false,
          dueDate: fee.dueDate,
          status: paid ? "paid" : "unpaid",
          paidOn: fee.paidOn ?? null,
          receiptNo: paid ? await nextReceipt(tx, b.branch, session.name) : null,
          markedBy: paid ? (admin?.id ?? null) : null,
        });
      }

      // Attendance on every class day so far, with a few absences and late arrivals.
      const teacher = teachers[b.teacher] ?? teachers[0];
      const last = d.status === "dropped" ? addDays(start, 30) : (b.endDate ?? addDays(today, -1));
      const dates = classDates([...b.days], start, last < today ? last : addDays(today, -1));
      if (dates.length) {
        await tx.insert(s.attendance).values(
          dates.map((date, k) => ({
            batchId: batchIds[d.batch!],
            studentId: student.id,
            date,
            status: d.absentEvery && (k + i) % d.absentEvery === 0 ? ("absent" as const) : k % 11 === 5 ? ("late" as const) : ("present" as const),
            markedBy: teacher?.userId ?? admin?.id ?? null,
          })),
        );
      }
    }

    // Parents: one with a login, a mother shared by two siblings, one without a login, and a
    // number a student typed that the centre still has to confirm.
    const [p1u, p3u] = await tx
      .insert(s.users)
      .values([
        { name: "Pradip Chatterjee", phone: demoPhone(201), email: "demo.parent1@example.com", passwordHash, role: "parent" as const },
        { name: "Sujata Ghosh", phone: demoPhone(203), email: "demo.parent3@example.com", passwordHash, role: "parent" as const },
      ])
      .returning({ id: s.users.id });
    const parents = await tx
      .insert(s.parents)
      .values([
        { userId: p1u.id, name: "Pradip Chatterjee", phone: demoPhone(201), email: "demo.parent1@example.com" },
        { name: "Mita Banerjee", phone: demoPhone(202), email: "demo.parent2@example.com" },
        { userId: p3u.id, name: "Sujata Ghosh", phone: demoPhone(203), email: "demo.parent3@example.com" },
        { name: "Tapas Saha", phone: demoPhone(204) },
        { name: "Gautam Mukherjee", phone: demoPhone(205) },
      ])
      .returning({ id: s.parents.id });
    await tx.insert(s.studentParents).values([
      { studentId: ids["Ananya Chatterjee"].studentId, parentId: parents[0].id, relation: "Father" },
      { studentId: ids["Rohit Banerjee"].studentId, parentId: parents[1].id, relation: "Mother" },
      { studentId: ids["Sneha Ghosh"].studentId, parentId: parents[2].id, relation: "Mother" },
      { studentId: ids["Arnab Ghosh"].studentId, parentId: parents[2].id, relation: "Mother" },
      { studentId: ids["Priyanka Saha"].studentId, parentId: parents[3].id, relation: "Father" },
      { studentId: ids["Sayan Mukherjee"].studentId, parentId: parents[4].id, relation: "Father" },
      { studentId: ids["Aditya Sen"].studentId, parentId: parents[0].id, relation: "Father", verified: false },
    ]);

    // Demo classes: one coming up, one attended with feedback.
    const aiTeacher = teachers[BATCHES.ai.teacher] ?? teachers[0];
    await tx.insert(s.demoClasses).values([
      {
        studentId: ids["Moumita Paul"].studentId, courseId: courseId("AI"), batchId: batchIds.ai, branchId: branchId("Baguiati"), teacherId: aiTeacher?.id ?? null,
        mode: "online", scheduledAt: istTime(addDays(today, 1), "18:00"), meetLink: "https://meet.google.com/abc-defg-hij", status: "booked",
      },
      {
        studentId: ids["Kunal Roy"].studentId, courseId: courseId("AI"), batchId: batchIds.ai, branchId: branchId("Baguiati"), teacherId: aiTeacher?.id ?? null,
        mode: "online", scheduledAt: istTime(addDays(today, -5), "19:30"), meetLink: "https://meet.google.com/abc-defg-hij", status: "attended",
        feedback: "Strong Python basics. Keen on the generative AI track.",
      },
    ]);

    // Tests and marks
    const subjects = await tx.select({ id: s.subjects.id, courseId: s.subjects.courseId, name: s.subjects.name }).from(s.subjects);
    const subject = (code: string, name: string) => subjects.find((x) => x.courseId === courseId(code) && x.name.startsWith(name))?.id ?? null;
    const tests = [
      { batch: "java" as const, title: "Java OOP Test", subject: subject("JAVA", "Core"), days: -9, max: 50, marks: { "Ananya Chatterjee": "46", "Rohit Banerjee": "19.5" } },
      { batch: "ai" as const, title: "Prompt Engineering Quiz", subject: subject("AI", "Applied"), days: -6, max: 20, marks: { "Sneha Ghosh": "18", "Arnab Ghosh": "14" } },
      { batch: "tuition" as const, title: "Python Basics Unit Test", subject: subject("CST", "CBSE"), days: -12, max: 100, marks: { "Priyanka Saha": "82" } },
      { batch: "placement" as const, title: "Aptitude Mock Test", subject: null, days: -40, max: 60, marks: { "Sayan Mukherjee": "51" } },
    ];
    for (const t of tests) {
      const [test] = await tx
        .insert(s.tests)
        .values({ batchId: batchIds[t.batch], subjectId: t.subject, title: t.title, testDate: addDays(today, t.days), maxMarks: t.max })
        .returning({ id: s.tests.id });
      await tx.insert(s.testMarks).values(Object.entries(t.marks).map(([name, marksObtained]) => ({ testId: test.id, studentId: ids[name].studentId, marksObtained })));
    }

    // Study material: a notes file and a link for the Java batch, and a course-wide link.
    const notes = await storeFile(tx, "demo-java-notes.pdf", "study_material", "application/pdf", null, admin?.id ?? null);
    await tx.insert(s.studyMaterials).values([
      { batchId: batchIds.java, title: "Java OOP notes", description: "Classes, inheritance, interfaces.", fileUrl: notes, uploadedBy: admin?.id ?? null },
      { batchId: batchIds.java, title: "Spring Boot guides", linkUrl: "https://spring.io/guides", uploadedBy: admin?.id ?? null },
      { courseId: courseId("AI"), title: "Prompt engineering guide", linkUrl: "https://www.promptingguide.ai", uploadedBy: admin?.id ?? null },
    ]);

    // Notices for everyone, one batch and parents.
    await tx.insert(s.announcements).values([
      { centreId: centre.id, audience: "all", title: "Salt Lake branch is now open", body: "Our new branch near IEM, Salt Lake, is open. Weekend and weekday batches are available.", createdBy: admin?.id ?? null },
      { centreId: centre.id, batchId: batchIds.ai, audience: "students", title: "Extra class this Saturday", body: "A doubt-clearing session for the AI batch, 11 am to 1 pm on Google Meet.", createdBy: admin?.id ?? null },
      { centreId: centre.id, audience: "parents", title: "Parent-teacher meeting on Sunday", body: "Meet the teachers at the Baguiati branch from 10 am to 12 noon.", createdBy: admin?.id ?? null },
    ]);

    await addMockTests(tx, admin?.id ?? null, batchIds.java, ids);

    // Placement for the student who finished the course.
    await tx.insert(s.placements).values({
      studentId: ids["Sayan Mukherjee"].studentId, companyName: "Cognizant", jobRole: "GenC Developer", packageLpa: "4.00", placedOn: addDays(today, -12),
    });

    // Job notices: a live and an upcoming company drive, and a govt exam with its admit card out.
    await tx.insert(s.jobNotices).values([
      { type: "private", title: NOTICE_TITLES[0], organisation: "Capgemini", status: "live", location: "Kolkata", lastDate: addDays(today, 12), applyLink: "https://www.capgemini.com/in-en/careers/", description: "For B.Tech, BCA and MCA freshers of the 2026 batch." },
      { type: "private", title: NOTICE_TITLES[1], organisation: "Cognizant", status: "upcoming", location: "Kolkata", description: "Campus drive for 2026 graduates. Dates to be announced." },
      { type: "govt", title: NOTICE_TITLES[2], organisation: "West Bengal Public Service Commission", status: "admit_card", admitCardDate: addDays(today, -1), examDate: addDays(today, 18), applyLink: "https://wbpsc.gov.in" },
    ]);

    // Library: one book out, one overdue, and one already returned.
    const [hfj, ctci] = await tx
      .insert(s.libraryBooks)
      .values([
        { category: "technical", title: BOOK_TITLES[0], author: "Kathy Sierra, Bert Bates", copiesTotal: 3, copiesAvailable: 2, shelf: "T-3" },
        { category: "technical", title: BOOK_TITLES[1], author: "Gayle Laakmann McDowell", copiesTotal: 2, copiesAvailable: 1, shelf: "T-4" },
      ])
      .returning({ id: s.libraryBooks.id });
    await tx.insert(s.bookIssues).values([
      { bookId: hfj.id, studentId: ids["Ananya Chatterjee"].studentId, issuedOn: addDays(today, -7), dueOn: addDays(today, 7) },
      { bookId: ctci.id, studentId: ids["Rohit Banerjee"].studentId, issuedOn: addDays(today, -18), dueOn: addDays(today, -4) },
      { bookId: ctci.id, studentId: ids["Sayan Mukherjee"].studentId, issuedOn: addDays(today, -60), dueOn: addDays(today, -46), returnedOn: addDays(today, -47) },
    ]);
  });

  console.log(`Added 10 demo students: mobiles ${demoPhone(101)} to ${demoPhone(110)}.`);
  console.log(`Parent logins: ${demoPhone(201)} (one child, plus a link waiting for confirmation) and ${demoPhone(203)} (two children).`);
  console.log("Password: the SEED_DEFAULT_PASSWORD value in .env.");
}

(process.argv.includes("--remove") ? remove() : add())
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
