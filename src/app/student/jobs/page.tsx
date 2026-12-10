import { Suspense } from "react";
import type { Metadata } from "next";
import { CheckCircle2, ExternalLink } from "lucide-react";
import { countNoticesByView, interestedNoticeIds, listPlacedStudents, listStudentNotices, takesInterest, type NoticeView } from "@/lib/data/jobs";
import { setJobInterest } from "../actions";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { requireOnboardedStudent } from "@/lib/domain/student";
import { Card } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { TabLinks } from "@/components/ui/tabs";

export const metadata: Metadata = { title: "Jobs & placements" };

const GROUPS: Array<{ key: string; label: string; views: Array<{ key: NoticeView; label: string; empty: string }> }> = [
  {
    key: "company",
    label: "Company jobs",
    views: [
      { key: "company-upcoming", label: "Upcoming", empty: "No upcoming company notices right now" },
      { key: "company-live", label: "Live", empty: "No live company notices right now" },
    ],
  },
  {
    key: "govt",
    label: "Government jobs",
    views: [
      { key: "govt-upcoming", label: "Upcoming", empty: "No upcoming government jobs right now" },
      { key: "govt-running", label: "Running", empty: "No government jobs open for applications right now" },
      { key: "govt-admit-card", label: "Admit card", empty: "No admit cards to show right now" },
      { key: "govt-exam", label: "Exam", empty: "No exam dates to show right now" },
      { key: "govt-result", label: "Result", empty: "No results to show right now" },
    ],
  },
];

const VIEWS = GROUPS.flatMap((g) => g.views);

export default function JobsPage(props: PageProps<"/student/jobs">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Jobs searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Jobs({ searchParams }: { searchParams: PageProps<"/student/jobs">["searchParams"] }) {
  const { student } = await requireOnboardedStudent();
  const sp = await searchParams;
  // Anyone can sign up as a student, so names and packages stay with admitted students.
  const admitted = student.status === "active" || student.status === "completed";
  const counts = await countNoticesByView();
  const page = parsePage(sp.page);

  const firstFilled = (views: typeof VIEWS) => (views.find((v) => counts[v.key]) ?? views[0]).key;
  const view = sp.view === "placed" && admitted ? "placed" : (VIEWS.find((v) => v.key === sp.view)?.key ?? firstFilled(VIEWS));
  const group = GROUPS.find((g) => g.views.some((v) => v.key === view));

  return (
    <>
      <PageHeader title="Jobs & placements" description="Openings shared by the centre's placement cell." />
      <TabLinks
        active={group?.key ?? "placed"}
        tabs={[
          ...GROUPS.map((g) => ({ key: g.key, label: g.label, href: `/student/jobs?view=${firstFilled(g.views)}` })),
          ...(admitted ? [{ key: "placed", label: "Placed students", href: "/student/jobs?view=placed" }] : []),
        ]}
      />
      {group ? (
        <TabLinks
          active={view}
          tabs={group.views.map((v) => ({ key: v.key, label: `${v.label} (${counts[v.key]})`, href: `/student/jobs?view=${v.key}` }))}
        />
      ) : null}

      {view === "placed" ? (
        <PlacedStudents page={page} />
      ) : (
        <Notices
          view={view}
          page={page}
          studentId={admitted ? student.id : null}
          total={counts[view]}
          empty={VIEWS.find((v) => v.key === view)?.empty ?? "Nothing right now"}
        />
      )}

      {!admitted ? <p className="mt-4 text-sm text-slate-500">Placed students are shown to students once they are admitted.</p> : null}
    </>
  );
}

function DateItem({ label, date }: { label: string; date: string | null }) {
  if (!date) return null;
  return <span>{label}: <b className="text-slate-700">{formatDate(date)}</b></span>;
}

const linkClass = "inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700";

// Admitted students can tell the centre they want to apply for a company opening.
function InterestButton({ noticeId, interested }: { noticeId: string; interested: boolean }) {
  return (
    <form action={setJobInterest} className="mt-3 flex flex-wrap items-center gap-3">
      <input type="hidden" name="noticeId" value={noticeId} />
      <input type="hidden" name="interested" value={interested ? "no" : "yes"} />
      {interested ? (
        <>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
            <CheckCircle2 className="size-3.5" aria-hidden /> The centre knows you want to apply
          </span>
          <Button type="submit" variant="ghost" size="sm">Take back</Button>
        </>
      ) : (
        <>
          <Button type="submit" size="sm">I want to apply</Button>
          <span className="text-xs text-slate-500">The placement cell will help you apply.</span>
        </>
      )}
    </form>
  );
}

async function Notices({
  view,
  page,
  total,
  empty,
  studentId,
}: {
  view: NoticeView;
  page: number;
  total: number;
  empty: string;
  studentId: string | null;
}) {
  const rows = await listStudentNotices(view, page);
  const interested = studentId ? await interestedNoticeIds(studentId, rows.map((r) => r.id)) : new Set<string>();
  return (
    <Card>
      {rows.length ? (
        <ul className="divide-y divide-slate-100">
          {rows.map((j) => (
            <li key={j.id} className="px-5 py-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">{j.title}</p>
                  <p className="text-sm text-slate-500">{j.organisation}{j.location ? ` · ${j.location}` : ""}</p>
                </div>
                <StatusBadge status={j.status} />
              </div>
              {j.description ? <p className="mt-2 whitespace-pre-line break-words text-sm text-slate-600">{j.description}</p> : null}
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                <DateItem label="Last date" date={j.lastDate} />
                <DateItem label="Admit card" date={j.admitCardDate} />
                <DateItem label="Exam" date={j.examDate} />
                <DateItem label="Result" date={j.resultDate} />
              </div>
              {j.applyLink || j.admitCardLink ? (
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  {j.applyLink ? (
                    <a href={j.applyLink} target="_blank" rel="noreferrer" className={linkClass}>
                      {j.status === "live" ? "Apply now" : "Official website"} <ExternalLink className="size-3.5" />
                    </a>
                  ) : null}
                  {j.admitCardLink ? (
                    <a href={j.admitCardLink} target="_blank" rel="noreferrer" className={linkClass}>
                      Admit card <ExternalLink className="size-3.5" />
                    </a>
                  ) : null}
                </div>
              ) : j.status === "live" && !studentId ? (
                <p className="mt-2 text-xs text-slate-500">Ask the centre how to apply.</p>
              ) : null}
              {studentId && takesInterest(j) ? <InterestButton noticeId={j.id} interested={interested.has(j.id)} /> : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={empty} />
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(n) => `/student/jobs?view=${view}&page=${n}`} />
    </Card>
  );
}

async function PlacedStudents({ page }: { page: number }) {
  const { rows, total } = await listPlacedStudents(page);
  return (
    <Card>
      {rows.length ? (
        <ul className="grid gap-px overflow-hidden rounded-t-xl bg-slate-100 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((p) => (
            <li key={p.id} className="bg-white px-5 py-4">
              <p className="font-medium text-slate-900">{p.name}</p>
              <p className="text-sm text-slate-600">{p.jobRole ? `${p.jobRole} at ` : ""}{p.companyName}</p>
              <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                {p.packageLpa ? <Badge tone="emerald">{Number(p.packageLpa)} LPA</Badge> : null}
                {p.placedOn ? formatDate(p.placedOn) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No placements yet" />
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(n) => `/student/jobs?view=placed&page=${n}`} />
    </Card>
  );
}
