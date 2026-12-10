import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { CheckerPaperView } from "@/components/checking/views";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Check paper" };

export default function TeacherCheckPaperPage(props: PageProps<"/teacher/checking/[attemptId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Paper params={props.params} />
    </Suspense>
  );
}

async function Paper({ params }: { params: PageProps<"/teacher/checking/[attemptId]">["params"] }) {
  const user = await requireUser(["teacher"]);
  const { attemptId } = await params;
  return <CheckerPaperView user={user} attemptId={attemptId} base="/teacher/checking" />;
}
