import { Suspense } from "react";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { AdmissionForm } from "@/components/documents/admission-form";
import { PrintShell, PrintSkeleton } from "@/components/documents/print-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";
import { getAdmissionForm } from "@/lib/data/admission-form";

export const metadata: Metadata = { title: "Admission form" };

export default function BlankAdmissionFormPage() {
  return (
    <Suspense fallback={<PrintSkeleton />}>
      <BlankForm />
    </Suspense>
  );
}

async function BlankForm() {
  await requireAdmin();
  const form = await getAdmissionForm();

  return (
    <PrintShell backHref="/admin/id-cards" backLabel="ID Cards">
      {form ? (
        <AdmissionForm form={form} />
      ) : (
        <Card className="mx-auto max-w-[210mm]">
          <EmptyState title="No centre details saved">Add them in Settings, then come back to print the form.</EmptyState>
        </Card>
      )}
    </PrintShell>
  );
}
