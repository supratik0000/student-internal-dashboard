"use client";

import { startTransition, useActionState, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { StatCard } from "@/components/ui/card";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TBody, Td, Th, Tr } from "@/components/ui/table";
import { confirmImport, previewImport } from "./actions";
import type { ImportKind, ImportPreview, ImportResult, RowNote } from "@/lib/domain/imports/types";

const NOUN: Record<ImportKind, string> = { students: "student", fees: "fee record" };

function plural(n: number, noun: string) {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

function RowNotes({ title, notes }: { title: string; notes: RowNote[] }) {
  if (!notes.length) return null;
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-slate-900">{title}</h3>
      <div className="max-h-80 overflow-y-auto rounded-lg ring-1 ring-slate-200">
        <Table>
          <thead>
            <tr>
              <Th>Row</Th>
              <Th>Who</Th>
              <Th>Why</Th>
            </tr>
          </thead>
          <TBody>
            {notes.map((n) => (
              <Tr key={n.row}>
                <Td>{n.row}</Td>
                <Td className="whitespace-nowrap">{n.who}</Td>
                <Td>{n.note}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </div>
    </section>
  );
}

function PreviewView({ preview, kind }: { preview: ImportPreview; kind: ImportKind }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3">
        <StatCard label="Ready to import" value={preview.valid.length} tone="emerald" />
        <StatCard label="Skipped, already here" value={preview.skipped.length} tone="slate" />
        <StatCard label="Rows with errors" value={preview.errors.length} tone="red" />
      </div>

      {preview.ignoredColumns.length ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          These columns are not part of the template and were ignored: {preview.ignoredColumns.join(", ")}.
        </p>
      ) : null}

      <RowNotes title="Rows with errors. These will not be imported." notes={preview.errors} />
      <RowNotes title="Skipped rows" notes={preview.skipped} />

      {preview.valid.length ? (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">
            {plural(preview.valid.length, NOUN[kind])} ready to import
          </h3>
          <div className="max-h-96 overflow-y-auto rounded-lg ring-1 ring-slate-200">
            <Table>
              <thead>
                <tr>
                  <Th>Row</Th>
                  {preview.columns.map((c) => (
                    <Th key={c}>{c}</Th>
                  ))}
                </tr>
              </thead>
              <TBody>
                {preview.valid.map((r) => (
                  <Tr key={r.row}>
                    <Td>{r.row}</Td>
                    {r.cells.map((cell, i) => (
                      <Td key={i} className="whitespace-nowrap">
                        {cell}
                      </Td>
                    ))}
                  </Tr>
                ))}
              </TBody>
            </Table>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function ResultView({ result, onRestart }: { result: ImportResult; onRestart: () => void }) {
  return (
    <div className="space-y-4">
      {result.logins.length ? (
        <section className="space-y-3 rounded-lg bg-amber-50 p-4 ring-1 ring-amber-200">
          <h3 className="text-sm font-semibold text-amber-900">Save these temporary passwords now</h3>
          <p className="text-sm text-amber-800">
            This list is shown only once and is not kept anywhere. Each student must choose a new password when they first log in.
          </p>
          {result.loginsFile ? (
            <a href={result.loginsFile} download="new-student-logins.xlsx" className={buttonClass("primary")}>
              Download password list
            </a>
          ) : null}
          <div className="max-h-96 overflow-y-auto rounded-lg bg-white ring-1 ring-slate-200">
            <Table>
              <thead>
                <tr>
                  <Th>Student ID</Th>
                  <Th>Name</Th>
                  <Th>Mobile (login)</Th>
                  <Th>Temporary password</Th>
                </tr>
              </thead>
              <TBody>
                {result.logins.map((l) => (
                  <Tr key={l.phone}>
                    <Td className="whitespace-nowrap">{l.studentCode}</Td>
                    <Td className="whitespace-nowrap">{l.name}</Td>
                    <Td>{l.phone}</Td>
                    <Td className="font-mono">{l.password}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </div>
        </section>
      ) : null}

      <RowNotes title="Rows not imported" notes={result.errors} />
      <RowNotes title="Skipped rows" notes={result.skipped} />
      <Button type="button" variant="secondary" onClick={onRestart}>
        Import another file
      </Button>
    </div>
  );
}

function ImportFlow({ kind, onRestart }: { kind: ImportKind; onRestart: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [checkedFile, setCheckedFile] = useState<File | null>(null);
  const [checked, check] = useActionState(previewImport, null);
  const [outcome, save, saving] = useActionState(confirmImport, null);

  if (outcome?.result) {
    return (
      <div className="space-y-4">
        <FormMessage state={outcome} />
        <ResultView result={outcome.result} onRestart={onRestart} />
      </div>
    );
  }

  // Choosing a different file makes the preview out of date, so it is hidden.
  const preview = file && file === checkedFile ? checked?.preview : undefined;

  // The same file goes up again, because the server keeps nothing between the two steps.
  function importFile() {
    if (!file) return;
    const formData = new FormData();
    formData.set("kind", kind);
    formData.set("file", file);
    startTransition(() => save(formData));
  }

  return (
    <div className="space-y-4">
      <form action={check} onSubmit={() => setCheckedFile(file)} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="kind" value={kind} />
        <Field label="Filled template (.xlsx, up to 10 MB)" htmlFor={`${kind}-file`} error={checked?.errors?.file} className="min-w-64 flex-1">
          <Input
            id={`${kind}-file`}
            name="file"
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            required
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="py-1.5"
          />
        </Field>
        <SubmitButton variant="secondary" pendingText="Checking...">
          Check file
        </SubmitButton>
      </form>

      <FormMessage state={checked} />

      {preview ? (
        <>
          <p className="text-sm text-slate-600">
            Checked {file?.name}. Nothing has been saved yet.
          </p>
          <PreviewView preview={preview} kind={kind} />
          <FormMessage state={outcome} />
          {preview.valid.length ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" onClick={importFile} disabled={saving}>
                {saving ? "Importing..." : `Import ${plural(preview.valid.length, NOUN[kind])}`}
              </Button>
              {preview.errors.length ? (
                <p className="text-xs text-slate-500">
                  Rows with errors are left out. Fix them and upload the file again later. Rows already imported are skipped.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-slate-600">There is nothing to import from this file.</p>
          )}
        </>
      ) : null}
    </div>
  );
}

// Upload, check, confirm. Starting again remounts the flow, so nothing is left over,
// including the password list.
export function ImportPanel({ kind }: { kind: ImportKind }) {
  const [run, setRun] = useState(0);
  return <ImportFlow key={run} kind={kind} onRestart={() => setRun((n) => n + 1)} />;
}
