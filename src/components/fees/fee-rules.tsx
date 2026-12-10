import { formatINR } from "@/lib/format";
import { Card } from "@/components/ui/card";

type LateFee = { lateFeeAmount: number; lateFeeGraceDays: number };

export function lateFeeRule({ lateFeeAmount, lateFeeGraceDays }: LateFee) {
  const when = lateFeeGraceDays
    ? `more than ${lateFeeGraceDays} ${lateFeeGraceDays === 1 ? "day" : "days"} after its due date`
    : "after its due date";
  return `A late fee of ${formatINR(lateFeeAmount)} is added to a fee that is still unpaid ${when}.`;
}

// The centre's late fee rule and refund policy, for students and parents.
export function FeeRules({ centre, className }: { centre: (LateFee & { refundPolicy: string | null }) | null; className?: string }) {
  if (!centre?.lateFeeAmount && !centre?.refundPolicy) return null;
  return (
    <Card className={className}>
      <div className="p-5 text-sm text-slate-600">
        <h2 className="mb-2 font-semibold text-slate-900">Fee rules</h2>
        {centre.lateFeeAmount ? <p>{lateFeeRule(centre)}</p> : null}
        {centre.refundPolicy ? <p className="mt-2 whitespace-pre-line">{centre.refundPolicy}</p> : null}
      </div>
    </Card>
  );
}
