import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getIdCard } from "@/lib/domain/id-card";
import { requireOnboardedStudent } from "@/lib/domain/student";
import { IdCard } from "@/components/documents/id-card";
import { LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "My ID card" };

export default function StudentIdCardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MyCard />
    </Suspense>
  );
}

async function MyCard() {
  const { student } = await requireOnboardedStudent();
  const card = await getIdCard(student.id);

  return (
    <>
      <PageHeader
        title="My ID card"
        description={card ? "Show this card at the centre. The QR code on the back confirms it is genuine." : undefined}
        actions={card ? <LinkButton href={`/id-card/${student.id}`}>Open printable card</LinkButton> : null}
      />
      {card && !card.photoUrl ? (
        <p role="status" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Your card has no photo yet. Add one on{" "}
          <Link href="/student/profile" className="font-medium underline">My Profile</Link>.
        </p>
      ) : null}
      {card ? (
        <IdCard card={card} />
      ) : (
        <Card>
          <EmptyState title="No ID card to show">
            ID cards are for students with an active admission. Please contact the centre if yours has been approved.
          </EmptyState>
        </Card>
      )}
    </>
  );
}
