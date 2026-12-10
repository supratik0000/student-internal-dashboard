import type { FormState } from "@/lib/validation";

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// What a field should show: the typed value if the last save failed, otherwise the saved one.
export function filler(state: FormState, saved?: object | null) {
  const record = saved as Record<string, unknown> | null | undefined;
  return (key: string, fallback = "") => {
    const typed = state?.values?.[key];
    if (typed !== undefined) return typed;
    return record?.[key] == null ? fallback : String(record[key]);
  };
}
