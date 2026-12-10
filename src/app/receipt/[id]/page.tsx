import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { canViewStudentFees } from "@/lib/domain/fees";
import { getCentre, getReceipt } from "@/lib/queries";
import { formatDate, formatINR } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { DescriptionList, PageSkeleton } from "@/components/ui/misc";
import { PrintButton } from "@/components/ui/print-button";
import { payable } from "@/components/fees/fee-table";

export const metadata: Metadata = { title: "Fee receipt" };

export default function ReceiptPage(props: PageProps<"/receipt/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Receipt params={props.params} />
    </Suspense>
  );
}

function Line({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? "flex justify-between gap-4 border-t border-slate-200 pt-3 text-base font-semibold text-slate-900" : "flex justify-between gap-4 text-sm text-slate-700"}>
      <dt>{label}</dt>
      <dd className="whitespace-nowrap">{value}</dd>
    </div>
  );
}

async function Receipt({ params }: { params: PageProps<"/receipt/[id]">["params"] }) {
  const user = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const receipt = await getReceipt(id);
  // Same answer for a missing receipt and one this user can't open, so ids can't be probed.
  if (!receipt || !(await canViewStudentFees(user, receipt.student))) notFound();
  const centre = await getCentre();

  const contact = [centre?.phone, centre?.email, centre?.website].filter(Boolean).join(" · ");
  const logo = centre?.logoUrl && /^(\/|https?:\/\/)/.test(centre.logoUrl) ? centre.logoUrl : null;
  const back =
    user.role === "student" ? "/student/fees" : user.role === "parent" ? "/parent" : `/admin/students/${receipt.student.id}`;

  return (
    <main className="mx-auto max-w-2xl px-4 py-6 print:max-w-none print:p-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={back} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
          <ChevronLeft className="size-4" /> Back
        </Link>
        <PrintButton />
      </div>

      <Card className="p-6 sm:p-8 print:rounded-none print:shadow-none print:ring-0">
        <header className="flex items-start gap-4 border-b border-slate-200 pb-5">
          {logo ? (
            <Image src={logo} alt="" width={64} height={64} unoptimized className="size-16 shrink-0 object-contain" />
          ) : null}
          <div className="min-w-0 text-sm text-slate-600">
            <h1 className="text-xl font-semibold text-slate-900">{centre?.name}</h1>
            {centre?.address ? <p className="mt-1 whitespace-pre-line">{centre.address}</p> : null}
            {contact ? <p className="mt-1 break-words">{contact}</p> : null}
            {centre?.gstNumber ? <p className="mt-1">GST number: {centre.gstNumber}</p> : null}
          </div>
        </header>

        <h2 className="mt-5 text-lg font-semibold text-slate-900">Fee receipt</h2>
        <div className="mt-4">
          <DescriptionList
            items={[
              ["Receipt number", <span key="no" className="font-mono">{receipt.receiptNo}</span>],
              ["Paid on", formatDate(receipt.paidOn)],
              ["Student", receipt.student.name],
              ["Student ID", receipt.student.code],
              ["Mobile", receipt.student.phone],
              ["Course", receipt.courseName],
              ["Batch", receipt.batchName],
              ["Branch", receipt.branchName],
            ]}
          />
        </div>

        <dl className="mt-6 space-y-2 border-t border-slate-200 pt-4">
          <Line label={receipt.title} value={formatINR(receipt.amount)} />
          {receipt.discount ? <Line label="Discount" value={`− ${formatINR(receipt.discount)}`} /> : null}
          {receipt.lateFee ? <Line label="Late fee" value={formatINR(receipt.lateFee)} /> : null}
          <Line label="Amount paid" value={formatINR(payable(receipt))} strong />
        </dl>
      </Card>
    </main>
  );
}
