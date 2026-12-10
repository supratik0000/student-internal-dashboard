import { Suspense } from "react";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { TestsScreen } from "@/components/academics/tests-screen";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Tests & marks" };

export default function AdminTestsPage(props: PageProps<"/admin/tests">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Tests searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Tests({ searchParams }: { searchParams: PageProps<"/admin/tests">["searchParams"] }) {
  const user = await requireAdmin();
  return <TestsScreen user={user} base="/admin" sp={await searchParams} />;
}
