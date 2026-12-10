import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { z } from "zod";
import { canAccessBranch } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { getDemo, listTeachers } from "@/lib/queries";
import { Card } from "@/components/ui/card";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";
import { DemoForm } from "./demo-form";

export const metadata: Metadata = { title: "Edit demo class" };

export default function EditDemoPage(props: PageProps<"/admin/demos/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditDemo params={props.params} />
    </Suspense>
  );
}

// The date and time as they read in India, for the form's date and time boxes.
function istParts(value: Date) {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(value);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(value);
  return { date, time };
}

async function EditDemo({ params }: { params: PageProps<"/admin/demos/[id]">["params"] }) {
  const user = await requireUser(ADMIN_ROLES);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [demo, teachers] = await Promise.all([getDemo(id), listTeachers()]);
  if (!demo || !canAccessBranch(user, demo.studentBranchId)) notFound();

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/admin/demos" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Demo classes
      </Link>
      <PageHeader title={`Demo for ${demo.studentName}`} description={`${demo.courseName} · ${demo.mode === "online" ? "Online" : "Offline"}`} />
      <Card className="p-5 sm:p-6">
        <DemoForm
          demo={{
            id: demo.id,
            mode: demo.mode,
            ...istParts(demo.scheduledAt),
            teacherId: demo.teacherId,
            meetLink: demo.meetLink,
            feedback: demo.feedback,
          }}
          teachers={teachers.map((t) => ({ id: t.id, name: t.name }))}
        />
      </Card>
    </div>
  );
}
