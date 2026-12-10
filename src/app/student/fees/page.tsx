import { Suspense } from "react";
import type { Metadata } from "next";
import { requireOnboardedStudent } from "@/lib/domain/student";
import { getCentre, listDuesForStudent } from "@/lib/queries";
import { formatINR } from "@/lib/format";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";
import { FeeRules } from "@/components/fees/fee-rules";
import { FeeTable, payable } from "@/components/fees/fee-table";

export const metadata: Metadata = { title: "My fees" };

export default function StudentFeesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Fees />
    </Suspense>
  );
}

async function Fees() {
  const { student } = await requireOnboardedStudent();
  const [dues, centre] = await Promise.all([listDuesForStudent(student.id), getCentre()]);
  const paid = dues.filter((d) => d.status === "paid").reduce((a, d) => a + payable(d), 0);
  const unpaid = dues.filter((d) => d.status === "unpaid").reduce((a, d) => a + payable(d), 0);

  return (
    <>
      <PageHeader title="My fees" description="Pay at the centre. Once your payment is recorded, its receipt number appears here. Open it to view or print the receipt." />
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <StatCard label="Paid" value={formatINR(paid)} tone="emerald" />
        <StatCard label="Still to pay" value={formatINR(unpaid)} tone={unpaid ? "amber" : "slate"} />
      </div>
      <Card className="mt-6">
        <CardHeader title="Fee schedule" />
        <FeeTable rows={dues} />
      </Card>
      <FeeRules centre={centre} className="mt-6" />
    </>
  );
}
