"use client";

import { useActionState, useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { FormMessage } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { saveAttendance } from "@/app/actions/academics";

const OPTIONS = [
  { value: "present", label: "Present", on: "peer-checked:bg-emerald-600 peer-checked:text-white peer-checked:ring-emerald-600" },
  { value: "absent", label: "Absent", on: "peer-checked:bg-red-600 peer-checked:text-white peer-checked:ring-red-600" },
  { value: "late", label: "Late", on: "peer-checked:bg-amber-500 peer-checked:text-white peer-checked:ring-amber-500" },
  { value: "leave", label: "Leave", on: "peer-checked:bg-slate-600 peer-checked:text-white peer-checked:ring-slate-600" },
];

// The one marking sheet, used by teachers and admins.
export function AttendanceForm({
  batchId,
  date,
  students,
  existing,
}: {
  batchId: string;
  date: string;
  students: Array<{ id: string; name: string; studentCode: string | null }>;
  existing: Record<string, string>;
}) {
  const [state, action] = useActionState(saveAttendance, null);
  const ref = useRef<HTMLFormElement>(null);
  // Clearing the day happens in another form, so this one has to catch up by itself.
  const saved = JSON.stringify(existing);
  useEffect(() => {
    ref.current?.reset();
  }, [saved]);

  return (
    <form ref={ref} action={action}>
      <input type="hidden" name="batchId" value={batchId} />
      <input type="hidden" name="date" value={date} />
      <div className="px-5 pt-4">
        <FormMessage state={state} />
      </div>
      <ul className="divide-y divide-slate-100">
        {students.map((st) => {
          const current = state?.values?.[`status:${st.id}`] ?? existing[st.id] ?? "present";
          return (
            <li key={st.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900">{st.name}</p>
                <p className="font-mono text-xs text-slate-500">{st.studentCode ?? ""}</p>
              </div>
              <fieldset className="flex gap-1.5">
                <legend className="sr-only">Attendance for {st.name}</legend>
                {OPTIONS.map((o) => (
                  <label key={o.value} className="cursor-pointer">
                    <input
                      type="radio"
                      name={`status:${st.id}`}
                      value={o.value}
                      defaultChecked={current === o.value}
                      className="peer sr-only"
                    />
                    <span
                      className={cn(
                        "inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-300",
                        "peer-focus-visible:outline-2 peer-focus-visible:outline-indigo-600",
                        o.on,
                      )}
                    >
                      {o.label}
                    </span>
                  </label>
                ))}
              </fieldset>
            </li>
          );
        })}
      </ul>
      <div className="flex justify-end border-t border-slate-100 px-5 py-4">
        <SubmitButton pendingText="Saving...">Save attendance</SubmitButton>
      </div>
    </form>
  );
}
