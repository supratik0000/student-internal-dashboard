import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Camera } from "lucide-react";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { listMockTestsForAdmin, windowState } from "@/lib/data/mock-tests";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";
import { MockTestForm } from "./forms";
import { mockTargets } from "./targets";

export const metadata: Metadata = { title: "Mock tests" };

export default function MockTestsAdminPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MockTests />
    </Suspense>
  );
}

async function MockTests() {
  const user = await requireUser(ADMIN_ROLES);
  const canEdit = user.role === "super_admin";
  const [tests, targets] = await Promise.all([listMockTestsForAdmin(), canEdit ? mockTargets() : []]);

  return (
    <>
      <PageHeader title="Mock tests" description="Timed tests students take in the app: multiple choice, marked on the spot, or written, where students upload their answer sheets for checking." />
      {canEdit ? (
        <Card className="mb-6">
          <details>
            <summary className="cursor-pointer px-5 py-4 text-sm font-semibold text-indigo-600 hover:text-indigo-700">Create a mock test</summary>
            <MockTestForm targets={targets} />
          </details>
        </Card>
      ) : null}

      <Card>
        {tests.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Test</Th>
                <Th>For</Th>
                <Th className="text-right">Questions</Th>
                <Th>Time</Th>
                <Th>Status</Th>
                <Th className="text-right">Taken by</Th>
              </tr>
            </thead>
            <TBody>
              {tests.map((t) => {
                const state = windowState(t);
                return (
                  <Tr key={t.id}>
                    <Td className="min-w-52">
                      <Link href={`/admin/mock-tests/${t.id}`} className="font-semibold text-slate-900 hover:text-indigo-600">{t.title}</Link>
                      <span className="ml-2 inline-flex gap-1 align-middle">
                        <Badge tone={t.kind === "written" ? "violet" : "indigo"}>{t.kind === "written" ? "Written" : "MCQ"}</Badge>
                        {t.webcam ? (
                          <Badge tone="sky">
                            <Camera className="inline size-3" aria-label="Webcam" />
                          </Badge>
                        ) : null}
                      </span>
                      <p className="text-xs text-slate-500">
                        {t.opensAt ? `Opens ${formatDateTime(t.opensAt)}` : "Open when published"}
                        {t.closesAt ? ` · closes ${formatDateTime(t.closesAt)}` : ""}
                      </p>
                    </Td>
                    <Td className="text-sm">{t.batchName ?? t.courseName ?? "All students"}</Td>
                    <Td className="text-right">{t.questions}</Td>
                    <Td className="whitespace-nowrap">{t.durationMinutes} min</Td>
                    <Td>
                      {!t.isPublished ? (
                        <Badge>Draft</Badge>
                      ) : state === "closed" ? (
                        <Badge tone="slate">Closed</Badge>
                      ) : state === "upcoming" ? (
                        <Badge tone="amber">Published, opens later</Badge>
                      ) : (
                        <Badge tone="emerald">Open</Badge>
                      )}
                    </Td>
                    <Td className="text-right">
                      {t.attempts}
                      {t.toCheck ? <p className="text-xs font-medium text-sky-700">{t.toCheck} to check</p> : null}
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No mock tests yet">{canEdit ? "Create one above, then add questions." : "The main admin creates mock tests."}</EmptyState>
        )}
      </Card>
    </>
  );
}
