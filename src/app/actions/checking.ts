"use server";

import { refresh } from "next/cache";
import { and, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requireUser } from "@/lib/auth";
import { listMockQuestions } from "@/lib/data/mock-tests";
import { CHECKER_ROLES } from "@/lib/data/paper-checking";
import { uuid, type FormState } from "@/lib/validation";

// Saves the marks for a written paper. Only the checker the paper went to can mark it, and
// they can come back and change their marks later.
export async function saveCheck(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser([...CHECKER_ROLES]);
  const attemptId = uuid.safeParse(formData.get("attemptId"));
  if (!attemptId.success) return { ok: false, message: "Paper not found." };
  const [paper] = await db
    .select({ id: s.mockAttempts.id, testId: s.mockAttempts.testId, checkerId: s.mockAttempts.checkerId, checkedAt: s.mockAttempts.checkedAt })
    .from(s.mockAttempts)
    .where(and(eq(s.mockAttempts.id, attemptId.data), isNotNull(s.mockAttempts.submittedAt)))
    .limit(1);
  if (!paper || paper.checkerId !== user.id) return { ok: false, message: "This paper is not with you for checking." };

  const questions = await listMockQuestions(paper.testId);
  const values: Record<string, string> = {};
  const errors: Record<string, string[]> = {};
  const marks: Record<string, number> = {};
  const feedback: Record<string, string> = {};
  for (const q of questions) {
    const raw = String(formData.get(`marks_${q.id}`) ?? "").trim();
    values[`marks_${q.id}`] = raw;
    const out = Number(q.marks);
    const given = Number(raw);
    if (raw === "" || !Number.isFinite(given)) errors[`marks_${q.id}`] = ["Enter the marks"];
    else if (given < 0 || given > out) errors[`marks_${q.id}`] = [`From 0 to ${out}`];
    else if (Math.round(given * 4) !== given * 4) errors[`marks_${q.id}`] = ["Use steps of 0.25"];
    else marks[q.id] = given;
    const note = String(formData.get(`note_${q.id}`) ?? "").trim().slice(0, 1000);
    values[`note_${q.id}`] = note;
    if (note) feedback[q.id] = note;
  }
  const remark = z.string().trim().max(2000).safeParse(String(formData.get("remark") ?? ""));
  values.remark = remark.success ? remark.data : "";
  if (!remark.success) errors.remark = ["Keep it under 2000 characters"];
  if (Object.keys(errors).length) return { ok: false, message: "Give marks for every question, within each question's limit.", errors, values };

  const score = Object.values(marks).reduce((a, m) => a + m, 0);
  const max = questions.reduce((a, q) => a + Number(q.marks), 0);
  await db
    .update(s.mockAttempts)
    .set({
      questionMarks: marks,
      feedback,
      remark: values.remark || null,
      score: score.toFixed(2),
      maxScore: max.toFixed(2),
      checkedAt: paper.checkedAt ?? new Date(),
    })
    .where(and(eq(s.mockAttempts.id, paper.id), eq(s.mockAttempts.checkerId, user.id)));
  refresh();
  return { ok: true, message: paper.checkedAt ? "Marks updated." : "Marks saved. The student can see them now.", values };
}
