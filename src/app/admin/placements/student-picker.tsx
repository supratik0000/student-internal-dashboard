"use client";

import { useRef, useState, useTransition } from "react";
import type { FormState } from "@/lib/validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { searchStudents, type StudentMatch } from "./actions";

// Search box that fills a hidden studentId field. The placement and library forms share it.
export function StudentPicker({ id, state, initial }: { id: string; state: FormState; initial?: StudentMatch }) {
  const [picked, setPicked] = useState(initial ?? null);
  const [term, setTerm] = useState("");
  const [found, setFound] = useState<{ rows: StudentMatch[]; more: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [searching, startSearch] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(0);

  // A successful add clears the choice along with the rest of the form. A failed save keeps it.
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    if (state?.ok && !initial) {
      setPicked(null);
      setTerm("");
      setFound(null);
    }
  }

  function onType(value: string) {
    setTerm(value);
    setFailed(false);
    clearTimeout(timer.current);
    const ticket = ++latest.current;
    const query = value.trim();
    if (query.length < 2) {
      setFound(null);
      return;
    }
    timer.current = setTimeout(() => {
      startSearch(async () => {
        try {
          const result = await searchStudents(query);
          if (ticket === latest.current) setFound(result);
        } catch {
          if (ticket === latest.current) setFailed(true);
        }
      });
    }, 250);
  }

  if (picked) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-1.5 ring-1 ring-inset ring-slate-200">
        <input type="hidden" name="studentId" value={picked.id} />
        <span className="min-w-0 text-sm">
          <span className="block truncate font-medium text-slate-900">{picked.name}</span>
          <span className="block truncate text-xs text-slate-500">
            {picked.studentCode ?? "No student ID"} · {picked.phone}
          </span>
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => setPicked(null)}>Change</Button>
      </div>
    );
  }

  return (
    <div>
      <input type="hidden" name="studentId" value="" />
      <Input
        id={id}
        type="search"
        value={term}
        autoComplete="off"
        placeholder="Type a name, mobile or student ID"
        onChange={(e) => onType(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
      />
      {searching ? <p className="mt-1 text-xs text-slate-500">Searching...</p> : null}
      {failed ? <p className="mt-1 text-xs text-red-600">The search did not work. Please try again.</p> : null}
      {found && !searching ? (
        found.rows.length ? (
          <ul className="mt-1 divide-y divide-slate-100 rounded-lg bg-white ring-1 ring-inset ring-slate-200">
            {found.rows.map((st) => (
              <li key={st.id}>
                <button
                  type="button"
                  onClick={() => setPicked(st)}
                  className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                >
                  <span className="block truncate font-medium text-slate-900">{st.name}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {st.studentCode ?? "No student ID"} · {st.phone}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-xs text-slate-500">No active or completed student matches that.</p>
        )
      ) : null}
      {found?.more && !searching ? (
        <p className="mt-1 text-xs text-slate-500">More students match. Keep typing to narrow the list.</p>
      ) : null}
    </div>
  );
}
