"use client";

import { useEffect, useRef } from "react";
import type { FormState } from "@/lib/validation";

// Clears a form after a successful save. Attach the returned ref to the <form>.
export function useResetOnSuccess(state: FormState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return ref;
}
