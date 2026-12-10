import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { canAccessBranch } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { AdmissionForm } from "@/components/documents/admission-form";
import { PrintShell, PrintSkeleton } from "@/components/documents/print-shell";
import { getAdmissionForm } from "@/lib/data/admission-form";

export const metadata: Metadata = { title: "Admission form" };

export default function FilledAdmissionFormPage(props: PageProps<"/admission-form/[studentId]">) {
  return (
    <Suspense fallback={<PrintSkeleton />}>
      <FilledForm params={props.params} />
    </Suspense>
  );
}

async function FilledForm({ params }: { params: PageProps<"/admission-form/[studentId]">["params"] }) {
  const user = await requireAdmin();
  const { studentId } = await params;
  if (!z.uuid().safeParse(studentId).success) notFound();

  const form = await getAdmissionForm(studentId);
  if (!form?.student || !canAccessBranch(user, form.student.branchId)) notFound();

  return (
    <PrintShell backHref={`/admin/students/${studentId}`} backLabel="Student">
      <AdmissionForm form={form} />
    </PrintShell>
  );
}
