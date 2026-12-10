import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { MaterialScreen } from "@/components/academics/materials-screen";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Study material" };

export default function TeacherMaterialPage(props: PageProps<"/teacher/materials/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Material params={props.params} />
    </Suspense>
  );
}

async function Material({ params }: { params: PageProps<"/teacher/materials/[id]">["params"] }) {
  const user = await requireUser(["teacher"]);
  const { id } = await params;
  return <MaterialScreen user={user} base="/teacher" materialId={id} />;
}
