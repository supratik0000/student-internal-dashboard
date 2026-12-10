import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { z } from "zod";
import { branchScope } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { countBatches, countCourseRecords, getCourse, listCourseFeePlans, listSubjects } from "@/lib/queries";
import { formatINR } from "@/lib/format";
import { ActionButton } from "@/components/ui/action-button";
import { deleteCourse, setCourseActive, setFeePlanActive } from "../actions";
import { AddSubjectForm, CourseForm, FeePlanForm, SubjectRow } from "../forms";
import { planSummary } from "../plan-summary";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DescriptionList, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Course" };

export default function CourseDetailPage(props: PageProps<"/admin/courses/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CourseDetail params={props.params} />
    </Suspense>
  );
}

async function CourseDetail({ params }: { params: PageProps<"/admin/courses/[id]">["params"] }) {
  const user = await requireUser(ADMIN_ROLES);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [course, subjects, plans, records, batchCount] = await Promise.all([
    getCourse(id),
    listSubjects(id),
    listCourseFeePlans(id),
    countCourseRecords(id),
    countBatches({ courseId: id, branchId: branchScope(user) }),
  ]);
  if (!course) notFound();
  const canEdit = user.role === "super_admin";

  return (
    <>
      <Link href="/admin/courses" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Courses
      </Link>
      <PageHeader
        title={course.name}
        description={course.isActive ? undefined : "Inactive: hidden from the public home page and sign-up."}
        actions={
          <>
            {course.isActive ? null : <Badge tone="amber">Inactive</Badge>}
            <LinkButton href={`/admin/courses/batches?course=${course.id}&show=all`} variant="secondary" size="sm">
              {batchCount} {batchCount === 1 ? "batch" : "batches"}
            </LinkButton>
            {canEdit ? (
              <ActionButton
                action={setCourseActive}
                fields={{ id: course.id, active: String(!course.isActive) }}
                confirmText={course.isActive ? "Hide this course from the public home page and sign-up? Open batches keep running. Close a batch to stop new enrollments in it." : undefined}
              >
                {course.isActive ? "Deactivate" : "Activate"}
              </ActionButton>
            ) : null}
            {canEdit ? (
              <ActionButton
                action={deleteCourse}
                fields={{ id: course.id }}
                confirmText={records ? undefined : `Delete ${course.name} with its subjects and fee plans? This can't be undone.`}
                variant="danger"
              >
                Delete
              </ActionButton>
            ) : null}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Course details" />
            {canEdit ? (
              <CourseForm course={course} />
            ) : (
              <div className="p-5">
                <DescriptionList
                  items={[
                    ["Short code", course.code],
                    ["Duration", course.durationMonths ? `${course.durationMonths} months` : null],
                    ["Full fee", formatINR(course.totalFee)],
                    ["Description", course.description],
                  ]}
                />
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Fee plans" description="Retired plans stay here but leave the enrollment lists." />
            {plans.length ? (
              <ul className="divide-y divide-slate-100">
                {plans.map((p) => (
                  <li key={p.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900">
                          {p.name} {p.isActive ? null : <Badge tone="amber">Retired</Badge>}
                        </p>
                        <p className="text-xs text-slate-500">{planSummary(p)} · {formatINR(p.totalAmount)}</p>
                      </div>
                      {canEdit ? (
                        <ActionButton
                          action={setFeePlanActive}
                          fields={{ id: p.id, active: String(!p.isActive) }}
                          confirmText={p.isActive ? `Retire ${p.name}? Students already on it keep their dues.` : undefined}
                        >
                          {p.isActive ? "Retire" : "Bring back"}
                        </ActionButton>
                      ) : null}
                    </div>
                    {canEdit ? (
                      <details className="-mx-5 mt-1">
                        <summary className="cursor-pointer px-5 py-1 text-xs font-medium text-indigo-600 hover:text-indigo-700">Edit plan</summary>
                        <FeePlanForm courseId={course.id} plan={p} />
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No fee plans yet">Students on this course can be enrolled without a plan and given dues by hand.</EmptyState>
            )}
            {canEdit ? (
              <details className="border-t border-slate-100">
                <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-indigo-600 hover:text-indigo-700">Add a fee plan</summary>
                <FeePlanForm courseId={course.id} />
              </details>
            ) : null}
          </Card>
        </div>

        <Card className="self-start">
          <CardHeader title="Subjects" />
          {subjects.length ? (
            canEdit ? (
              <ul className="divide-y divide-slate-100">
                {subjects.map((sub) => <SubjectRow key={sub.id} subject={sub} />)}
              </ul>
            ) : (
              <ul className="divide-y divide-slate-100">
                {subjects.map((sub) => <li key={sub.id} className="px-5 py-3 text-sm text-slate-700">{sub.name}</li>)}
              </ul>
            )
          ) : (
            <EmptyState title="No subjects yet" />
          )}
          {canEdit ? <AddSubjectForm courseId={course.id} /> : null}
        </Card>
      </div>
    </>
  );
}
