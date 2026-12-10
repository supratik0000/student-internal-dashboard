import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const userRole = pgEnum("user_role", [
  "super_admin",
  "branch_admin",
  "teacher",
  "student",
  "parent",
]);

export const learningMode = pgEnum("learning_mode", ["offline", "online"]);

export const studentStatus = pgEnum("student_status", [
  "lead",
  "demo_booked",
  "demo_attended",
  "admission_pending",
  "active",
  "completed",
  "dropped",
]);

// Where a self-registered student is in the sign-up flow.
export const onboardingStep = pgEnum("onboarding_step", [
  "choose_mode",
  "choose_demo",
  "profile",
  "done",
]);

export const enrollmentStatus = pgEnum("enrollment_status", [
  "active",
  "completed",
  "dropped",
]);

export const demoStatus = pgEnum("demo_status", [
  "booked",
  "attended",
  "no_show",
  "cancelled",
]);

export const feePlanType = pgEnum("fee_plan_type", [
  "one_time",
  "monthly",
  "instalments",
  "advance",
]);

export const paymentStatus = pgEnum("payment_status", ["unpaid", "paid"]);

export const attendanceStatus = pgEnum("attendance_status", [
  "present",
  "absent",
  "late",
  "leave",
]);

export const audience = pgEnum("audience", [
  "all",
  "students",
  "parents",
  "teachers",
]);

export const jobType = pgEnum("job_type", ["private", "govt"]);

export const jobStatus = pgEnum("job_status", [
  "upcoming",
  "live",
  "admit_card",
  "exam_scheduled",
  "result",
  "closed",
]);

export const bookCategory = pgEnum("book_category", ["govt", "technical"]);

export const notificationChannel = pgEnum("notification_channel", [
  "whatsapp",
  "email",
  "sms",
  "in_app",
]);

export const notificationStatus = pgEnum("notification_status", [
  "queued",
  "sent",
  "failed",
]);

export const fileKind = pgEnum("file_kind", [
  "photo",
  "resume",
  "logo",
  "study_material",
  "ebook",
  "question_paper",
  "answer_sheet",
  "webcam",
]);

// Multiple choice tests are marked by the app; written ones by a checker.
export const mockKind = pgEnum("mock_kind", ["mcq", "written"]);

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).defaultNow().notNull();

// ---------------------------------------------------------------------------
// 1. Centre, branches, academic sessions
// ---------------------------------------------------------------------------

export const centres = pgTable("centres", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  logoUrl: text("logo_url"),
  address: text("address"),
  phone: text("phone"),
  altPhone: text("alt_phone"),
  email: text("email"),
  website: text("website"),
  gstNumber: text("gst_number"),
  // Fee rules (requirement 6)
  lateFeeAmount: integer("late_fee_amount").default(0).notNull(),
  lateFeeGraceDays: integer("late_fee_grace_days").default(0).notNull(),
  refundPolicy: text("refund_policy"),
  // Days before the due date to send a fee reminder.
  feeReminderDays: integer("fee_reminder_days").default(3).notNull(),
  // Demo class booking: the times offered (24-hour, India time), the weekdays with no
  // demos, and how many students can share one time for the same course.
  demoSlots: text("demo_slots").array().default(["10:00", "12:00", "16:00", "18:00", "19:30"]).notNull(),
  demoClosedDays: text("demo_closed_days").array().default([]).notNull(),
  demoSeats: integer("demo_seats").default(5).notNull(),
  createdAt: createdAt(),
});

export const branches = pgTable("branches", {
  id: uuid("id").primaryKey().defaultRandom(),
  centreId: uuid("centre_id")
    .references(() => centres.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: createdAt(),
});

// April-to-April sessions, e.g. "2026-27".
export const academicSessions = pgTable(
  "academic_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    centreId: uuid("centre_id")
      .references(() => centres.id, { onDelete: "cascade" })
      .notNull(),
    name: text("name").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    isCurrent: boolean("is_current").default(false).notNull(),
  },
  (t) => [uniqueIndex("academic_sessions_centre_name_idx").on(t.centreId, t.name)],
);

// ---------------------------------------------------------------------------
// Users and login sessions (requirement 9)
// ---------------------------------------------------------------------------

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    email: text("email"),
    passwordHash: text("password_hash").notNull(),
    role: userRole("role").notNull(),
    branchId: uuid("branch_id").references(() => branches.id, {
      onDelete: "set null",
    }),
    isActive: boolean("is_active").default(true).notNull(),
    // Set when an admin resets a password, so the user picks their own at next login.
    mustChangePassword: boolean("must_change_password").default(false).notNull(),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("users_phone_idx").on(t.phone),
    uniqueIndex("users_email_idx").on(t.email),
  ],
);

// `id` is the SHA-256 hash of the cookie token, so a leaked database row can't
// be replayed as a cookie.
export const authSessions = pgTable(
  "auth_sessions",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("auth_sessions_user_idx").on(t.userId)],
);

// One row per failed login, used to slow down password guessing.
export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    phone: text("phone").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("login_attempts_phone_idx").on(t.phone, t.createdAt)],
);

// "Forgot password" requests. Open ones show on the admin dashboard until someone resets
// the password. When email, SMS or WhatsApp is connected, a 6-digit code is sent too, and
// only its hash is stored here, with how it was sent and how many wrong tries it has had.
export const passwordResets = pgTable(
  "password_resets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    tokenHash: text("token_hash").unique(),
    channel: text("channel"),
    attempts: integer("attempts").default(0).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    usedAt: timestamp("used_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("password_resets_user_idx").on(t.userId, t.resolvedAt)],
);

// Uploaded files. The bytes live on disk (see src/lib/files.ts).
export const uploadedFiles = pgTable("uploaded_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: fileKind("kind").notNull(),
  originalName: text("original_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  storageKey: text("storage_key").notNull(),
  // Whose personal file this is (student photo or resume).
  ownerUserId: uuid("owner_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  uploadedBy: uuid("uploaded_by").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// 2. Courses, subjects, batches
// ---------------------------------------------------------------------------

export const courses = pgTable("courses", {
  id: uuid("id").primaryKey().defaultRandom(),
  centreId: uuid("centre_id")
    .references(() => centres.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  code: text("code"),
  description: text("description"),
  durationMonths: integer("duration_months"),
  // Default full course fee in whole rupees.
  totalFee: integer("total_fee").default(0).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: createdAt(),
});

export const subjects = pgTable("subjects", {
  id: uuid("id").primaryKey().defaultRandom(),
  courseId: uuid("course_id")
    .references(() => courses.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
});

export const teachers = pgTable("teachers", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull()
    .unique(),
  qualification: text("qualification"),
  specialization: text("specialization"),
  joinedOn: date("joined_on"),
});

export const batches = pgTable(
  "batches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    branchId: uuid("branch_id").references(() => branches.id, {
      onDelete: "set null",
    }),
    sessionId: uuid("session_id").references(() => academicSessions.id, {
      onDelete: "set null",
    }),
    teacherId: uuid("teacher_id").references(() => teachers.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    mode: learningMode("mode").default("offline").notNull(),
    // e.g. ["Mon", "Wed", "Fri"]
    days: text("days").array().default([]).notNull(),
    startTime: time("start_time"),
    endTime: time("end_time"),
    startDate: date("start_date"),
    endDate: date("end_date"),
    capacity: integer("capacity"),
    googleClassroomId: text("google_classroom_id"),
    // Link pasted by the admin until the Google connection is set up.
    classroomUrl: text("classroom_url"),
    meetLink: text("meet_link"),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("batches_course_idx").on(t.courseId)],
);

// ---------------------------------------------------------------------------
// 3. Students and parents (requirements 3, 5, student mode + demo flow)
// ---------------------------------------------------------------------------

export const students = pgTable(
  "students",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull()
      .unique(),
    // Human-friendly ID printed on the ID card, e.g. STU-2026-0001.
    studentCode: text("student_code").unique(),
    branchId: uuid("branch_id").references(() => branches.id, {
      onDelete: "set null",
    }),
    mode: learningMode("mode"),
    status: studentStatus("status").default("lead").notNull(),
    onboardingStep: onboardingStep("onboarding_step")
      .default("choose_mode")
      .notNull(),
    dateOfBirth: date("date_of_birth"),
    gender: text("gender"),
    address: text("address"),
    city: text("city"),
    pincode: text("pincode"),
    college: text("college"),
    qualification: text("qualification"),
    photoUrl: text("photo_url"),
    resumeUrl: text("resume_url"),
    // The course named when asking for admission, so the centre knows what they want.
    wantedCourseId: uuid("wanted_course_id").references(() => courses.id, {
      onDelete: "set null",
    }),
    admissionDate: date("admission_date"),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("students_status_idx").on(t.status)],
);

export const enrollments = pgTable(
  "enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    batchId: uuid("batch_id")
      .references(() => batches.id, { onDelete: "cascade" })
      .notNull(),
    enrolledOn: date("enrolled_on").defaultNow().notNull(),
    status: enrollmentStatus("status").default("active").notNull(),
  },
  (t) => [uniqueIndex("enrollments_student_batch_idx").on(t.studentId, t.batchId)],
);

export const parents = pgTable("parents", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Set once the parent gets a login.
  userId: uuid("user_id")
    .references(() => users.id, { onDelete: "set null" })
    .unique(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  createdAt: createdAt(),
});

// A parent can have several children at the centre (siblings).
export const studentParents = pgTable(
  "student_parents",
  {
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    parentId: uuid("parent_id")
      .references(() => parents.id, { onDelete: "cascade" })
      .notNull(),
    relation: text("relation").notNull(),
    // False when a student typed a mobile that belongs to an existing parent.
    // The parent can't see this child until an admin confirms the link.
    verified: boolean("verified").default(true).notNull(),
  },
  (t) => [primaryKey({ columns: [t.studentId, t.parentId] })],
);

export const demoClasses = pgTable(
  "demo_classes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    batchId: uuid("batch_id").references(() => batches.id, {
      onDelete: "set null",
    }),
    branchId: uuid("branch_id").references(() => branches.id, {
      onDelete: "set null",
    }),
    teacherId: uuid("teacher_id").references(() => teachers.id, {
      onDelete: "set null",
    }),
    mode: learningMode("mode").notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    meetLink: text("meet_link"),
    status: demoStatus("status").default("booked").notNull(),
    feedback: text("feedback"),
    createdAt: createdAt(),
  },
  (t) => [index("demo_classes_scheduled_idx").on(t.scheduledAt)],
);

// ---------------------------------------------------------------------------
// 6. Fees: offline payments, only paid/unpaid + date are recorded
// ---------------------------------------------------------------------------

export const feePlans = pgTable("fee_plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  courseId: uuid("course_id")
    .references(() => courses.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  type: feePlanType("type").notNull(),
  totalAmount: integer("total_amount").notNull(),
  // Number of dues this plan creates (1 for one-time).
  instalmentCount: integer("instalment_count").default(1).notNull(),
  // For "advance" plans: paid first, the rest is split across the remaining parts.
  advanceAmount: integer("advance_amount").default(0).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
});

export const feeDues = pgTable(
  "fee_dues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    enrollmentId: uuid("enrollment_id").references(() => enrollments.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    // Whole rupees.
    amount: integer("amount").notNull(),
    discount: integer("discount").default(0).notNull(),
    lateFee: integer("late_fee").default(0).notNull(),
    // Set when an admin waives the late fee, so it is not added again.
    lateFeeWaived: boolean("late_fee_waived").default(false).notNull(),
    dueDate: date("due_date").notNull(),
    status: paymentStatus("status").default("unpaid").notNull(),
    paidOn: date("paid_on"),
    // System-generated when marked paid, e.g. MAIN/2026-27/00012.
    receiptNo: text("receipt_no").unique(),
    markedBy: uuid("marked_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    index("fee_dues_student_idx").on(t.studentId),
    index("fee_dues_status_due_idx").on(t.status, t.dueDate),
  ],
);

// ---------------------------------------------------------------------------
// 8. Academics: attendance, tests, study material, announcements
// ---------------------------------------------------------------------------

export const attendance = pgTable(
  "attendance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .references(() => batches.id, { onDelete: "cascade" })
      .notNull(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    date: date("date").notNull(),
    status: attendanceStatus("status").notNull(),
    markedBy: uuid("marked_by").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    uniqueIndex("attendance_batch_student_date_idx").on(
      t.batchId,
      t.studentId,
      t.date,
    ),
  ],
);

export const tests = pgTable("tests", {
  id: uuid("id").primaryKey().defaultRandom(),
  batchId: uuid("batch_id")
    .references(() => batches.id, { onDelete: "cascade" })
    .notNull(),
  subjectId: uuid("subject_id").references(() => subjects.id, {
    onDelete: "set null",
  }),
  title: text("title").notNull(),
  testDate: date("test_date").notNull(),
  maxMarks: integer("max_marks").notNull(),
  createdAt: createdAt(),
});

export const testMarks = pgTable(
  "test_marks",
  {
    testId: uuid("test_id")
      .references(() => tests.id, { onDelete: "cascade" })
      .notNull(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    marksObtained: numeric("marks_obtained", { precision: 6, scale: 2 }),
    remarks: text("remarks"),
  },
  (t) => [primaryKey({ columns: [t.testId, t.studentId] })],
);

// Online mock tests, against the clock. Everyone, one course or one batch can take a test,
// depending on which is set. Multiple choice tests are marked by the app. In written tests
// students write on paper, upload photos of their answer sheets, and a checker marks them.
export const mockTests = pgTable("mock_tests", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  kind: mockKind("kind").default("mcq").notNull(),
  instructions: text("instructions"),
  courseId: uuid("course_id").references(() => courses.id, { onDelete: "cascade" }),
  batchId: uuid("batch_id").references(() => batches.id, { onDelete: "cascade" }),
  durationMinutes: integer("duration_minutes").notNull(),
  opensAt: timestamp("opens_at", { withTimezone: true }),
  closesAt: timestamp("closes_at", { withTimezone: true }),
  // Taken off for each wrong answer, such as 0.25. Unanswered questions lose nothing.
  negativeMarks: numeric("negative_marks", { precision: 5, scale: 2 }).default("0").notNull(),
  shuffle: boolean("shuffle").default(false).notNull(),
  // Whether students see the right answers and explanations after they submit (or, for
  // written tests, the model answers once their paper is checked).
  showAnswers: boolean("show_answers").default(true).notNull(),
  // Whether the webcam takes a photo of the student every minute or so during the test.
  webcam: boolean("webcam").default(false).notNull(),
  // Written tests: minutes after the writing time to upload the answer sheets.
  uploadMinutes: integer("upload_minutes").default(15).notNull(),
  // Written tests: an optional question paper file (/files/<id>), for papers with diagrams.
  paperUrl: text("paper_url"),
  isPublished: boolean("is_published").default(false).notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const mockQuestions = pgTable(
  "mock_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    testId: uuid("test_id")
      .references(() => mockTests.id, { onDelete: "cascade" })
      .notNull(),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    // Two to six choices; correctIndex counts from 0. Both are empty for written questions.
    options: text("options").array().default([]).notNull(),
    correctIndex: integer("correct_index"),
    marks: numeric("marks", { precision: 5, scale: 2 }).default("1").notNull(),
    // The explanation, or for a written question the model answer shown to the checker.
    explanation: text("explanation"),
    createdAt: createdAt(),
  },
  (t) => [index("mock_questions_test_idx").on(t.testId, t.position)],
);

// One sitting of a test. Answers are saved as the student goes, so a refresh or a dropped
// connection loses nothing; the score is worked out on the server when it is submitted.
export const mockAttempts = pgTable(
  "mock_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    testId: uuid("test_id")
      .references(() => mockTests.id, { onDelete: "cascade" })
      .notNull(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    // Question ids in the order this student sees them.
    questionOrder: uuid("question_order").array().notNull(),
    // { questionId: chosen option index }
    answers: jsonb("answers").$type<Record<string, number>>().default({}).notNull(),
    // Question ids marked for review.
    review: jsonb("review").$type<string[]>().default([]).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    deadlineAt: timestamp("deadline_at", { withTimezone: true }).notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    score: numeric("score", { precision: 7, scale: 2 }),
    maxScore: numeric("max_score", { precision: 7, scale: 2 }),
    correct: integer("correct"),
    wrong: integer("wrong"),
    // Written tests. The paper goes to one checker when it is submitted, and only they mark it.
    checkerId: uuid("checker_id").references(() => users.id, { onDelete: "set null" }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    // { questionId: marks given } and { questionId: checker's note }
    questionMarks: jsonb("question_marks").$type<Record<string, number>>().default({}).notNull(),
    feedback: jsonb("feedback").$type<Record<string, string>>().default({}).notNull(),
    remark: text("remark"),
    // Times the webcam went off or came back during the test.
    cameraEvents: jsonb("camera_events").$type<Array<{ at: string; event: "off" | "on" }>>().default([]).notNull(),
  },
  (t) => [
    uniqueIndex("mock_attempts_test_student_idx").on(t.testId, t.studentId),
    index("mock_attempts_checker_idx").on(t.checkerId, t.checkedAt),
  ],
);

// Files of one sitting: the answer sheet pages (kept in `position` order) and webcam photos.
export const mockAttemptFiles = pgTable(
  "mock_attempt_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attemptId: uuid("attempt_id")
      .references(() => mockAttempts.id, { onDelete: "cascade" })
      .notNull(),
    fileId: uuid("file_id")
      .references(() => uploadedFiles.id, { onDelete: "cascade" })
      .notNull()
      .unique(),
    // Page number for answer sheets; empty for webcam photos.
    position: integer("position"),
    createdAt: createdAt(),
  },
  (t) => [index("mock_attempt_files_attempt_idx").on(t.attemptId, t.createdAt)],
);

export const studyMaterials = pgTable("study_materials", {
  id: uuid("id").primaryKey().defaultRandom(),
  courseId: uuid("course_id").references(() => courses.id, {
    onDelete: "cascade",
  }),
  batchId: uuid("batch_id").references(() => batches.id, {
    onDelete: "cascade",
  }),
  title: text("title").notNull(),
  description: text("description"),
  fileUrl: text("file_url"),
  linkUrl: text("link_url"),
  uploadedBy: uuid("uploaded_by").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: createdAt(),
});

export const announcements = pgTable("announcements", {
  id: uuid("id").primaryKey().defaultRandom(),
  centreId: uuid("centre_id")
    .references(() => centres.id, { onDelete: "cascade" })
    .notNull(),
  branchId: uuid("branch_id").references(() => branches.id, {
    onDelete: "cascade",
  }),
  batchId: uuid("batch_id").references(() => batches.id, {
    onDelete: "cascade",
  }),
  audience: audience("audience").default("all").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  createdBy: uuid("created_by").references(() => users.id, {
    onDelete: "set null",
  }),
});

// ---------------------------------------------------------------------------
// 4. Placements and job notices (private companies + govt jobs)
// ---------------------------------------------------------------------------

export const placements = pgTable("placements", {
  id: uuid("id").primaryKey().defaultRandom(),
  studentId: uuid("student_id")
    .references(() => students.id, { onDelete: "cascade" })
    .notNull(),
  companyName: text("company_name").notNull(),
  jobRole: text("job_role"),
  packageLpa: numeric("package_lpa", { precision: 6, scale: 2 }),
  placedOn: date("placed_on"),
  createdAt: createdAt(),
});

export const jobNotices = pgTable(
  "job_notices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: jobType("type").notNull(),
    title: text("title").notNull(),
    organisation: text("organisation").notNull(),
    description: text("description"),
    location: text("location"),
    applyLink: text("apply_link"),
    status: jobStatus("status").default("upcoming").notNull(),
    lastDate: date("last_date"),
    admitCardDate: date("admit_card_date"),
    admitCardLink: text("admit_card_link"),
    examDate: date("exam_date"),
    resultDate: date("result_date"),
    createdAt: createdAt(),
  },
  (t) => [index("job_notices_type_status_idx").on(t.type, t.status)],
);

// Students who told the centre they want to apply for a company job notice.
export const jobApplications = pgTable(
  "job_applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    noticeId: uuid("notice_id")
      .references(() => jobNotices.id, { onDelete: "cascade" })
      .notNull(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("job_applications_notice_student_idx").on(t.noticeId, t.studentId)],
);

// ---------------------------------------------------------------------------
// 13. Library (govt + technical books)
// ---------------------------------------------------------------------------

export const libraryBooks = pgTable("library_books", {
  id: uuid("id").primaryKey().defaultRandom(),
  category: bookCategory("category").notNull(),
  title: text("title").notNull(),
  author: text("author"),
  publisher: text("publisher"),
  isbn: text("isbn"),
  // Optional e-book file.
  fileUrl: text("file_url"),
  copiesTotal: integer("copies_total").default(1).notNull(),
  copiesAvailable: integer("copies_available").default(1).notNull(),
  shelf: text("shelf"),
  createdAt: createdAt(),
});

export const bookIssues = pgTable("book_issues", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookId: uuid("book_id")
    .references(() => libraryBooks.id, { onDelete: "cascade" })
    .notNull(),
  studentId: uuid("student_id")
    .references(() => students.id, { onDelete: "cascade" })
    .notNull(),
  issuedOn: date("issued_on").defaultNow().notNull(),
  dueOn: date("due_on"),
  returnedOn: date("returned_on"),
});

// ---------------------------------------------------------------------------
// 11. Notification log (WhatsApp / email / SMS / in-app)
// ---------------------------------------------------------------------------

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    channel: notificationChannel("channel").notNull(),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    toAddress: text("to_address"),
    template: text("template").notNull(),
    // Stops the same reminder being queued twice.
    dedupeKey: text("dedupe_key").unique(),
    payload: jsonb("payload"),
    status: notificationStatus("status").default("queued").notNull(),
    error: text("error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_status_idx").on(t.status)],
);
