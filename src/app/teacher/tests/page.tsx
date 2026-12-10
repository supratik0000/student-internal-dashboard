import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { TestsScreen } from "@/components/academics/tests-screen";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Tests & marks" };

export default function TeacherTestsPage(props: PageProps<"/teacher/tests">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Tests searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Tests({ searchParams }: { searchParams: PageProps<"/teacher/tests">["searchParams"] }) {
  const user = await requireUser(["teacher"]);
  return <TestsScreen user={user} base="/teacher" sp={await searchParams} />;
}
