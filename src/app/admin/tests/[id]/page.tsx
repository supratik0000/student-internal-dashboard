import { Suspense } from "react";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { TestScreen } from "@/components/academics/tests-screen";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Test" };

export default function AdminTestPage(props: PageProps<"/admin/tests/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Test params={props.params} />
    </Suspense>
  );
}

async function Test({ params }: { params: PageProps<"/admin/tests/[id]">["params"] }) {
  const user = await requireAdmin();
  const { id } = await params;
  return <TestScreen user={user} base="/admin" testId={id} />;
}
