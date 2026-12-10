import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { TestScreen } from "@/components/academics/tests-screen";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Test" };

export default function TeacherTestPage(props: PageProps<"/teacher/tests/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Test params={props.params} />
    </Suspense>
  );
}

async function Test({ params }: { params: PageProps<"/teacher/tests/[id]">["params"] }) {
  const user = await requireUser(["teacher"]);
  const { id } = await params;
  return <TestScreen user={user} base="/teacher" testId={id} />;
}
