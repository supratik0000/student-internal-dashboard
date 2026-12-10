"use client";

import { Printer } from "lucide-react";
import { Button } from "./button";

// Hidden on paper. "Save as PDF" in the browser's print dialog gives a PDF file.
export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <Button type="button" onClick={() => window.print()} className="print:hidden">
      <Printer className="size-4" aria-hidden /> {label}
    </Button>
  );
}
