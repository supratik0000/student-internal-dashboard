// Runs once when the server starts. The settings check and the hourly job need Node.js, so
// they only load on that runtime, and a failure here must never stop the app starting.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;

  try {
    const { settingsProblems } = await import("@/lib/env");
    for (const problem of settingsProblems()) console.warn(`[settings] ${problem}`);
  } catch (err) {
    console.error("[settings] Could not check .env:", err);
  }

  try {
    const { startJobs } = await import("@/lib/jobs");
    startJobs();
  } catch (err) {
    console.error("[jobs] Could not start the hourly job:", err);
  }
}
