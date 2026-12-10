import { twMerge } from "tailwind-merge";

// Joins class names. When two Tailwind classes clash, such as w-full and w-auto, the later
// one wins, so a className passed to a component reliably overrides its defaults.
export function cn(...classes: Array<string | false | null | undefined>) {
  return twMerge(classes.filter(Boolean).join(" "));
}
