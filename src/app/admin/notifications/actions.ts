"use server";

import { refresh } from "next/cache";
import { branchScope } from "@/lib/access";
import { requireAdmin, requireUser } from "@/lib/auth";
import { describeRun, runJobs } from "@/lib/jobs";
import { requeueFailed, sendQueued } from "@/lib/notifications";
import { uuid, type FormState } from "@/lib/validation";

// Late fees and the queue cover every branch, so this is for the main admin only.
export async function runNow(): Promise<FormState> {
  await requireUser(["super_admin"]);
  const run = await runJobs();
  if (!run) return { ok: false, message: "A run is already going. Try again in a minute." };
  refresh();
  return { ok: run.failedSteps.length === 0, message: describeRun(run) };
}

// Puts a failed message back in the queue and tries it straight away.
export async function retryMessage(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "This message no longer exists." };

  try {
    const [moved] = await requeueFailed({ id: id.data, branchId: branchScope(admin) });
    if (!moved) return { ok: false, message: "This message no longer exists." };
    const result = await sendQueued(moved);
    refresh();
    if (result.sent) return { ok: true, message: "Sent." };
    if (result.dropped) return { ok: true, message: "No longer needed, so it was removed." };
    return { ok: true, message: "Back in the queue." };
  } catch (err) {
    console.error("retryMessage failed", (err as { cause?: unknown } | null)?.cause ?? err);
    return { ok: false, message: "Could not retry this message. Please try again." };
  }
}

export async function retryAllFailed(): Promise<FormState> {
  const admin = await requireAdmin();
  try {
    const moved = await requeueFailed({ branchId: branchScope(admin) });
    refresh();
    return { ok: true, message: `${moved.length} ${moved.length === 1 ? "message" : "messages"} back in the queue for the next run.` };
  } catch (err) {
    console.error("retryAllFailed failed", (err as { cause?: unknown } | null)?.cause ?? err);
    return { ok: false, message: "Could not retry these messages. Please try again." };
  }
}
