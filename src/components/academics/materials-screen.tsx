import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ExternalLink, FileText } from "lucide-react";
import type { CurrentUser } from "@/lib/auth";
import { canManageMaterial, getMaterial, listCourses, listMaterials, listStaffBatches, staffScope } from "@/lib/queries";
import { formatDateTime } from "@/lib/format";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";
import { uuid } from "@/lib/validation";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { batchLabel, type SearchParams } from "./helpers";
import { DeleteMaterialForm, MaterialForm } from "./material-forms";

type Base = "/teacher" | "/admin";

// The courses and batches this person can post to.
async function formTargets(user: CurrentUser) {
  const batches = await listStaffBatches(user);
  const courses =
    user.role === "super_admin"
      ? (await listCourses()).filter((c) => c.isActive).map((c) => ({ id: c.id, name: c.name }))
      : [...new Map(batches.map((b) => [b.courseId, { id: b.courseId, name: b.courseName }])).values()];
  return { courses, batches: batches.map((b) => ({ id: b.id, label: batchLabel(b) })) };
}

export function MaterialLinks({ fileUrl, linkUrl }: { fileUrl: string | null; linkUrl: string | null }) {
  const link = "inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700";
  return (
    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
      {fileUrl ? (
        <a href={fileUrl} target="_blank" rel="noreferrer" className={link}>
          <FileText className="size-3.5" aria-hidden /> Open file
        </a>
      ) : null}
      {linkUrl ? (
        <a href={linkUrl} target="_blank" rel="noreferrer" className={link}>
          <ExternalLink className="size-3.5" aria-hidden /> Open link
        </a>
      ) : null}
    </div>
  );
}

export function MaterialTarget({ batchName, courseName }: { batchName: string | null; courseName: string | null }) {
  return batchName ? <Badge tone="indigo">{batchName}</Badge> : <Badge>{courseName ? `All of ${courseName}` : "No course"}</Badge>;
}

// The study material list with its Add form, for teachers and admins.
export async function MaterialsScreen({ user, base, sp }: { user: CurrentUser; base: Base; sp: SearchParams }) {
  const page = parsePage(sp.page);
  const [scope, targets] = await Promise.all([staffScope(user), formTargets(user)]);
  const { rows, total } = await listMaterials(scope, page);
  const canPost = targets.courses.length > 0 || targets.batches.length > 0;

  // The same rule as canManageMaterial, without a lookup for every row.
  const ownBatches = new Set(targets.batches.map((b) => b.id));
  const canEdit = (m: (typeof rows)[number]) =>
    user.role === "super_admin" || (m.batchId ? ownBatches.has(m.batchId) : m.uploadedBy === user.id);

  return (
    <>
      <PageHeader
        title="Study material"
        description="Add a file or a link for a course or a batch. Students see only what belongs to their own batches and courses."
      />
      {canPost ? (
        <Card className="mb-6">
          <details>
            <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-indigo-600 hover:text-indigo-700">Add study material</summary>
            <MaterialForm courses={targets.courses} batches={targets.batches} />
          </details>
        </Card>
      ) : null}

      <Card>
        {rows.length ? (
          <ul className="divide-y divide-slate-100">
            {rows.map((m) => (
              <li key={m.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-slate-900">{m.title}</p>
                    <MaterialTarget batchName={m.batchName} courseName={m.courseName} />
                  </div>
                  {m.description ? <p className="mt-0.5 text-sm whitespace-pre-line text-slate-600">{m.description}</p> : null}
                  <MaterialLinks fileUrl={m.fileUrl} linkUrl={m.linkUrl} />
                  <p className="mt-1 text-xs text-slate-400">
                    {m.uploaderName ? `Added by ${m.uploaderName} · ` : ""}{formatDateTime(m.createdAt)}
                  </p>
                </div>
                {canEdit(m) ? <LinkButton href={`${base}/materials/${m.id}`} variant="secondary" size="sm">Edit</LinkButton> : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No study material yet">{canPost ? "Add the first item above." : "No batches are assigned to you yet."}</EmptyState>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(n) => `${base}/materials?page=${n}`} />
      </Card>
    </>
  );
}

export async function MaterialScreen({ user, base, materialId }: { user: CurrentUser; base: Base; materialId: string }) {
  if (!uuid.safeParse(materialId).success) notFound();
  const material = await getMaterial(materialId);
  if (!material || !(await canManageMaterial(user, material))) notFound();
  const targets = await formTargets(user);

  // The saved course or batch stays selectable even if it has since been closed.
  const courses = material.courseId && !targets.courses.some((c) => c.id === material.courseId)
    ? [...targets.courses, { id: material.courseId, name: material.courseName ?? "Current course" }]
    : targets.courses;

  return (
    <>
      <Link href={`${base}/materials`} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" /> Study material
      </Link>
      <PageHeader title={material.title} description={`Added ${formatDateTime(material.createdAt)}`} />
      <Card>
        <CardHeader title="Details" />
        <MaterialForm
          material={{
            id: material.id,
            target: material.batchId ? `batch:${material.batchId}` : material.courseId ? `course:${material.courseId}` : "",
            title: material.title,
            description: material.description ?? "",
            linkUrl: material.linkUrl ?? "",
            fileUrl: material.fileUrl,
          }}
          courses={courses}
          batches={targets.batches}
        />
      </Card>
      <Card className="mt-6 p-5">
        <DeleteMaterialForm materialId={material.id} title={material.title} />
      </Card>
    </>
  );
}
