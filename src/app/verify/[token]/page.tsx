import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { ClockAlert, ShieldCheck, ShieldX } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { checkCard } from "@/lib/domain/id-card";
import { Card } from "@/components/ui/card";
import { DescriptionList, Skeleton } from "@/components/ui/misc";

// Public, because anyone can scan a card. Keep it out of search engines: it shows a student's name.
export const metadata: Metadata = { title: "Verify ID card", robots: { index: false, follow: false } };

export default function VerifyPage(props: PageProps<"/verify/[token]">) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-indigo-50 to-slate-50 px-4 py-10">
      <div className="w-full max-w-md">
        <Suspense fallback={<Skeleton className="h-72" />}>
          <Result params={props.params} />
        </Suspense>
      </div>
    </main>
  );
}

const results = {
  valid: {
    Icon: ShieldCheck,
    title: "Valid ID card",
    message: "This card is genuine and in date.",
    banner: "bg-emerald-50 text-emerald-800",
  },
  expired: {
    Icon: ClockAlert,
    title: "Expired ID card",
    message: "This card was genuine, but its session has ended.",
    banner: "bg-amber-50 text-amber-800",
  },
  invalid: {
    Icon: ShieldX,
    title: "Invalid ID card",
    message: "This card could not be confirmed. It may have been changed, or it is no longer in use.",
    banner: "bg-red-50 text-red-800",
  },
};

async function Result({ params }: { params: PageProps<"/verify/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  const check = await checkCard(token);
  const { Icon, title, message, banner } = results[check.state];

  return (
    <Card className="overflow-hidden">
      <div className={cn("flex items-center gap-3 px-5 py-4", banner)}>
        <Icon className="size-8 shrink-0" aria-hidden />
        <div>
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="text-sm">{message}</p>
        </div>
      </div>
      {check.state === "invalid" ? null : (
        <div className="p-5">
          <DescriptionList
            items={[
              ["Student name", check.name],
              ["Student ID", check.studentCode],
              ["Centre", check.centreName],
              ["Session", check.sessionName],
              ["Valid until", formatDate(check.validUntil)],
            ]}
          />
        </div>
      )}
    </Card>
  );
}
