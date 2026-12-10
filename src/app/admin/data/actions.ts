"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin, type CurrentUser } from "@/lib/auth";
import { ExcelError, readImportSheet, type ImportColumn, type SheetRow } from "@/lib/domain/excel";
import { errorState } from "@/lib/domain/student";
import { fieldErrors, formFields } from "@/lib/validation";
import { checkFees, FEE_COLUMNS, FEE_SHEET, saveFees } from "@/lib/domain/imports/fees";
import { checkStudents, saveStudents, STUDENT_COLUMNS, STUDENT_SHEET } from "@/lib/domain/imports/students";
import type { Checked, ImportKind, ImportResult, ImportState } from "@/lib/domain/imports/types";

const MAX_BYTES = 10 * 1024 * 1024;

const importSchema = z.object({
  kind: z.enum(["students", "fees"]),
  file: z
    .instanceof(File, { error: "Choose the filled template" })
    .refine((file) => file.size > 0, "Choose the filled template")
    .refine((file) => file.size <= MAX_BYTES, "Keep the file under 10 MB"),
});

type Importer = {
  sheet: string;
  columns: ImportColumn[];
  noun: string;
  check: (rows: SheetRow[], admin: CurrentUser) => Promise<Checked<unknown>>;
  save: (rows: SheetRow[], admin: CurrentUser) => Promise<ImportResult>;
};

const IMPORTERS: Record<ImportKind, Importer> = {
  students: { sheet: STUDENT_SHEET, columns: STUDENT_COLUMNS, noun: "student", check: checkStudents, save: saveStudents },
  fees: { sheet: FEE_SHEET, columns: FEE_COLUMNS, noun: "fee record", check: checkFees, save: saveFees },
};

function failure(err: unknown): NonNullable<ImportState> {
  if (err instanceof ExcelError) return { ok: false, message: err.message };
  return errorState(err, "The import could not be finished. Please try again.");
}

// Checks a file and reports what would happen, without saving anything.
export async function previewImport(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const admin = await requireAdmin();
  const parsed = importSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error);

  const importer = IMPORTERS[parsed.data.kind];
  try {
    const { rows, ignored } = await readImportSheet(await parsed.data.file.arrayBuffer(), importer.sheet, importer.columns);
    if (!rows.length) return { ok: false, message: "This file has no rows to import." };
    const { columns, valid, skipped, errors } = await importer.check(rows, admin);
    return {
      preview: {
        columns,
        valid: valid.map(({ row, cells }) => ({ row, cells })),
        skipped,
        errors,
        ignoredColumns: ignored,
      },
    };
  } catch (err) {
    return failure(err);
  }
}

// The file is sent again and checked again here, so nothing from the preview is trusted
// and nothing has to wait on the server between the two steps.
export async function confirmImport(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const admin = await requireAdmin();
  const parsed = importSchema.safeParse(formFields(formData));
  if (!parsed.success) return fieldErrors(parsed.error);

  const importer = IMPORTERS[parsed.data.kind];
  try {
    const { rows } = await readImportSheet(await parsed.data.file.arrayBuffer(), importer.sheet, importer.columns);
    const result = await importer.save(rows, admin);
    refresh();
    const { imported } = result;
    return {
      ok: imported > 0,
      message: imported ? `${imported} ${importer.noun}${imported === 1 ? "" : "s"} imported.` : "Nothing was imported.",
      result,
    };
  } catch (err) {
    return failure(err);
  }
}
