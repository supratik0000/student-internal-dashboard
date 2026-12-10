import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { canAccessBranch } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { getPlacement } from "@/lib/data/jobs";
import { uuid } from "@/lib/validation";
import { PlacementForm } from "../../forms";
import { Card } from "@/components/ui/card";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Edit placement" };

export default function EditPlacementPage(props: PageProps<"/admin/placements/placed/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditPlacement params={props.params} />
    </Suspense>
  );
}

async function EditPlacement({ params }: { params: PageProps<"/admin/placements/placed/[id]">["params"] }) {
  const user = await requireAdmin();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();

  const placement = await getPlacement(id);
  if (!placement || !canAccessBranch(user, placement.branchId)) notFound();

  return (
    <>
      <Link href="/admin/placements" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Placed students
      </Link>
      <PageHeader title="Edit placement" description={`${placement.name} at ${placement.companyName}`} />
      <Card className="max-w-3xl">
        <PlacementForm
          placement={{
            id: placement.id,
            student: {
              id: placement.studentId,
              name: placement.name,
              phone: placement.phone,
              studentCode: placement.studentCode,
            },
            companyName: placement.companyName,
            jobRole: placement.jobRole ?? "",
            packageLpa: placement.packageLpa ? String(Number(placement.packageLpa)) : "",
            placedOn: placement.placedOn ?? "",
          }}
        />
      </Card>
    </>
  );
}
