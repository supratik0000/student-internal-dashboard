import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { CheckerPaperList } from "@/components/checking/views";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Paper checking" };

export default function TeacherCheckingPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Papers />
    </Suspense>
  );
}

async function Papers() {
  const user = await requireUser(["teacher"]);
  return <CheckerPaperList user={user} base="/teacher/checking" />;
}
