import { z } from "zod";
import { parsePage } from "@/lib/pagination";

// Plain helpers for the academics screens and actions. Nothing here touches the database.

export type SearchParams = Record<string, string | string[] | undefined>;

export function textParam(value: string | string[] | undefined) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function uuidParam(value: string | string[] | undefined) {
  return typeof value === "string" && z.uuid().safeParse(value).success ? value : undefined;
}

function dateParam(value: string | string[] | undefined, fallback: string) {
  return typeof value === "string" && z.iso.date().safeParse(value).success ? value : fallback;
}

export function monthParam(value: string | string[] | undefined, fallback: string) {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : fallback;
}

// A date from the address bar, never later than today.
export function pastDateParam(value: string | string[] | undefined, today: string) {
  const date = dateParam(value, today);
  return date > today ? today : date;
}

export function monthRange(month: string) {
  const [year, m] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, "0")}` };
}

export function monthDays(month: string) {
  const lastDay = Number(monthRange(month).to.slice(8));
  return Array.from({ length: lastDay }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

export function shiftMonth(month: string, by: number) {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7);
}

export function monthLabel(month: string) {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

function shiftDays(date: string, by: number) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + by);
  return day.toISOString().slice(0, 10);
}

export function weekdayLabel(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
}

// Late counts as attended, as it does on the student's dashboard figure.
export function attendedPercent(t: { present: number; late: number; total: number }) {
  return t.total ? Math.round(((t.present + t.late) / t.total) * 100) : null;
}

export const ATTENDANCE_TABS = ["mark", "report", "register", "low", "absent"] as const;
export type AttendanceTab = (typeof ATTENDANCE_TABS)[number];

const DEFAULT_LOW_ATTENDANCE = 75;

// Reads the attendance screen's filters. The download route uses this too, so a file
// always holds what the screen shows.
export function readAttendanceParams(sp: SearchParams, today: string) {
  const tab = ATTENDANCE_TABS.find((t) => t === sp.tab) ?? "mark";
  const defaultFrom = tab === "absent" ? today : tab === "low" ? shiftDays(today, -90) : `${today.slice(0, 7)}-01`;
  const start = dateParam(sp.from, defaultFrom);
  const end = dateParam(sp.to, today);
  const below = Number(sp.below);
  return {
    tab,
    batchId: uuidParam(sp.batch),
    date: pastDateParam(sp.date, today),
    from: start <= end ? start : end,
    to: start <= end ? end : start,
    month: monthParam(sp.month, today.slice(0, 7)),
    below: Number.isInteger(below) && below >= 1 && below <= 100 ? below : DEFAULT_LOW_ATTENDANCE,
    page: parsePage(sp.page),
  };
}

export function batchLabel(b: { name: string; courseName: string; isActive: boolean }) {
  return `${b.name} (${b.courseName})${b.isActive ? "" : " - closed"}`;
}

// Marks are stored with two decimals. This drops the trailing zeros.
export function formatMarks(value: string | number | null | undefined) {
  return value === null || value === undefined ? "—" : String(Number(Number(value).toFixed(2)));
}

// Where a notice or study material goes. A form sends it as "batch:<id>" and so on.
export type Target = { kind: "all" } | { kind: "branch" | "batch" | "course"; id: string };

export function parseTarget(value: unknown): Target | null {
  if (value === "all") return { kind: "all" };
  const match = typeof value === "string" ? /^(branch|batch|course):(.+)$/.exec(value) : null;
  if (!match || !z.uuid().safeParse(match[2]).success) return null;
  return { kind: match[1] as "branch" | "batch" | "course", id: match[2] };
}

export function targetField(message: string) {
  return z.string(message).transform((value, ctx) => {
    const target = parseTarget(value);
    if (target) return target;
    ctx.addIssue({ code: "custom", message });
    return z.NEVER;
  });
}
