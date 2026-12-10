import { Suspense } from "react";
import type { Metadata } from "next";
import { branchScope } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { listBatchChoices, listBranches, listFeePlans } from "@/lib/queries";
import { titleCase, todayIST } from "@/lib/format";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";
import { NewStudentForm } from "./new-student-form";

export const metadata: Metadata = { title: "Add student" };

export default function NewStudentPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewStudent />
    </Suspense>
  );
}

async function NewStudent() {
  const user = await requireUser(ADMIN_ROLES);
  const [batches, plans, branches] = await Promise.all([listBatchChoices(branchScope(user)), listFeePlans(), listBranches()]);
  return (
    <>
      <PageHeader
        title="Add student"
        description="For walk-in admissions. Students can also sign up themselves from the website."
      />
      <NewStudentForm
        today={todayIST()}
        // A branch admin always adds to their own branch, so the form leaves the field out.
        branches={user.role === "branch_admin" ? [] : branches.filter((b) => b.isActive).map((b) => ({ id: b.id, name: b.name }))}
        batches={batches.map((b) => ({ id: b.id, label: `${b.name} (${b.courseName}) · ${titleCase(b.mode)}`, courseId: b.courseId, mode: b.mode }))}
        plans={plans.map((p) => ({ id: p.id, label: `${p.name} – ₹${p.totalAmount.toLocaleString("en-IN")}${p.instalmentCount > 1 ? ` in ${p.instalmentCount} parts` : ""}`, courseId: p.courseId }))}
      />
    </>
  );
}
