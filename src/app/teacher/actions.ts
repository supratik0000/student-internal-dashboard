"use server";

import { refresh } from "next/cache";
import { and, eq, lte } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requireUser } from "@/lib/auth";
import { getTeacherByUserId } from "@/lib/queries";
import { syncDemoStatus } from "@/lib/domain/student";
import { formFields, optionalText } from "@/lib/validation";

const markDemoSchema = z.object({
  demoId: z.uuid(),
  status: z.enum(["attended", "no_show"]),
  feedback: optionalText,
});

// A teacher records how a demo class they took went: only their own, once its time has come.
export async function markDemo(formData: FormData) {
  const user = await requireUser(["teacher"]);
  const teacher = await getTeacherByUserId(user.id);
  const parsed = markDemoSchema.safeParse(formFields(formData));
  if (!teacher || !parsed.success) return;
  const { demoId, status, feedback } = parsed.data;

  await db.transaction(async (tx) => {
    const [demo] = await tx
      .update(s.demoClasses)
      .set({ status, ...(feedback ? { feedback } : {}) })
      .where(
        and(
          eq(s.demoClasses.id, demoId),
          eq(s.demoClasses.teacherId, teacher.id),
          eq(s.demoClasses.status, "booked"),
          lte(s.demoClasses.scheduledAt, new Date()),
        ),
      )
      .returning({ studentId: s.demoClasses.studentId });
    // The student's sign-up status follows the demo, as when an admin marks it.
    if (demo) await syncDemoStatus(tx, demo.studentId);
  });
  refresh();
}
