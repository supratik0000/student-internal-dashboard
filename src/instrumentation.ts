// Runs once when the server starts. The hourly job needs the database and Node.js, so it
// is only loaded on that runtime, and a failure here must never stop the app starting.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    try {
      const { startJobs } = await import("@/lib/jobs");
      startJobs();
    } catch (err) {
      console.error("[jobs] Could not start the hourly job:", err);
    }
  }
}
