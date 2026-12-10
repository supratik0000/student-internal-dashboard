import { Suspense } from "react";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { MaterialsScreen } from "@/components/academics/materials-screen";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Study material" };

export default function AdminMaterialsPage(props: PageProps<"/admin/materials">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Materials searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Materials({ searchParams }: { searchParams: PageProps<"/admin/materials">["searchParams"] }) {
  const user = await requireAdmin();
  return <MaterialsScreen user={user} base="/admin" sp={await searchParams} />;
}
