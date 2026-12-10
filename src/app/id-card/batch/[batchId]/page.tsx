import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { branchScope, canAccessBranch } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { getCardBatch, listBatchCards } from "@/lib/domain/id-card";
import { IdCard } from "@/components/documents/id-card";
import { PrintShell, PrintSkeleton } from "@/components/documents/print-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Batch ID cards" };

export default function BatchIdCardsPage(props: PageProps<"/id-card/batch/[batchId]">) {
  return (
    <Suspense fallback={<PrintSkeleton />}>
      <BatchCards params={props.params} />
    </Suspense>
  );
}

async function BatchCards({ params }: { params: PageProps<"/id-card/batch/[batchId]">["params"] }) {
  const user = await requireAdmin();
  const { batchId } = await params;
  if (!z.uuid().safeParse(batchId).success) notFound();

  const batch = await getCardBatch(batchId);
  if (!batch || !canAccessBranch(user, batch.branchId)) notFound();
  const cards = await listBatchCards(batchId, branchScope(user));

  return (
    <PrintShell
      backHref={`/admin/id-cards?batch=${batchId}`}
      backLabel="ID Cards"
      margin="8mm"
      hint={`${batch.name}: ${cards.length} ${cards.length === 1 ? "card" : "cards"}, 5 to a sheet of A4. In the print window, keep the scale at 100% so each card comes out at the standard size.`}
    >
      {cards.length ? (
        <div className="space-y-[2mm]">
          {cards.map((card) => (
            <IdCard key={card.studentId} card={card} />
          ))}
        </div>
      ) : (
        <Card className="mx-auto max-w-[210mm]">
          <EmptyState title="No cards to print for this batch">
            ID cards are for students with an active admission, and the centre needs a current academic session.
          </EmptyState>
        </Card>
      )}
    </PrintShell>
  );
}
