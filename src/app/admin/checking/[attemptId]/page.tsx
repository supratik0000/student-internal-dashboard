import { Suspense } from "react";
import type { Metadata } from "next";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { CheckerPaperView } from "@/components/checking/views";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Check paper" };

export default function AdminCheckPaperPage(props: PageProps<"/admin/checking/[attemptId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Paper params={props.params} />
    </Suspense>
  );
}

async function Paper({ params }: { params: PageProps<"/admin/checking/[attemptId]">["params"] }) {
  const user = await requireUser(ADMIN_ROLES);
  const { attemptId } = await params;
  return <CheckerPaperView user={user} attemptId={attemptId} base="/admin/checking" />;
}
