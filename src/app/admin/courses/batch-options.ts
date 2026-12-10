import "server-only";
import { branchScope } from "@/lib/access";
import type { CurrentUser } from "@/lib/auth";
import { listBranches, listCourses, listSessions, listTeachers } from "@/lib/queries";
import type { BatchOptions } from "./forms";

// Dropdown choices for the batch form. Retired courses, branches and teachers are left
// out, unless the batch being edited already uses one, so saving doesn't silently drop it.
export async function batchFormOptions(
  user: CurrentUser,
  batch?: { courseId: string; branchId: string | null; teacherId: string | null },
): Promise<BatchOptions> {
  const scope = branchScope(user);
  const [courses, branches, teachers, sessions] = await Promise.all([
    listCourses(),
    listBranches(),
    listTeachers({ branchId: scope }),
    listSessions(),
  ]);
  return {
    courses: courses.filter((c) => c.isActive || c.id === batch?.courseId).map((c) => ({ id: c.id, label: c.name })),
    branches: branches
      .filter((b) => (b.isActive || b.id === batch?.branchId) && (!scope || b.id === scope))
      .map((b) => ({ id: b.id, label: b.name })),
    teachers: teachers.filter((t) => t.isActive || t.id === batch?.teacherId).map((t) => ({ id: t.id, label: t.name })),
    sessions: sessions.map((sess) => ({ id: sess.id, label: sess.name })),
    currentSessionId: sessions.find((sess) => sess.isCurrent)?.id ?? null,
    branchLocked: Boolean(scope),
  };
}
