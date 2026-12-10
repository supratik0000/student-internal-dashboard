import "server-only";
import { listBatchChoices, listCoursesForSignup } from "@/lib/queries";
import type { TargetOption } from "./forms";

// Everyone, a course or a batch, for the "Who takes it" list.
export async function mockTargets(): Promise<TargetOption[]> {
  const [courses, batches] = await Promise.all([listCoursesForSignup(), listBatchChoices()]);
  return [
    { value: "all", label: "All students", group: "Everyone" },
    ...courses.map((c) => ({ value: `course:${c.id}`, label: c.name, group: "A whole course" })),
    ...batches.map((b) => ({ value: `batch:${b.id}`, label: `${b.name} (${b.courseName})`, group: "One batch" })),
  ];
}
