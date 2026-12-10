import type { FormState } from "@/lib/validation";

export type ImportKind = "students" | "fees";

// A row that was left out, and why.
export type RowNote = { row: number; who: string; note: string };

export type ValidRow = { row: number; cells: string[] };

// What the admin checks before confirming.
export type ImportPreview = {
  columns: string[];
  valid: ValidRow[];
  skipped: RowNote[];
  errors: RowNote[];
  ignoredColumns: string[];
};

// The outcome of checking a file. `data` is what gets saved for each valid row.
export type Checked<T> = {
  columns: string[];
  valid: Array<ValidRow & { who: string; data: T }>;
  skipped: RowNote[];
  errors: RowNote[];
};

export type NewLogin = { studentCode: string; name: string; phone: string; password: string };

export type ImportResult = {
  imported: number;
  skipped: RowNote[];
  errors: RowNote[];
  logins: NewLogin[];
  // The same logins as an Excel file. It exists only in this response and is never stored.
  loginsFile: string | null;
};

export type ImportState = (NonNullable<FormState> & { preview?: ImportPreview; result?: ImportResult }) | null;
