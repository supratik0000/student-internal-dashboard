"use client";

import { useActionState, useState } from "react";
import { Plus, X } from "lucide-react";
import { enrollStudent } from "@/app/admin/fees/actions";
import { formatINR } from "@/lib/format";
import type { FormState } from "@/lib/validation";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { useResetOnSuccess } from "@/components/ui/use-reset-on-success";

type Option = { id: string; label: string; courseId: string };
type Part = { title: string; amount: string; dueDate: string };

export function EnrollForm({
  studentId,
  today,
  batches,
  plans,
}: {
  studentId: string;
  today: string;
  batches: Option[];
  // `total` lets the form compare a custom schedule with the plan as you type.
  plans: Array<Option & { total?: number }>;
}) {
  const firstPart: Part = { title: "", amount: "", dueDate: today };
  const [batchId, setBatchId] = useState("");
  const [planId, setPlanId] = useState("");
  const [custom, setCustom] = useState(false);
  const [parts, setParts] = useState<Part[]>([firstPart]);

  const [state, action] = useActionState(async (prev: FormState, formData: FormData) => {
    const result = await enrollStudent(prev, formData);
    if (result?.ok) {
      setBatchId("");
      setPlanId("");
      setCustom(false);
      setParts([firstPart]);
    }
    return result;
  }, null);
  const ref = useResetOnSuccess(state);
  const e = state?.errors;

  const courseId = batches.find((b) => b.id === batchId)?.courseId;
  const planTotal = plans.find((p) => p.id === planId)?.total;
  const partsTotal = parts.reduce((a, p) => a + (Number(p.amount) || 0), 0);

  const changePart = (index: number, change: Partial<Part>) =>
    setParts(parts.map((p, i) => (i === index ? { ...p, ...change } : p)));

  return (
    <form ref={ref} action={action} className="space-y-3 p-5">
      <input type="hidden" name="studentId" value={studentId} />
      {custom ? <input type="hidden" name="schedule" value={JSON.stringify(parts)} /> : null}
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Batch" htmlFor="enroll-batch" error={e?.batchId}>
          <Select
            id="enroll-batch"
            name="batchId"
            value={batchId}
            onChange={(ev) => {
              setBatchId(ev.target.value);
              setPlanId("");
            }}
            required
          >
            <option value="">Choose a batch</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Fee plan" htmlFor="enroll-plan" error={e?.feePlanId}>
          <Select id="enroll-plan" name="feePlanId" value={planId} onChange={(ev) => setPlanId(ev.target.value)} disabled={!batchId}>
            <option value="">No fee plan</option>
            {plans.filter((p) => p.courseId === courseId).map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Start date" htmlFor="enroll-start" error={e?.startDate}>
          <Input id="enroll-start" name="startDate" type="date" defaultValue={state?.values?.startDate ?? today} required />
        </Field>
        <Field label="Discount (₹)" htmlFor="enroll-discount" error={e?.discount} hint="Taken off the whole fee and shared across the dues.">
          <Input id="enroll-discount" name="discount" type="number" min={0} step={1} placeholder="0" defaultValue={state?.values?.discount} />
        </Field>
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={custom} onChange={(ev) => setCustom(ev.target.checked)} className="size-4 rounded border-slate-300 accent-indigo-600" />
        Set a custom schedule with different amounts and dates
      </label>

      {custom ? (
        <Field
          label="Custom schedule"
          htmlFor="part-amount-0"
          error={e?.schedule}
          hint={planId ? "Replaces the plan's own split. The parts must add up to the plan's total." : "The parts become this student's fee dues."}
        >
          <div className="space-y-2">
            {parts.map((p, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[1fr_7rem_10rem_2rem]">
                <Input
                  aria-label={`Part ${i + 1} name`}
                  placeholder={`Part ${i + 1} name (optional)`}
                  value={p.title}
                  onChange={(ev) => changePart(i, { title: ev.target.value })}
                />
                <Input
                  id={`part-amount-${i}`}
                  aria-label={`Part ${i + 1} amount in rupees`}
                  type="number"
                  min={1}
                  step={1}
                  placeholder="Amount (₹)"
                  value={p.amount}
                  onChange={(ev) => changePart(i, { amount: ev.target.value })}
                  required
                />
                <Input
                  aria-label={`Part ${i + 1} due date`}
                  type="date"
                  value={p.dueDate}
                  onChange={(ev) => changePart(i, { dueDate: ev.target.value })}
                  required
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-10 w-full px-0"
                  disabled={parts.length === 1}
                  aria-label={`Remove part ${i + 1}`}
                  onClick={() => setParts(parts.filter((_, n) => n !== i))}
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setParts([...parts, { title: "", amount: "", dueDate: "" }])}>
              <Plus className="size-4" aria-hidden /> Add a part
            </Button>
            <p className="text-xs text-slate-500">
              Parts add up to {formatINR(partsTotal)}
              {planTotal !== undefined ? ` · Plan total ${formatINR(planTotal)}` : ""}
            </p>
          </div>
        </Field>
      ) : null}

      <div className="flex justify-end">
        <SubmitButton size="sm" pendingText="Enrolling...">Enroll & admit</SubmitButton>
      </div>
    </form>
  );
}
