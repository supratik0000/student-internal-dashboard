import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { MaterialsScreen } from "@/components/academics/materials-screen";
import { PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Study material" };

export default function TeacherMaterialsPage(props: PageProps<"/teacher/materials">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Materials searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Materials({ searchParams }: { searchParams: PageProps<"/teacher/materials">["searchParams"] }) {
  const user = await requireUser(["teacher"]);
  return <MaterialsScreen user={user} base="/teacher" sp={await searchParams} />;
}
