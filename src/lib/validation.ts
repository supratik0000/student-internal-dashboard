import { z } from "zod";

// Accepts "98300 12345", "+91 9830012345", "09830012345" and returns the 10-digit number.
export function normalizePhone(raw: unknown) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}

export const phoneSchema = z.preprocess(
  normalizePhone,
  z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile number"),
);

export const optionalText = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().trim().max(500).optional(),
);

export const optionalDate = z.preprocess(
  (v) => (v === "" || v == null ? undefined : v),
  z.iso.date().optional(),
);

export const optionalEmail = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.email("Enter a valid email").optional(),
);

export const uuid = z.uuid();

export const optionalUuid = z.preprocess(
  (v) => (v === "" || v == null ? undefined : v),
  z.uuid().optional(),
);

// Whole rupees.
export const rupees = z.coerce.number().int("Whole rupees only").min(0).max(10_000_000);

export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string[] | undefined>;
  // Submitted values, so the form can refill itself after an error (passwords are dropped).
  values?: Record<string, string>;
} | null;

// One value per field: the first, which is the one formData.get() returns. A forged form
// can send a field twice, so an access check and the save after it must read the same value.
export function formFields(formData: FormData) {
  const first = new Map<string, FormDataEntryValue>();
  for (const [k, v] of formData) if (!first.has(k)) first.set(k, v);
  return Object.fromEntries(first);
}

export function submittedValues(formData: FormData) {
  const values: Record<string, string> = {};
  for (const [k, v] of formData) {
    if (typeof v === "string" && !/password|confirm|^\$/i.test(k)) values[k] = v;
  }
  return values;
}

export function fieldErrors(error: z.ZodError, formData?: FormData): FormState {
  return {
    ok: false,
    message: "Please fix the highlighted fields.",
    errors: z.flattenError(error).fieldErrors as Record<string, string[] | undefined>,
    values: formData ? submittedValues(formData) : undefined,
  };
}
