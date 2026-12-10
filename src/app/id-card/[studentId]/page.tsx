import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ADMIN_ROLES, requireUser, type Role } from "@/lib/auth";
import { canViewCard, getIdCard } from "@/lib/domain/id-card";
import { IdCard } from "@/components/documents/id-card";
import { PrintShell, PrintSkeleton } from "@/components/documents/print-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";

export const metadata: Metadata = { title: "ID card" };

export default function IdCardPage(props: PageProps<"/id-card/[studentId]">) {
  return (
    <Suspense fallback={<PrintSkeleton />}>
      <StudentCard params={props.params} />
    </Suspense>
  );
}

const BACK: Partial<Record<Role, { href: string; label: string }>> = {
  student: { href: "/student/id-card", label: "My ID card" },
  parent: { href: "/parent", label: "My children" },
};

async function StudentCard({ params }: { params: PageProps<"/id-card/[studentId]">["params"] }) {
  const user = await requireUser([...ADMIN_ROLES, "student", "parent"]);
  const { studentId } = await params;
  if (!z.uuid().safeParse(studentId).success) notFound();
  if (!(await canViewCard(user, studentId))) notFound();

  const card = await getIdCard(studentId);
  const back = BACK[user.role] ?? { href: "/admin/id-cards", label: "ID Cards" };

  return (
    <PrintShell
      backHref={back.href}
      backLabel={back.label}
      hint={card ? "In the print window, keep the scale at 100% so the card comes out at the standard size." : undefined}
    >
      {card ? (
        <IdCard card={card} />
      ) : (
        <Card className="mx-auto max-w-[210mm]">
          <EmptyState title="No ID card for this student">
            ID cards are for students with an active admission, and the centre needs a current academic session.
          </EmptyState>
        </Card>
      )}
    </PrintShell>
  );
}
