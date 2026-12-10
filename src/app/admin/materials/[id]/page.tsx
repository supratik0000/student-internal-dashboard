import { Suspense } from "react";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { MaterialScreen } from "@/components/academics/materials-screen";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Study material" };

export default function AdminMaterialPage(props: PageProps<"/admin/materials/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Material params={props.params} />
    </Suspense>
  );
}

async function Material({ params }: { params: PageProps<"/admin/materials/[id]">["params"] }) {
  const user = await requireAdmin();
  const { id } = await params;
  return <MaterialScreen user={user} base="/admin" materialId={id} />;
}
