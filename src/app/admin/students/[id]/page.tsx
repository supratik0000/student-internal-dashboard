import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { z } from "zod";
import { branchScope, canAccessBranch } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { getStudentDetail, listBatchChoices, listFeePlans } from "@/lib/queries";
import { parentsInOtherBranches } from "@/lib/domain/student";
import { formatDate, formatDateTime, formatINR, formatTime, titleCase, todayIST } from "@/lib/format";
import { confirmParent, removeFromBatch, removeParent, setClassMode } from "../actions";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { DescriptionList, EmptyState, PageSkeleton } from "@/components/ui/misc";
import { AccountActiveForm } from "@/components/account/account-active-form";
import { ResetPasswordForm } from "@/components/account/reset-password-form";
import { FeeTable, payable } from "@/components/fees/fee-table";
import { AddDueForm } from "@/components/fees/add-due-form";
import { EnrollForm } from "@/components/fees/enroll-form";
import { AddParentForm, DeleteStudentForm, EditParentForm, MoveBatchForm, StudentStatusActions, type StatusAction } from "./forms";

export const metadata: Metadata = { title: "Student" };

type Detail = NonNullable<Awaited<ReturnType<typeof getStudentDetail>>>;

export default function StudentDetailPage(props: PageProps<"/admin/students/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StudentDetail params={props.params} />
    </Suspense>
  );
}

const summaryLink = "cursor-pointer text-sm font-medium text-indigo-600 hover:text-indigo-700";

function statusActions(status: string, activeBatches: number, canRestore: boolean): StatusAction[] {
  const ended = status === "dropped" || status === "completed";
  const actions: StatusAction[] = [];
  if (status !== "active" && !ended && activeBatches) {
    actions.push({ status: "active", label: "Approve admission", variant: "primary" });
  }
  if (status === "active") {
    actions.push({
      status: "completed",
      label: "Mark course completed",
      confirmText: "Mark the course completed? The student leaves their batches and attendance lists.",
    });
  }
  if (ended && canRestore) actions.push({ status: "active", label: "Reactivate" });
  if (status !== "dropped") {
    actions.push({
      status: "dropped",
      label: "Mark dropped",
      variant: "danger",
      confirmText: "Mark this student as dropped? They leave their batches and attendance lists. You can reactivate them later.",
    });
  }
  return actions;
}

function ParentRow({ studentId, parent, locked }: { studentId: string; parent: Detail["parents"][number]; locked: boolean }) {
  return (
    <li className="space-y-2 px-5 py-3">
      <div>
        <p className="text-sm font-medium text-slate-900">
          {parent.name} <span className="font-normal text-slate-500">({parent.relation})</span>
        </p>
        <p className="text-xs break-all text-slate-500">
          {parent.phone}{parent.email ? ` · ${parent.email}` : ""}
        </p>
      </div>
      {parent.hasLogin || !parent.verified ? (
        <div className="flex flex-wrap gap-1">
          {parent.hasLogin ? <Badge tone={parent.loginActive ? "indigo" : "red"}>{parent.loginActive ? "Has login" : "Login disabled"}</Badge> : null}
          {parent.verified ? null : <Badge tone="amber">Waiting for confirmation</Badge>}
        </div>
      ) : null}

      {parent.verified ? null : (
        <div className="space-y-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
          <p>
            This mobile number already belongs to this parent
            {parent.otherChildren ? `, who is linked to ${parent.otherChildren}` : ""}. This family can&apos;t see the student until the link is confirmed. Check with them first.
          </p>
          {locked ? (
            <p className="font-medium">They have a child in another branch, so only a super admin can confirm this.</p>
          ) : (
            <form action={confirmParent}>
              <input type="hidden" name="studentId" value={studentId} />
              <input type="hidden" name="parentId" value={parent.id} />
              <Button type="submit" size="sm" variant="success">Confirm this parent</Button>
            </form>
          )}
        </div>
      )}

      {locked ? null : (
        <details>
          <summary className={summaryLink}>Edit parent</summary>
          <EditParentForm studentId={studentId} parent={parent} />
        </details>
      )}
      {parent.hasLogin && parent.userId && !locked ? (
        <details>
          <summary className={summaryLink}>Parent login</summary>
          <div className="mt-3 space-y-3">
            <ResetPasswordForm userId={parent.userId} />
            <AccountActiveForm userId={parent.userId} isActive={Boolean(parent.loginActive)} />
          </div>
        </details>
      ) : null}
      <ConfirmForm
        action={removeParent}
        confirmText={parent.hasLogin ? `Remove ${parent.name} from this student? Their login will no longer show this student.` : `Remove ${parent.name} from this student?`}
      >
        <input type="hidden" name="studentId" value={studentId} />
        <input type="hidden" name="parentId" value={parent.id} />
        <Button type="submit" size="sm" variant="danger">Remove parent</Button>
      </ConfirmForm>
    </li>
  );
}

async function StudentDetail({ params }: { params: PageProps<"/admin/students/[id]">["params"] }) {
  const user = await requireUser(ADMIN_ROLES);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [detail, batches, plans] = await Promise.all([getStudentDetail(id), listBatchChoices(branchScope(user)), listFeePlans()]);
  if (!detail || !canAccessBranch(user, detail.student.branchId)) notFound();
  const { student, enrollments, dues, parents, demos, attendance } = detail;
  const lockedParents = await parentsInOtherBranches(parents.map((p) => p.id), branchScope(user));
  const today = todayIST();

  const unpaid = dues.filter((d) => d.status === "unpaid");
  const paidTotal = dues.filter((d) => d.status === "paid").reduce((a, d) => a + payable(d), 0);
  const unpaidTotal = unpaid.reduce((a, d) => a + payable(d), 0);
  const isActive = student.status === "active";
  const ended = student.status === "dropped" || student.status === "completed";

  const activeBatches = enrollments.filter((e) => e.status === "active");
  const canRestore = enrollments.some((e) => e.status === student.status && e.batchActive);
  const otherBatches = batches
    .filter((b) => !activeBatches.some((e) => e.batchId === b.id))
    .map((b) => ({ ...b, label: `${b.name} (${b.courseName}) · ${titleCase(b.mode)}` }));
  const wrongMode = student.mode ? activeBatches.find((e) => e.mode !== student.mode) : undefined;
  const actions = statusActions(student.status, activeBatches.length, canRestore);

  return (
    <>
      <Link href="/admin/students" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Students
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          {student.photoUrl ? (
            <Image src={student.photoUrl} alt={`Photo of ${student.name}`} width={72} height={72} unoptimized className="size-18 shrink-0 rounded-xl object-cover ring-1 ring-slate-200" />
          ) : null}
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{student.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <StatusBadge status={student.status} />
              {student.mode ? <StatusBadge status={student.mode} /> : <Badge>Mode not chosen</Badge>}
              {student.isActive ? null : <Badge tone="red">Login disabled</Badge>}
              {student.studentCode ? <span className="font-mono text-xs">{student.studentCode}</span> : null}
              <span>· {student.phone}</span>
            </div>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap justify-end gap-2">
            <LinkButton href={`/admin/students/${student.id}/edit`} variant="secondary" size="sm">Edit details</LinkButton>
            {student.studentCode ? (
              <LinkButton href={`/id-card/${student.id}`} target="_blank" variant="secondary" size="sm">ID card</LinkButton>
            ) : null}
            <LinkButton href={`/admission-form/${student.id}`} target="_blank" variant="secondary" size="sm">Admission form</LinkButton>
          </div>
          {actions.length ? <StudentStatusActions studentId={student.id} actions={actions} /> : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3">
        <StatCard label="Fees paid" value={formatINR(paidTotal)} tone="emerald" />
        <StatCard label="Fees unpaid" value={formatINR(unpaidTotal)} tone={unpaidTotal ? "amber" : "slate"} hint={`${unpaid.length} dues`} />
        <StatCard
          label="Attendance"
          value={attendance.percent === null ? "—" : `${attendance.percent}%`}
          tone="indigo"
          hint={
            <>
              {attendance.total ? `${attendance.present} of ${attendance.total} classes` : "No classes marked yet"}
              {" · "}
              <Link href={`/admin/attendance/student/${student.id}`} className="font-medium text-indigo-600 hover:text-indigo-700">See day by day</Link>
            </>
          }
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card>
            <CardHeader
              title="Batches"
              description={
                isActive
                  ? undefined
                  : ended && !canRestore
                    ? "To bring this student back, enroll them in a batch."
                    : "Enroll the student in a batch to admit them."
              }
            />
            {wrongMode ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
                <p>
                  This student is set to {student.mode} classes, but {wrongMode.batchName} is an {wrongMode.mode} batch.
                </p>
                <form action={setClassMode}>
                  <input type="hidden" name="studentId" value={student.id} />
                  <input type="hidden" name="mode" value={wrongMode.mode} />
                  <Button type="submit" variant="secondary" size="sm">Change class mode to {wrongMode.mode}</Button>
                </form>
              </div>
            ) : null}
            {enrollments.length ? (
              <ul className="divide-y divide-slate-100">
                {enrollments.map((e) => (
                  <li key={e.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-slate-900">{e.batchName}</p>
                        <p className="text-xs text-slate-500">
                          {e.courseName} · {e.days.join(", ")} {e.startTime ? `· ${formatTime(e.startTime)}–${formatTime(e.endTime)}` : ""} · since {formatDate(e.enrolledOn)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={e.mode} />
                        <StatusBadge status={e.status} />
                        {e.batchActive ? null : <Badge>Batch closed</Badge>}
                        {dues.some((d) => d.enrollmentId === e.id && (d.status === "paid" || d.receiptNo)) ? null : (
                          <ConfirmForm
                            action={removeFromBatch}
                            confirmText={`Take this student out of ${e.batchName}? Its unpaid fee dues are removed too. Attendance stays.`}
                          >
                            <input type="hidden" name="studentId" value={student.id} />
                            <input type="hidden" name="enrollmentId" value={e.id} />
                            <Button type="submit" variant="ghost" size="sm">Remove</Button>
                          </ConfirmForm>
                        )}
                      </div>
                    </div>
                    {e.status === "active" && otherBatches.length ? (
                      <details className="mt-2">
                        <summary className={summaryLink}>Move to another batch</summary>
                        <MoveBatchForm studentId={student.id} enrollmentId={e.id} studentMode={student.mode} today={today} batches={otherBatches} />
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Not enrolled in any batch" />
            )}
            <details className="border-t border-slate-100">
              <summary className={`${summaryLink} px-5 py-3`}>Enroll in a batch</summary>
              <EnrollForm
                studentId={student.id}
                today={today}
                batches={otherBatches}
                plans={plans.map((p) => ({ id: p.id, label: `${p.name} – ${formatINR(p.totalAmount)}${p.instalmentCount > 1 ? ` in ${p.instalmentCount} parts` : ""}`, courseId: p.courseId, total: p.totalAmount }))}
              />
            </details>
          </Card>

          <Card>
            <CardHeader title="Fees" description="Paid at the centre. Mark each due as paid with the date it was received." />
            <FeeTable rows={dues} editable />
            <details className="border-t border-slate-100">
              <summary className={`${summaryLink} px-5 py-3`}>Add a fee due</summary>
              <AddDueForm studentId={student.id} today={today} />
            </details>
          </Card>

          <Card>
            <CardHeader title="Demo classes" />
            {demos.length ? (
              <ul className="divide-y divide-slate-100">
                {demos.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{d.courseName}</p>
                      <p className="text-xs text-slate-500">{formatDateTime(d.scheduledAt)} · {d.mode}{d.feedback ? ` · “${d.feedback}”` : ""}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={d.status} />
                      <LinkButton href={`/admin/demos/${d.id}`} variant="ghost" size="sm">Edit</LinkButton>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No demo classes" />
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Profile" action={<Link href={`/admin/students/${student.id}/edit`} className="text-sm font-medium text-indigo-600 hover:text-indigo-700">Edit</Link>} />
            <div className="p-5">
              <DescriptionList
                items={[
                  ["Email", student.email],
                  ["Date of birth", formatDate(student.dateOfBirth)],
                  ["Gender", student.gender],
                  ["College", student.college],
                  ["Qualification", student.qualification],
                  ["City", student.city],
                  ["Address", [student.address, student.pincode].filter(Boolean).join(" – ")],
                  ["Branch", student.branchName],
                  ["Course wanted", student.wantedCourseName],
                  ["Admission date", formatDate(student.admissionDate)],
                  ["Registered", formatDateTime(student.createdAt)],
                  [
                    "Resume",
                    student.resumeUrl ? (
                      <a key="resume" href={student.resumeUrl} target="_blank" rel="noreferrer" className="font-medium text-indigo-600 hover:text-indigo-700">Open resume</a>
                    ) : null,
                  ],
                ]}
              />
              {student.notes ? (
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Notes</p>
                  <p className="mt-1 text-sm whitespace-pre-line text-slate-900">{student.notes}</p>
                </div>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="Student login" description={`Logs in with ${student.phone}.`} />
            <div className="space-y-3 p-5">
              <ResetPasswordForm userId={student.userId} />
              <AccountActiveForm userId={student.userId} isActive={student.isActive} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Parents" />
            {parents.length ? (
              <ul className="divide-y divide-slate-100">
                {parents.map((p) => (
                  <ParentRow key={p.id} studentId={student.id} parent={p} locked={lockedParents.has(p.id)} />
                ))}
              </ul>
            ) : (
              <EmptyState title="No parent added" />
            )}
            <details className="border-t border-slate-100">
              <summary className={`${summaryLink} px-5 py-3`}>Add parent</summary>
              <AddParentForm studentId={student.id} />
            </details>
          </Card>

          <Card>
            <CardHeader title="Delete this record" description="For a duplicate or a student added by mistake. A student with payments, attendance or marks can't be deleted." />
            <div className="p-5">
              <DeleteStudentForm studentId={student.id} name={student.name} />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
