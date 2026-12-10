import Link from "next/link";
import { formatDate, formatINR, todayIST } from "@/lib/format";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/misc";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";
import { EditDueButton } from "./edit-due-form";
import { DeleteDueButton, MarkPaidForm, MarkUnpaidButton, WaiveLateFeeButton } from "./fee-actions";

export type FeeRow = {
  id: string;
  title: string;
  amount: number;
  discount: number;
  lateFee: number;
  lateFeeWaived?: boolean;
  dueDate: string;
  status: "paid" | "unpaid";
  paidOn: string | null;
  receiptNo: string | null;
  studentId?: string;
  studentName?: string;
  phone?: string;
};

export function payable(d: Pick<FeeRow, "amount" | "discount" | "lateFee">) {
  return d.amount - d.discount + d.lateFee;
}

// `editable` shows the admin controls: mark paid or unpaid, edit, delete, waive a late fee.
export function FeeTable({
  rows,
  showStudent = false,
  editable = false,
}: {
  rows: FeeRow[];
  showStudent?: boolean;
  editable?: boolean;
}) {
  const today = todayIST();
  if (!rows.length) return <EmptyState title="No fees here" />;
  // With nothing paid these two columns are empty, and the admin controls need the room.
  const anyPaid = rows.some((d) => d.status === "paid");

  return (
    <Table>
      <thead>
        <tr>
          {showStudent ? <Th>Student</Th> : null}
          <Th>Fee</Th>
          <Th>Due date</Th>
          <Th className="text-right">Amount</Th>
          <Th>Status</Th>
          {anyPaid ? <Th>Paid on</Th> : null}
          {anyPaid ? <Th>Receipt</Th> : null}
          {editable ? <Th className="text-right">Action</Th> : null}
        </tr>
      </thead>
      <TBody>
        {rows.map((d) => {
          const overdue = d.status === "unpaid" && d.dueDate < today;
          return (
            <Tr key={d.id}>
              {showStudent ? (
                <Td>
                  <Link href={`/admin/students/${d.studentId}`} className="font-medium text-slate-900 hover:text-indigo-600">
                    {d.studentName}
                  </Link>
                  <p className="text-xs text-slate-500">{d.phone}</p>
                </Td>
              ) : null}
              <Td className="font-medium text-slate-900">
                {d.title}
                {d.discount ? <p className="text-xs font-normal text-emerald-700">Discount {formatINR(d.discount)}</p> : null}
                {d.lateFee ? (
                  <div className="flex items-center gap-1 text-xs font-normal text-red-600">
                    Late fee {formatINR(d.lateFee)}
                    {editable && d.status === "unpaid" && !d.receiptNo ? <WaiveLateFeeButton dueId={d.id} /> : null}
                  </div>
                ) : d.lateFeeWaived ? (
                  <p className="text-xs font-normal text-slate-500">Late fee waived</p>
                ) : null}
              </Td>
              <Td className={overdue ? "text-red-600" : undefined}>{formatDate(d.dueDate)}</Td>
              <Td className="text-right font-medium">{formatINR(payable(d))}</Td>
              <Td><StatusBadge status={overdue ? "overdue" : d.status} /></Td>
              {anyPaid ? <Td>{formatDate(d.paidOn)}</Td> : null}
              {anyPaid ? (
                <Td className="whitespace-nowrap font-mono text-xs">
                  {d.status === "paid" && d.receiptNo ? (
                    <Link href={`/receipt/${d.id}`} prefetch={false} className="text-indigo-600 hover:text-indigo-700 hover:underline">
                      {d.receiptNo}
                    </Link>
                  ) : (
                    "—"
                  )}
                </Td>
              ) : null}
              {editable ? (
                <Td className="text-right">
                  {d.status === "unpaid" ? (
                    <div className="space-y-1">
                      <MarkPaidForm dueId={d.id} today={today} />
                      <div className="flex items-center justify-end gap-1">
                        <EditDueButton
                          due={{ id: d.id, title: d.title, amount: d.amount, discount: d.discount, lateFee: d.lateFee, dueDate: d.dueDate }}
                        />
                        {/* A due that was paid once keeps its receipt number, so it can't be deleted. */}
                        {d.receiptNo ? null : <DeleteDueButton dueId={d.id} />}
                      </div>
                    </div>
                  ) : (
                    <MarkUnpaidButton dueId={d.id} />
                  )}
                </Td>
              ) : null}
            </Tr>
          );
        })}
      </TBody>
    </Table>
  );
}
