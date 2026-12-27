// Fills a fresh database with sample data so every screen has something to show.
// Run with: npm run db:seed
import { sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { hashPassword } from "@/lib/password";
import { samplePhones } from "./sample-phones";

const password = process.env.SEED_DEFAULT_PASSWORD;
if (!password) throw new Error("SEED_DEFAULT_PASSWORD is missing from .env");
const samplePhone = samplePhones("SEED_PHONE_PREFIX");

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}
function daysFromToday(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

async function main() {
  const existing = await db.select({ id: s.centres.id }).from(s.centres).limit(1);
  if (existing.length) {
    console.log("Database already has data. Run `npm run db:reset` first to start over.");
    return;
  }

  const passwordHash = await hashPassword(password!);

  // --- Centre, branch, sessions (April to March, up to 2029-30) ---
  const [centre] = await db
    .insert(s.centres)
    .values({
      name: "Your Centre Name",
      address: "Change this in Settings",
      phone: samplePhone(0),
      email: "info@example.com",
      lateFeeAmount: 100,
      lateFeeGraceDays: 5,
      refundPolicy:
        "Fees once paid are non-refundable after 7 days from admission. Edit this in Settings.",
    })
    .returning();

  const [branch] = await db
    .insert(s.branches)
    .values({ centreId: centre.id, name: "Main Branch", address: "Main Road" })
    .returning();

  const sessions = await db
    .insert(s.academicSessions)
    .values(
      [2026, 2027, 2028, 2029].map((y) => ({
        centreId: centre.id,
        name: `${y}-${String(y + 1).slice(2)}`,
        startDate: `${y}-04-01`,
        endDate: `${y + 1}-03-31`,
        isCurrent: y === 2026,
      })),
    )
    .returning();
  const currentSession = sessions.find((x) => x.isCurrent)!;

  // --- Staff ---
  const [admin] = await db
    .insert(s.users)
    .values({
      name: "Centre Admin",
      phone: samplePhone(1),
      email: "admin@example.com",
      passwordHash,
      role: "super_admin",
    })
    .returning();

  const teacherUsers = await db
    .insert(s.users)
    .values([
      { name: "Anita Sen", phone: samplePhone(2), passwordHash, role: "teacher" as const, branchId: branch.id },
      { name: "Rakesh Gupta", phone: samplePhone(5), passwordHash, role: "teacher" as const, branchId: branch.id },
    ])
    .returning();
  const teacherRows = await db
    .insert(s.teachers)
    .values([
      { userId: teacherUsers[0].id, qualification: "M.Tech", specialization: "Web Development", joinedOn: "2024-06-01" },
      { userId: teacherUsers[1].id, qualification: "M.Com", specialization: "Banking & SSC", joinedOn: "2025-01-10" },
    ])
    .returning();

  // --- Courses, subjects, fee plans, batches ---
  const courseRows = await db
    .insert(s.courses)
    .values([
      { centreId: centre.id, name: "Full Stack Web Development", code: "FSWD", durationMonths: 6, totalFee: 30000 },
      { centreId: centre.id, name: "Data Analytics", code: "DA", durationMonths: 4, totalFee: 24000 },
      { centreId: centre.id, name: "Govt Exam Preparation (SSC / Banking)", code: "GOVT", durationMonths: 12, totalFee: 18000 },
    ])
    .returning();
  const [fswd, da, govt] = courseRows;

  await db.insert(s.subjects).values([
    { courseId: fswd.id, name: "HTML & CSS" },
    { courseId: fswd.id, name: "JavaScript" },
    { courseId: fswd.id, name: "React" },
    { courseId: fswd.id, name: "Node.js & Databases" },
    { courseId: da.id, name: "Excel" },
    { courseId: da.id, name: "SQL" },
    { courseId: da.id, name: "Power BI" },
    { courseId: govt.id, name: "Quantitative Aptitude" },
    { courseId: govt.id, name: "Reasoning" },
    { courseId: govt.id, name: "English" },
    { courseId: govt.id, name: "General Awareness" },
  ]);

  await db.insert(s.feePlans).values([
    { courseId: fswd.id, name: "One-time", type: "one_time", totalAmount: 27000, instalmentCount: 1 },
    { courseId: fswd.id, name: "3 Instalments", type: "instalments", totalAmount: 30000, instalmentCount: 3 },
    { courseId: da.id, name: "One-time", type: "one_time", totalAmount: 22000, instalmentCount: 1 },
    { courseId: da.id, name: "Monthly", type: "monthly", totalAmount: 24000, instalmentCount: 4 },
    { courseId: govt.id, name: "Monthly", type: "monthly", totalAmount: 18000, instalmentCount: 12 },
  ]);

  const batchRows = await db
    .insert(s.batches)
    .values([
      {
        courseId: fswd.id, branchId: branch.id, sessionId: currentSession.id, teacherId: teacherRows[0].id,
        name: "FSWD Morning", mode: "offline" as const, days: ["Mon", "Wed", "Fri"],
        startTime: "09:00", endTime: "11:00", startDate: "2026-07-01", capacity: 30,
      },
      {
        courseId: fswd.id, branchId: branch.id, sessionId: currentSession.id, teacherId: teacherRows[0].id,
        name: "FSWD Online Evening", mode: "online" as const, days: ["Tue", "Thu", "Sat"],
        startTime: "19:00", endTime: "21:00", startDate: "2026-07-15", capacity: 50,
        meetLink: "https://meet.google.com/",
      },
      {
        courseId: da.id, branchId: branch.id, sessionId: currentSession.id, teacherId: teacherRows[0].id,
        name: "DA Weekend", mode: "offline" as const, days: ["Sat", "Sun"],
        startTime: "10:00", endTime: "13:00", startDate: "2026-08-01", capacity: 25,
      },
      {
        courseId: govt.id, branchId: branch.id, sessionId: currentSession.id, teacherId: teacherRows[1].id,
        name: "SSC Daily", mode: "offline" as const, days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
        startTime: "16:00", endTime: "18:00", startDate: "2026-04-15", capacity: 40,
      },
    ])
    .returning();

  // --- Students, parents, enrollments, fees ---
  const studentSeed = [
    { name: "Rahul Das", phone: samplePhone(3), batch: 0, mode: "offline", status: "active", college: "Jadavpur University" },
    { name: "Priya Sharma", phone: samplePhone(11), batch: 1, mode: "online", status: "active", college: "St. Xavier's College" },
    { name: "Arjun Roy", phone: samplePhone(12), batch: 0, mode: "offline", status: "active", college: "Heritage Institute" },
    { name: "Sneha Paul", phone: samplePhone(13), batch: 2, mode: "offline", status: "active", college: "Calcutta University" },
    { name: "Imran Khan", phone: samplePhone(14), batch: 3, mode: "offline", status: "active", college: "Asutosh College" },
    { name: "Moumita Ghosh", phone: samplePhone(15), batch: 3, mode: "offline", status: "active", college: "Bethune College" },
    { name: "Vikram Singh", phone: samplePhone(16), batch: 1, mode: "online", status: "active", college: "Techno India" },
    { name: "Ananya Bose", phone: samplePhone(17), batch: null, mode: "online", status: "demo_booked", college: null },
    { name: "Sourav Mondal", phone: samplePhone(18), batch: null, mode: "offline", status: "lead", college: null },
  ] as const;

  const studentIds: string[] = [];
  let code = 1;
  for (const st of studentSeed) {
    const [u] = await db
      .insert(s.users)
      .values({ name: st.name, phone: st.phone, passwordHash, role: "student", branchId: branch.id })
      .returning();
    const isActive = st.status === "active";
    const [stu] = await db
      .insert(s.students)
      .values({
        userId: u.id,
        studentCode: isActive ? `STU-2026-${String(code++).padStart(4, "0")}` : null,
        branchId: branch.id,
        mode: st.mode,
        status: st.status,
        onboardingStep: isActive ? "done" : st.status === "lead" ? "choose_demo" : "profile",
        college: st.college,
        city: "Kolkata",
        dateOfBirth: "2004-05-12",
        admissionDate: isActive ? "2026-07-01" : null,
      })
      .returning();
    studentIds.push(stu.id);

    if (st.batch !== null) {
      const batch = batchRows[st.batch];
      const course = courseRows.find((c) => c.id === batch.courseId)!;
      const [enr] = await db
        .insert(s.enrollments)
        .values({ studentId: stu.id, batchId: batch.id, enrolledOn: "2026-07-01" })
        .returning();

      // Three instalments: first paid, second due around now, third later.
      const part = Math.round(course.totalFee / 3);
      const dues = [
        { title: "Instalment 1", dueDate: daysFromToday(-60), paid: true },
        { title: "Instalment 2", dueDate: daysFromToday(code % 2 ? -8 : 3), paid: code % 3 === 0 },
        { title: "Instalment 3", dueDate: daysFromToday(30), paid: false },
      ];
      let r = 0;
      for (const d of dues) {
        r++;
        await db.insert(s.feeDues).values({
          studentId: stu.id,
          enrollmentId: enr.id,
          title: `${course.code} – ${d.title}`,
          amount: part,
          dueDate: d.dueDate,
          status: d.paid ? "paid" : "unpaid",
          paidOn: d.paid ? daysFromToday(-62 + r) : null,
          receiptNo: d.paid
            ? `MAIN/${currentSession.name}/${String(studentIds.length * 10 + r).padStart(5, "0")}`
            : null,
          markedBy: d.paid ? admin.id : null,
        });
      }
    }
  }

  // Parent login for Rahul (first student)
  const [parentUser] = await db
    .insert(s.users)
    .values({ name: "Subrata Das", phone: samplePhone(4), passwordHash, role: "parent" })
    .returning();
  const [parent] = await db
    .insert(s.parents)
    .values({ userId: parentUser.id, name: "Subrata Das", phone: samplePhone(4), email: "parent@example.com" })
    .returning();
  await db.insert(s.studentParents).values({ studentId: studentIds[0], parentId: parent.id, relation: "Father" });

  // --- Demo classes ---
  const at = (days: number, hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  await db.insert(s.demoClasses).values([
    {
      studentId: studentIds[7], courseId: fswd.id, batchId: batchRows[1].id, teacherId: teacherRows[0].id,
      mode: "online", scheduledAt: at(1, 19), meetLink: "https://meet.google.com/", status: "booked",
    },
    {
      studentId: studentIds[1], courseId: fswd.id, batchId: batchRows[1].id, teacherId: teacherRows[0].id,
      mode: "online", scheduledAt: at(-100, 19), status: "attended", feedback: "Very interested, joined next week.",
    },
  ]);

  // --- Attendance for the last 5 days of the morning batch ---
  const morningStudents = [studentIds[0], studentIds[2]];
  for (let i = 1; i <= 5; i++) {
    for (const [idx, sid] of morningStudents.entries()) {
      await db.insert(s.attendance).values({
        batchId: batchRows[0].id,
        studentId: sid,
        date: daysFromToday(-i),
        status: (i + idx) % 4 === 0 ? "absent" : "present",
        markedBy: teacherUsers[0].id,
      });
    }
  }

  // --- Tests ---
  const [test1] = await db
    .insert(s.tests)
    .values({ batchId: batchRows[0].id, title: "JavaScript Basics Test", testDate: daysFromToday(-10), maxMarks: 50 })
    .returning();
  await db.insert(s.testMarks).values([
    { testId: test1.id, studentId: studentIds[0], marksObtained: "42" },
    { testId: test1.id, studentId: studentIds[2], marksObtained: "37" },
  ]);

  // --- Announcements ---
  await db.insert(s.announcements).values([
    {
      centreId: centre.id, audience: "all", createdBy: admin.id,
      title: "Centre closed on Diwali",
      body: "The centre will remain closed for Diwali. Classes resume the next working day.",
    },
    {
      centreId: centre.id, audience: "students", batchId: batchRows[0].id, createdBy: admin.id,
      title: "Project submission",
      body: "Submit your portfolio project by the end of this month.",
    },
  ]);

  // --- Placements and job notices ---
  await db.insert(s.placements).values({
    studentId: studentIds[1], companyName: "TCS", jobRole: "Junior Developer", packageLpa: "3.60", placedOn: daysFromToday(-20),
  });
  await db.insert(s.jobNotices).values([
    { type: "private", title: "Frontend Developer Intern", organisation: "Webel Technologies", status: "live", location: "Kolkata", lastDate: daysFromToday(10) },
    { type: "private", title: "Data Analyst Trainee", organisation: "Cognizant", status: "upcoming", location: "Kolkata" },
    { type: "govt", title: "SSC CGL 2026", organisation: "Staff Selection Commission", status: "admit_card", admitCardDate: daysFromToday(5), examDate: daysFromToday(20), applyLink: "https://ssc.gov.in" },
    { type: "govt", title: "IBPS PO 2026", organisation: "IBPS", status: "live", lastDate: daysFromToday(15), applyLink: "https://www.ibps.in" },
    { type: "govt", title: "WBCS Prelims 2027", organisation: "West Bengal Public Service Commission", status: "upcoming" },
  ]);

  // --- Library ---
  await db.insert(s.libraryBooks).values([
    { category: "govt", title: "Quantitative Aptitude for Competitive Examinations", author: "R. S. Aggarwal", copiesTotal: 5, copiesAvailable: 4, shelf: "G-1" },
    { category: "govt", title: "Lucent's General Knowledge", author: "Lucent Publications", copiesTotal: 4, copiesAvailable: 4, shelf: "G-2" },
    { category: "technical", title: "Eloquent JavaScript", author: "Marijn Haverbeke", copiesTotal: 3, copiesAvailable: 2, shelf: "T-1" },
    { category: "technical", title: "Learning SQL", author: "Alan Beaulieu", copiesTotal: 2, copiesAvailable: 2, shelf: "T-2" },
  ]);

  const [{ count }] = await db.execute<{ count: string }>(sql`select count(*)::text as count from users`).then((r) => r.rows);
  console.log(`Seed complete: ${count} users, ${studentIds.length} students.`);
  console.log(`Sample logins (phone): admin ${samplePhone(1)}, teacher ${samplePhone(2)}, student ${samplePhone(3)}, parent ${samplePhone(4)}.`);
  console.log("Password: the SEED_DEFAULT_PASSWORD value in .env");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
