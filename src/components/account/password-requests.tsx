import { KeyRound } from "lucide-react";
import type { CurrentUser } from "@/lib/auth";
import { CHANNEL_LABELS, type ResetRequest } from "@/lib/domain/password-reset";
import { formatDateTime, titleCase } from "@/lib/format";
import { dismissResetRequest } from "@/app/admin/staff/actions";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// Where an admin resets this person's password: a student's own page, a parent's child's
// page, or the staff page, which only the main admin can open.
function resetPage(r: ResetRequest, viewer: CurrentUser) {
  if (r.studentId) return `/admin/students/${r.studentId}`;
  if (r.role === "parent") return r.childId ? `/admin/students/${r.childId}` : null;
  return viewer.role === "super_admin" ? `/admin/staff/${r.userId}` : null;
}

// Dashboard card listing open Forgot password requests. Renders nothing when there are none.
export function PasswordRequests({ requests, viewer }: { requests: ResetRequest[]; viewer: CurrentUser }) {
  if (!requests.length) return null;
  return (
    <Card className="mt-6 overflow-hidden ring-accent-200">
      <div className="flex items-center gap-3 border-b border-accent-100 bg-accent-50 px-5 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-100 text-accent-700">
          <KeyRound className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">Password help requests ({requests.length})</h2>
          <p className="text-sm text-slate-600">
            They used Forgot password. If they can&apos;t use their code, reset it here and tell them the new password. They choose their own at their next login.
          </p>
        </div>
      </div>
      <ul className="divide-y divide-slate-100">
        {requests.map((r) => {
          const href = resetPage(r, viewer);
          return (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">
                  {r.name} <Badge>{titleCase(r.role.replace("_", " "))}</Badge>
                </p>
                <p className="text-xs text-slate-500">
                  {r.phone} · asked {formatDateTime(r.createdAt)}
                  {r.channel ? ` · a code was sent by ${CHANNEL_LABELS[r.channel]}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {href ? (
                  <LinkButton href={href} size="sm">Reset password</LinkButton>
                ) : (
                  <span className="text-xs text-slate-500">The main admin can reset this one</span>
                )}
                <form action={dismissResetRequest}>
                  <input type="hidden" name="id" value={r.id} />
                  <Button type="submit" size="sm" variant="ghost">Done</Button>
                </form>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
