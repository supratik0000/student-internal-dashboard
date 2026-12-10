import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CalendarCheck, Laptop, School } from "lucide-react";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireStudent, signupStep } from "@/lib/student";
import { getCentre, getVisitDetails, listCoursesForSignup, listDemos } from "@/lib/queries";
import { DEFAULT_DEMO_SLOTS } from "@/lib/constants";
import { formatDateTime, formatINR, todayIST } from "@/lib/format";
import { addMonths } from "@/lib/codes";
import { cn } from "@/lib/cn";
import { backToMode, chooseMode, skipDemo } from "@/app/student/actions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageSkeleton } from "@/components/ui/misc";
import { BookDemoForm } from "./book-demo-form";
import { ProfileForm } from "../profile-form";
import { FilesForm } from "../profile/files-form";

export const metadata: Metadata = { title: "Get started" };

export default function OnboardingPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Onboarding />
    </Suspense>
  );
}

const STEPS = [
  { key: "choose_mode", label: "Class mode" },
  { key: "choose_demo", label: "Demo class" },
  { key: "profile", label: "Your profile" },
] as const;

function Steps({ current }: { current: string }) {
  const index = STEPS.findIndex((st) => st.key === current);
  return (
    <ol className="mb-8 flex items-center gap-2 text-sm">
      {STEPS.map((st, i) => (
        <li key={st.key} className="flex flex-1 items-center gap-2">
          <span
            className={cn(
              "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold",
              i < index ? "bg-indigo-600 text-white" : i === index ? "bg-indigo-100 text-indigo-700 ring-2 ring-indigo-600" : "bg-slate-100 text-slate-500",
            )}
          >
            {i + 1}
          </span>
          <span className={cn("hidden sm:inline", i === index ? "font-medium text-slate-900" : "text-slate-500")}>{st.label}</span>
          {i < STEPS.length - 1 ? <span className="h-px flex-1 bg-slate-200" /> : null}
        </li>
      ))}
    </ol>
  );
}

async function Onboarding() {
  const { user, student } = await requireStudent();
  const step = signupStep(student);
  if (step === "done") redirect("/student");
  const today = todayIST();

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome, {user.name.split(" ")[0]}!</h1>
      <p className="mb-6 mt-1 text-sm text-slate-500">Three quick steps to get you started.</p>
      <Steps current={step} />

      {step === "choose_mode" ? (
        <section>
          <h2 className="text-lg font-semibold text-slate-900">How do you want to attend classes?</h2>
          <p className="mt-1 text-sm text-slate-500">You can change this later by talking to the centre.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {[
              { mode: "offline", title: "Offline", text: "Come to the centre for classroom sessions.", Icon: School },
              { mode: "online", title: "Online", text: "Join live classes from home on Google Meet.", Icon: Laptop },
            ].map(({ mode, title, text, Icon }) => (
              <form key={mode} action={chooseMode}>
                <input type="hidden" name="mode" value={mode} />
                <button
                  type="submit"
                  className={cn(
                    "flex h-full w-full flex-col items-start gap-3 rounded-xl bg-white p-5 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-2 hover:ring-indigo-500",
                    student.mode === mode && "ring-2 ring-indigo-500",
                  )}
                >
                  <span className="grid size-10 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="text-base font-semibold text-slate-900">{title}</span>
                  <span className="text-sm text-slate-500">{text}</span>
                </button>
              </form>
            ))}
          </div>
        </section>
      ) : null}

      {step === "choose_demo" ? (
        <DemoStep mode={student.mode} branchId={student.branchId} today={today} />
      ) : null}

      {step === "profile" ? (
        <ProfileStep studentId={student.id} today={today} student={student} />
      ) : null}
    </div>
  );
}

async function DemoStep({ mode, branchId, today }: { mode: string | null; branchId: string | null; today: string }) {
  const [courses, visit, centre] = await Promise.all([listCoursesForSignup(), getVisitDetails(branchId), getCentre()]);
  return (
    <section className="space-y-4">
      <Card className="p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
            <CalendarCheck className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Book a free demo class</h2>
            <p className="mt-1 text-sm text-slate-500">
              {mode === "online"
                ? "You'll attend online. The Meet link shows on your dashboard once the centre adds it."
                : `Visit the centre at the chosen time and meet the teacher.${visit.address ? ` Address: ${visit.address}` : ""}`}
            </p>
          </div>
        </div>
        <div className="mt-5">
          <BookDemoForm
            today={today}
            maxDate={addMonths(today, 1)}
            slots={centre?.demoSlots.length ? centre.demoSlots : DEFAULT_DEMO_SLOTS}
            closedDays={centre?.demoClosedDays ?? []}
            courses={courses.map((c) => ({
              id: c.id,
              label: `${c.name}${c.durationMonths ? ` · ${c.durationMonths} months` : ""} · ${formatINR(c.totalFee)}`,
              description: c.description,
              subjects: c.subjects,
            }))}
          />
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-100 px-5 py-4">
        <p className="text-sm text-slate-600">Already know what you want?</p>
        <div className="flex gap-2">
          <form action={backToMode}>
            <Button type="submit" variant="ghost" size="sm">Back</Button>
          </form>
          <form action={skipDemo}>
            <Button type="submit" variant="secondary" size="sm">Skip, go to my profile</Button>
          </form>
        </div>
      </div>
    </section>
  );
}

async function ProfileStep({
  studentId,
  today,
  student,
}: {
  studentId: string;
  today: string;
  student: typeof s.students.$inferSelect;
}) {
  const [demos, [user], parents, visit, courses] = await Promise.all([
    listDemos({ studentId, status: "booked" }),
    db.select({ email: s.users.email }).from(s.users).where(eq(s.users.id, student.userId)),
    db.select({ id: s.studentParents.parentId }).from(s.studentParents).where(eq(s.studentParents.studentId, studentId)).limit(1),
    getVisitDetails(student.branchId),
    listCoursesForSignup(),
  ]);
  const demo = demos[0];

  return (
    <section className="space-y-4">
      {demo ? (
        <div className="rounded-xl bg-emerald-50 px-5 py-4 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <p className="font-medium">Demo class booked: {demo.courseName}</p>
          <p>
            {formatDateTime(demo.scheduledAt)} ·{" "}
            {demo.mode === "online" ? "Online. The Meet link shows on your dashboard once the centre adds it." : (demo.branchName ?? "At the centre")}
          </p>
          {demo.mode === "offline" && (demo.branchAddress ?? visit.address) ? <p>{demo.branchAddress ?? visit.address}</p> : null}
        </div>
      ) : null}
      {/* Comes first because saving the profile below finishes sign-up. */}
      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-slate-900">Add your photo and resume</h2>
        <p className="mb-5 mt-1 text-sm text-slate-500">You can skip this and add them later from My Profile.</p>
        <FilesForm photoUrl={student.photoUrl} resumeUrl={student.resumeUrl} />
      </Card>
      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-slate-900">Complete your profile</h2>
        <p className="mb-5 mt-1 text-sm text-slate-500">The centre uses this for your admission and ID card.</p>
        <ProfileForm
          onboarding
          askParent={parents.length === 0}
          canRequestAdmission
          courses={courses}
          today={today}
          initial={{
            email: user?.email ?? null,
            dateOfBirth: student.dateOfBirth,
            gender: student.gender,
            college: student.college,
            qualification: student.qualification,
            address: student.address,
            city: student.city,
            pincode: student.pincode,
            wantedCourseId: student.wantedCourseId ?? demo?.courseId ?? null,
          }}
        />
      </Card>
    </section>
  );
}
