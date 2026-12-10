import { Suspense } from "react";
import type { Metadata } from "next";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { CheckerPaperList } from "@/components/checking/views";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Paper checking" };

export default function AdminCheckingPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Papers />
    </Suspense>
  );
}

async function Papers() {
  const user = await requireUser(ADMIN_ROLES);
  return <CheckerPaperList user={user} base="/admin/checking" />;
}
