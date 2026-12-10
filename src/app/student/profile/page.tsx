import { Suspense } from "react";
import type { Metadata } from "next";
import { requireOnboardedStudent, isEarlyStatus } from "@/lib/domain/student";
import { getStudentDetail, listCoursesForSignup } from "@/lib/queries";
import { formatDate, todayIST } from "@/lib/format";
import { chooseMode, removeMyParent } from "../actions";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { DescriptionList, PageHeader, PageSkeleton } from "@/components/ui/misc";
import { ProfileForm } from "../profile-form";
import { FilesForm } from "./files-form";

export const metadata: Metadata = { title: "My profile" };

export default function StudentProfilePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Profile />
    </Suspense>
  );
}

function ModeButton({ mode }: { mode: "offline" | "online" }) {
  return (
    <form action={chooseMode}>
      <input type="hidden" name="mode" value={mode} />
      <Button type="submit" variant="secondary" size="sm">Switch to {mode}</Button>
    </form>
  );
}

async function Profile() {
  // New students finish the sign-up steps first, so this page can't be a way around them.
  const { student: row } = await requireOnboardedStudent();
  const [detail, courses] = await Promise.all([getStudentDetail(row.id), listCoursesForSignup()]);
  if (!detail) return null;
  const { student, parents } = detail;
  const early = isEarlyStatus(student.status);
  const notYetAdmitted = early || student.status === "admission_pending";

  return (
    <>
      <PageHeader title="My profile" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader title="Personal details" />
          <div className="p-5">
            <ProfileForm
              onboarding={false}
              askParent={parents.length === 0}
              canRequestAdmission={early}
              courses={courses}
              today={todayIST()}
              initial={{
                email: student.email,
                dateOfBirth: student.dateOfBirth,
                gender: student.gender,
                college: student.college,
                qualification: student.qualification,
                address: student.address,
                city: student.city,
                pincode: student.pincode,
                wantedCourseId: row.wantedCourseId,
              }}
            />
          </div>
        </Card>

        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Account" />
            <div className="p-5">
              <DescriptionList
                items={[
                  ["Name", student.name],
                  ["Mobile (login)", student.phone],
                  ["Student ID", student.studentCode],
                  ["Status", <StatusBadge key="s" status={student.status} />],
                  ["Admission date", formatDate(student.admissionDate)],
                ]}
              />
              <p className="mt-4 text-xs text-slate-500">To change your name or mobile number, contact the centre.</p>
            </div>
          </Card>

          <Card>
            <CardHeader title="Photo and resume" />
            <div className="p-5">
              <FilesForm photoUrl={student.photoUrl} resumeUrl={student.resumeUrl} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Class mode" />
            <div className="flex flex-wrap items-center justify-between gap-3 p-5">
              {student.mode ? <StatusBadge status={student.mode} /> : <span className="text-sm text-slate-500">Not chosen</span>}
              {!student.mode ? (
                <div className="flex gap-2">
                  <ModeButton mode="offline" />
                  <ModeButton mode="online" />
                </div>
              ) : early ? (
                <ModeButton mode={student.mode === "online" ? "offline" : "online"} />
              ) : (
                <span className="text-xs text-slate-500">Ask the centre to change</span>
              )}
            </div>
          </Card>

          {parents.length ? (
            <Card>
              <CardHeader title="Parents" />
              <ul className="divide-y divide-slate-100">
                {parents.map((p) => {
                  const removable = !p.verified || (notYetAdmitted && !p.hasLogin);
                  return (
                    <li key={p.id} className="space-y-2 px-5 py-3 text-sm">
                      {/* A number waiting for the centre may be a stranger's, so their details stay hidden. */}
                      {p.verified ? (
                        <p className="font-medium text-slate-900">{p.name} <span className="font-normal text-slate-500">({p.relation})</span></p>
                      ) : (
                        <p className="font-medium text-slate-900">{p.relation}</p>
                      )}
                      <p className="text-xs text-slate-500">{p.phone}</p>
                      {p.verified ? null : <Badge tone="amber">The centre will confirm this parent</Badge>}
                      {removable ? (
                        <ConfirmForm action={removeMyParent} confirmText="Remove this parent? You can add the right details after that.">
                          <input type="hidden" name="parentId" value={p.id} />
                          <Button type="submit" variant="ghost" size="sm">Remove</Button>
                        </ConfirmForm>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">To change a parent&apos;s details, contact the centre.</p>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
