import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { canBookDemo, requireOnboardedStudent } from "@/lib/domain/student";
import { getCentre, getStudentDetail, getVisitDetails, listCoursesForSignup, listDemos } from "@/lib/queries";
import { DEFAULT_DEMO_SLOTS } from "@/lib/constants";
import { formatDateTime, formatINR, todayIST } from "@/lib/format";
import { addMonths } from "@/lib/domain/codes";
import { chooseMode } from "../actions";
import { Card } from "@/components/ui/card";
import { Button, LinkButton } from "@/components/ui/button";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { BookDemoForm } from "../onboarding/book-demo-form";

export const metadata: Metadata = { title: "Book a demo class" };

export default function DemoPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Demo />
    </Suspense>
  );
}

async function Demo() {
  // New students book from the sign-up steps, after they have chosen a class mode.
  const { student } = await requireOnboardedStudent();
  const [detail, booked, visit, courses, centre] = await Promise.all([
    getStudentDetail(student.id),
    listDemos({ studentId: student.id, status: "booked", upcomingOnly: true }),
    getVisitDetails(student.branchId),
    listCoursesForSignup(),
    getCentre(),
  ]);
  if (!detail) redirect("/login");

  const activeBatches = detail.enrollments.filter((e) => e.status === "active").length;
  if (!canBookDemo(student.status, activeBatches)) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Book a free demo class" />
        <Card>
          <EmptyState title="Demo classes are for students who haven't joined yet">
            <LinkButton href="/student" variant="secondary" size="sm" className="mt-3">Back to dashboard</LinkButton>
          </EmptyState>
        </Card>
      </div>
    );
  }

  if (booked.length) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Book a free demo class" />
        <Card>
          <EmptyState title={`You're booked for ${formatDateTime(booked[0].scheduledAt)}`}>
            <p>To pick another time, cancel this one from your dashboard first.</p>
            <LinkButton href="/student" variant="secondary" size="sm" className="mt-3">Back to dashboard</LinkButton>
          </EmptyState>
        </Card>
      </div>
    );
  }

  if (!student.mode) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Book a free demo class" description="First tell us how you want to attend." />
        <Card className="flex flex-wrap gap-3 p-5 sm:p-6">
          {(["offline", "online"] as const).map((mode) => (
            <form key={mode} action={chooseMode}>
              <input type="hidden" name="mode" value={mode} />
              <Button type="submit" variant="secondary">{mode === "online" ? "Online classes" : "Offline classes"}</Button>
            </form>
          ))}
        </Card>
      </div>
    );
  }

  const today = todayIST();
  const where =
    student.mode === "online"
      ? "You'll attend online. The Meet link shows on your dashboard once the centre adds it."
      : `You'll attend at the centre${visit.address ? `: ${visit.address}` : "."}`;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Book a free demo class" description={where} />
      <Card className="p-5 sm:p-6">
        <BookDemoForm
          today={today}
          maxDate={addMonths(today, 1)}
          slots={centre?.demoSlots.length ? centre.demoSlots : DEFAULT_DEMO_SLOTS}
          closedDays={centre?.demoClosedDays ?? []}
          courses={courses.map((c) => ({
            id: c.id,
            label: `${c.name} · ${formatINR(c.totalFee)}`,
            description: c.description,
            subjects: c.subjects,
          }))}
        />
      </Card>
    </div>
  );
}
