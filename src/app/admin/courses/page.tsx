import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { branchScope } from "@/lib/access";
import { ADMIN_ROLES, requireUser } from "@/lib/auth";
import { listCourseFeePlans, listCourses } from "@/lib/queries";
import { formatINR } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { CourseForm } from "./forms";
import { planSummary } from "./plan-summary";
import { CatalogTabs } from "./tabs";

export const metadata: Metadata = { title: "Courses & batches" };

export default function CoursesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Courses />
    </Suspense>
  );
}

async function Courses() {
  const user = await requireUser(ADMIN_ROLES);
  const canEdit = user.role === "super_admin";
  const [courses, plans] = await Promise.all([listCourses({ branchId: branchScope(user) }), listCourseFeePlans()]);

  return (
    <>
      <PageHeader title="Courses & batches" description="Courses, their subjects and fee plans, and the batches students join." />
      <CatalogTabs active="courses" />

      {courses.length ? (
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {courses.map((c) => {
            const coursePlans = plans.filter((p) => p.courseId === c.id && p.isActive);
            return (
              <Card key={c.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 font-semibold text-slate-900">
                    <Link href={`/admin/courses/${c.id}`} className="hover:text-indigo-600">{c.name}</Link>
                  </h2>
                  <div className="flex shrink-0 gap-1">
                    {c.isActive ? null : <Badge tone="amber">Inactive</Badge>}
                    {c.code ? <Badge tone="indigo">{c.code}</Badge> : null}
                  </div>
                </div>
                <p className="mt-1 text-sm text-slate-500">
                  {c.durationMonths ? `${c.durationMonths} months · ` : ""}
                  {formatINR(c.totalFee)} ·{" "}
                  <Link href={`/admin/courses/batches?course=${c.id}&show=all`} className="hover:text-indigo-600">
                    {c.batchCount} {c.batchCount === 1 ? "batch" : "batches"}
                  </Link>
                </p>
                {c.description ? <p className="mt-3 line-clamp-3 whitespace-pre-line text-sm text-slate-600">{c.description}</p> : null}
                {c.subjects ? <p className="mt-3 text-sm text-slate-600"><span className="font-medium text-slate-700">Subjects:</span> {c.subjects}</p> : null}
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Fee plans</p>
                  <ul className="mt-2 space-y-1 text-sm">
                    {coursePlans.length ? (
                      coursePlans.map((p) => (
                        <li key={p.id} className="flex justify-between gap-2">
                          <span className="text-slate-700">{p.name} <span className="text-slate-400">({planSummary(p)})</span></span>
                          <span className="font-medium text-slate-900">{formatINR(p.totalAmount)}</span>
                        </li>
                      ))
                    ) : (
                      <li className="text-slate-400">No fee plans</li>
                    )}
                  </ul>
                </div>
                <Link href={`/admin/courses/${c.id}`} className="mt-4 text-sm font-medium text-indigo-600 hover:text-indigo-700">
                  {canEdit ? "Edit course" : "View course"}
                </Link>
              </Card>
            );
          })}
        </section>
      ) : (
        <Card><EmptyState title="No courses yet">Courses you add appear here and on the public home page.</EmptyState></Card>
      )}

      {canEdit ? (
        <Card className="mt-6">
          <details>
            <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-indigo-600 hover:text-indigo-700">Add a course</summary>
            <CourseForm />
          </details>
        </Card>
      ) : null}
    </>
  );
}
