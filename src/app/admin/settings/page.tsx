import { Suspense } from "react";
import type { Metadata } from "next";
import { canAccessBranch } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { getCentre, listBranches, listSessions } from "@/lib/queries";
import { formatDate, todayIST } from "@/lib/format";
import { deleteSession, removeCentreLogo, setBranchActive, setCurrentSession } from "./actions";
import { ActionButton } from "@/app/admin/courses/action-button";
import { logoSrc } from "@/components/shell/centre-brand";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { BranchForm, CentreForm, DemoSettingsForm, LogoForm, SessionForm } from "./forms";
import { DEFAULT_DEMO_SLOTS } from "@/lib/constants";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings />
    </Suspense>
  );
}

// The session after the last one, or the one running today, ready to save.
function nextSession(lastStartDate: string | undefined, today: string) {
  const todayYear = Number(today.slice(0, 4));
  const year = lastStartDate ? Number(lastStartDate.slice(0, 4)) + 1 : today.slice(5, 7) < "04" ? todayYear - 1 : todayYear;
  return { name: "", startDate: `${year}-04-01`, endDate: `${year + 1}-03-31` };
}

async function Settings() {
  const user = await requireUser(ADMIN_ROLES);
  const canEdit = user.role === "super_admin";
  const [centre, allBranches, sessions] = await Promise.all([getCentre(), listBranches(), listSessions()]);
  const branches = allBranches.filter((b) => canAccessBranch(user, b.id));
  const logo = logoSrc(centre?.logoUrl);

  const today = todayIST();
  const current = sessions.find((sess) => sess.isCurrent);
  const running = sessions.find((sess) => sess.startDate <= today && today <= sess.endDate);

  return (
    <>
      <PageHeader title="Settings" description="Centre details, branches, academic sessions and fee rules." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="self-start lg:col-span-2">
          <CardHeader title="Centre details" description="Shown in the app, on the public home page, and on receipts and ID cards." />
          <LogoForm logoSrc={logo} canEdit={canEdit} />
          {canEdit && centre?.logoUrl ? (
            <div className="border-b border-slate-100 px-5 py-3">
              <ActionButton action={removeCentreLogo} fields={{}} confirmText="Remove the logo?" variant="ghost">Remove logo</ActionButton>
            </div>
          ) : null}
          <CentreForm centre={centre} canEdit={canEdit} />
          <div className="border-t border-slate-100">
            <div className="px-5 pt-5">
              <h2 className="text-base font-semibold text-slate-900">Demo classes</h2>
              <p className="mt-0.5 text-sm text-slate-500">The times students can pick when they book a free demo class.</p>
            </div>
            <DemoSettingsForm
              slots={centre?.demoSlots.length ? centre.demoSlots : DEFAULT_DEMO_SLOTS}
              closedDays={centre?.demoClosedDays ?? []}
              seats={centre?.demoSeats ?? 5}
              canEdit={canEdit}
            />
          </div>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Academic sessions" description="April to March. The current session is used for new batches, student IDs and receipt numbers. ID cards run to the end of a student's session." />
            {running && !running.isCurrent ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 bg-amber-50 px-5 py-3">
                <p className="text-xs text-amber-800">Today falls in {running.name}, but {current ? `${current.name} is still current` : "no session is current"}.</p>
                {canEdit ? <ActionButton action={setCurrentSession} fields={{ id: running.id }}>Make {running.name} current</ActionButton> : null}
              </div>
            ) : null}
            {!running ? (
              <p className="border-b border-amber-100 bg-amber-50 px-5 py-3 text-xs text-amber-800">No session covers today&apos;s date. Add one below.</p>
            ) : null}
            {sessions.length ? (
              <ul className="divide-y divide-slate-100">
                {sessions.map((sess) => (
                  <li key={sess.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900">{sess.name}</p>
                        <p className="text-xs text-slate-500">{formatDate(sess.startDate)} – {formatDate(sess.endDate)}</p>
                      </div>
                      {sess.isCurrent ? (
                        <Badge tone="emerald">Current</Badge>
                      ) : canEdit ? (
                        <ActionButton action={setCurrentSession} fields={{ id: sess.id }} variant="ghost">Make current</ActionButton>
                      ) : null}
                    </div>
                    {canEdit ? (
                      <details className="-mx-5 mt-1">
                        <summary className="cursor-pointer px-5 py-1 text-xs font-medium text-indigo-600 hover:text-indigo-700">Edit</summary>
                        <SessionForm session={sess} />
                        <div className="flex justify-end px-5 pb-3">
                          <ActionButton
                            action={deleteSession}
                            fields={{ id: sess.id }}
                            confirmText={sess.isCurrent || sess.batchCount ? undefined : `Delete session ${sess.name}?`}
                            variant="danger"
                          >
                            Delete session
                          </ActionButton>
                        </div>
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No sessions yet" />
            )}
            {canEdit ? (
              <details className="border-t border-slate-100">
                <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-indigo-600 hover:text-indigo-700">Add session</summary>
                <SessionForm suggested={nextSession(sessions.at(-1)?.startDate, today)} />
              </details>
            ) : null}
          </Card>

          <Card>
            <CardHeader title="Branches" />
            {branches.length ? (
              <ul className="divide-y divide-slate-100">
                {branches.map((b) => (
                  <li key={b.id} className="px-5 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900">{b.name}</p>
                        <p className="break-words text-xs text-slate-500">{[b.address, b.phone, b.email].filter(Boolean).join(" · ") || "No contact details"}</p>
                      </div>
                      {b.isActive ? null : <Badge tone="amber">Inactive</Badge>}
                    </div>
                    {canEdit ? (
                      <details className="-mx-5 mt-1">
                        <summary className="cursor-pointer px-5 py-1 text-xs font-medium text-indigo-600 hover:text-indigo-700">Edit</summary>
                        <BranchForm branch={b} />
                        <div className="flex justify-end px-5 pb-3">
                          <ActionButton
                            action={setBranchActive}
                            fields={{ id: b.id, active: String(!b.isActive) }}
                            confirmText={b.isActive ? `Deactivate ${b.name}? It leaves the branch lists and the public home page. Students stay linked to it.` : undefined}
                            variant={b.isActive ? "danger" : "secondary"}
                          >
                            {b.isActive ? "Deactivate branch" : "Activate branch"}
                          </ActionButton>
                        </div>
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No branches" />
            )}
            {canEdit ? (
              <details className="border-t border-slate-100">
                <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-indigo-600 hover:text-indigo-700">Add branch</summary>
                <BranchForm />
              </details>
            ) : null}
          </Card>
        </div>
      </div>
    </>
  );
}
