import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { branchScope } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { describeRun, jobStatus, type JobRun } from "@/lib/jobs";
import { countNotifications, listNotifications, type NotificationStatus } from "@/lib/notifications";
import { connectionStatus } from "@/lib/notifications/senders";
import { describeMessage, WHATSAPP_TEMPLATES, type MessagePayload } from "@/lib/notifications/templates";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";
import { TabLinks } from "@/components/ui/tabs";
import { RetryAllButton, RetryButton, RunNowButton } from "./buttons";

export const metadata: Metadata = { title: "Notifications" };

const TABS: Array<{ key: NotificationStatus; label: string }> = [
  { key: "queued", label: "Queued" },
  { key: "sent", label: "Sent" },
  { key: "failed", label: "Failed" },
];

const CHANNELS: Record<string, string> = { email: "Email", whatsapp: "WhatsApp" };

function pageHref(status: NotificationStatus, page: number) {
  const params = new URLSearchParams({ status });
  if (page > 1) params.set("page", String(page));
  return `/admin/notifications?${params}`;
}

export default function NotificationsPage(props: PageProps<"/admin/notifications">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Notifications searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Notifications({ searchParams }: { searchParams: PageProps<"/admin/notifications">["searchParams"] }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const scope = branchScope(admin);
  const status = TABS.find((t) => t.key === sp.status)?.key ?? "queued";
  const page = parsePage(sp.page);

  const [totals, rows] = await Promise.all([
    countNotifications(scope),
    listNotifications({ status, page, branchId: scope }),
  ]);

  // Retrying the last message on the last page leaves that page empty.
  if (!rows.length && totals[status]) redirect(pageHref(status, Math.ceil(totals[status] / PAGE_SIZE)));

  const connection = connectionStatus();

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Fee reminders, absence alerts and job notices sent by email and WhatsApp."
        actions={admin.role === "super_admin" ? <RunNowButton /> : null}
      />

      <div className="space-y-6">
        <ConnectionCard email={connection.email} whatsapp={connection.whatsapp} showTotals={admin.role === "super_admin"} />

        <div className="grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3">
          <StatCard label="Queued" value={totals.queued} tone="amber" hint="Waiting to go out" />
          <StatCard label="Sent" value={totals.sent} tone="emerald" />
          <StatCard label="Failed" value={totals.failed} tone="red" hint="Gave up after 3 tries" />
        </div>

        <div>
          <TabLinks
            tabs={TABS.map((t) => ({ ...t, label: `${t.label} (${totals[t.key]})`, href: pageHref(t.key, 1) }))}
            active={status}
          />
          <Card>
            {status === "failed" && totals.failed ? (
              <div className="flex justify-end border-b border-slate-100 px-4 py-3">
                <RetryAllButton />
              </div>
            ) : null}
            {rows.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>{status === "sent" ? "Sent" : "Queued"}</Th>
                    <Th>Channel</Th>
                    <Th>To</Th>
                    <Th>Message</Th>
                    {status === "sent" ? null : <Th>Last problem</Th>}
                    {status === "failed" ? <Th className="text-right">Retry</Th> : null}
                  </tr>
                </thead>
                <TBody>
                  {rows.map((row) => {
                    const payload = row.payload as MessagePayload;
                    return (
                      <Tr key={row.id}>
                        <Td className="whitespace-nowrap">{formatDateTime(row.sentAt ?? row.createdAt)}</Td>
                        <Td>{CHANNELS[row.channel] ?? row.channel}</Td>
                        <Td className="whitespace-nowrap">
                          <p>{payload.recipientName}</p>
                          <p className="text-xs text-slate-500">{row.toAddress}</p>
                        </Td>
                        <Td className="min-w-64">{describeMessage(row.template, payload)}</Td>
                        {status === "sent" ? null : (
                          <Td className="min-w-48 text-xs">
                            {row.error ? (
                              <>
                                <p className="text-red-700">{row.error}</p>
                                <p className="text-slate-500">Tried {payload.attempts ?? 1} of 3 times</p>
                              </>
                            ) : (
                              "—"
                            )}
                          </Td>
                        )}
                        {status === "failed" ? (
                          <Td>
                            <RetryButton id={row.id} />
                          </Td>
                        ) : null}
                      </Tr>
                    );
                  })}
                </TBody>
              </Table>
            ) : (
              <EmptyState title={`No ${status} messages`} />
            )}
            <Pagination page={page} pageSize={PAGE_SIZE} total={totals[status]} href={(n) => pageHref(status, n)} />
          </Card>
        </div>

        <details className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <summary className="cursor-pointer text-sm font-semibold text-slate-900">WhatsApp message wording</summary>
          <p className="mt-2 text-sm text-slate-500">
            WhatsApp only delivers wording that Meta has approved. Create these templates in your Meta account with exactly these names and words.
          </p>
          <dl className="mt-3 space-y-3">
            {WHATSAPP_TEMPLATES.map((t) => (
              <div key={t.name}>
                <dt className="text-sm font-medium text-slate-900">
                  {t.label}: <code className="text-xs text-indigo-700">{t.name}</code>
                </dt>
                <dd className="mt-0.5 text-sm text-slate-600">{t.wording}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </>
  );
}

function ConnectionCard({ email, whatsapp, showTotals }: { email: boolean; whatsapp: boolean; showTotals: boolean }) {
  const job = jobStatus();
  return (
    <Card>
      <CardHeader title="Connection status" description="Messages go out once an hour." />
      <div className="space-y-4 p-5">
        {email || whatsapp ? null : (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Sending is not connected yet, so nothing is going out. Messages wait in the queue until the email or WhatsApp settings are added to the .env file and the app is restarted.
          </p>
        )}
        <dl className="grid gap-4 sm:grid-cols-3">
          <ChannelStatus label="Email" connected={email} waiting="Email messages wait in the queue." />
          <ChannelStatus label="WhatsApp" connected={whatsapp} waiting="WhatsApp messages wait in the queue." />
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Hourly run</dt>
            <dd className="mt-1 text-sm text-slate-900">
              <HourlyRun started={job.started} lastRun={job.lastRun} showTotals={showTotals} />
            </dd>
          </div>
        </dl>
      </div>
    </Card>
  );
}

function ChannelStatus({ label, connected, waiting }: { label: string; connected: boolean; waiting: string }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 text-sm text-slate-600">
        <Badge tone={connected ? "emerald" : "amber"}>{connected ? "Connected" : "Not connected"}</Badge>
        {connected ? null : <p className="mt-1 text-xs text-slate-500">{waiting}</p>}
      </dd>
    </div>
  );
}

// A run covers every branch, so its totals are only shown to the main admin.
function HourlyRun({ started, lastRun, showTotals }: { started: boolean; lastRun: JobRun | null; showTotals: boolean }) {
  if (lastRun) {
    return (
      <>
        <span>Last run {formatDateTime(lastRun.finishedAt)}</span>
        {showTotals ? <span className="mt-1 block text-xs text-slate-500">{describeRun(lastRun)}</span> : null}
      </>
    );
  }
  if (started) return <span>Waiting for the first run since the app started.</span>;
  return <span>Not running. Restart the app to start it.</span>;
}
