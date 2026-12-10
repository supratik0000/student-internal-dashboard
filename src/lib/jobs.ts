import "server-only";
import { db } from "@/db";
import { closeExpiredSittings } from "@/lib/data/mock-tests";
import { applyLateFees } from "@/lib/domain/fees";
import { enqueueFeeReminders, sendQueued, type SendResult } from "@/lib/notifications";

const HOUR_MS = 60 * 60 * 1000;
// Lets the server finish starting before the first run.
const FIRST_RUN_DELAY_MS = 60 * 1000;

export type JobRun = {
  finishedAt: Date;
  lateFees: number | null;
  queued: number | null;
  // Mock test sittings closed after their time ran out.
  sittings: number | null;
  sending: SendResult | null;
  // Plain names of the steps that could not finish.
  failedSteps: string[];
};

type JobState = { started: boolean; running: boolean; lastRun: JobRun | null };

// Kept on globalThis because a hot reload loads this file again in development, and the
// timer must not start a second time.
const holder = globalThis as unknown as { studentDashboardJobs?: JobState };
const state = (holder.studentDashboardJobs ??= { started: false, running: false, lastRun: null });

// A step that fails, for example while the database is restarting, is logged and left
// for the next run. It never stops the steps after it or reaches the timer.
async function step<T>(name: string, failedSteps: string[], work: () => Promise<T>) {
  try {
    return await work();
  } catch (err) {
    failedSteps.push(name);
    // The driver's message holds the SQL and its values, so only the cause is logged.
    console.error(`[jobs] ${name} failed:`, (err as { cause?: unknown } | null)?.cause ?? err);
    return null;
  }
}

// Late fees and the reminder queue can safely run again, because neither repeats work
// already done. Returns null if a run is already going in this server.
export async function runJobs(): Promise<JobRun | null> {
  if (state.running) return null;
  state.running = true;
  try {
    const failedSteps: string[] = [];
    const lateFees = await step("late fees", failedSteps, applyLateFees);
    const queued = await step("fee reminders", failedSteps, enqueueFeeReminders);
    const sending = await step("sending", failedSteps, () => sendQueued());
    const sittings = await step("mock test papers", failedSteps, () => closeExpiredSittings());
    state.lastRun = { finishedAt: new Date(), lateFees, queued, sittings, sending, failedSteps };
    return state.lastRun;
  } finally {
    state.running = false;
  }
}

function tick() {
  runJobs().catch((err) => console.error("[jobs] run failed:", err));
}

// Starts the hourly timer. Returns at once and touches nothing, so it can't hold up or
// break server start-up.
export function startJobs() {
  if (state.started) return;
  state.started = true;
  // Without a listener, a dropped idle database connection would raise an uncaught error.
  db.$client.on("error", (err) => console.error("[jobs] database connection lost:", err.message));
  // unref() means the timers never keep a stopping server alive.
  setTimeout(tick, FIRST_RUN_DELAY_MS).unref();
  setInterval(tick, HOUR_MS).unref();
}

export function jobStatus() {
  return { started: state.started, running: state.running, lastRun: state.lastRun };
}

export function describeRun(run: JobRun) {
  const parts = [`Late fees added: ${run.lateFees ?? 0}.`, `Reminders queued: ${run.queued ?? 0}.`];
  if (run.sending?.connected) {
    parts.push(`Sent: ${run.sending.sent}.`, `Failed: ${run.sending.failed}.`);
    if (run.sending.dropped) parts.push(`No longer needed: ${run.sending.dropped}.`);
  }
  if (run.sending) parts.push(`Still waiting: ${run.sending.waiting}.`);
  if (run.sittings) parts.push(`Mock tests closed after time ran out: ${run.sittings}.`);
  if (run.failedSteps.length) parts.push(`Could not finish: ${run.failedSteps.join(", ")}.`);
  return parts.join(" ");
}
