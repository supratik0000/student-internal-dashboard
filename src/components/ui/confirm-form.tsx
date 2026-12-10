"use client";

import type { ComponentProps } from "react";

// A form that asks for confirmation before running its action.
export function ConfirmForm({
  confirmText,
  ...props
}: ComponentProps<"form"> & { confirmText: string }) {
  return (
    <form
      {...props}
      onSubmit={(e) => {
        if (!confirm(confirmText)) e.preventDefault();
      }}
    />
  );
}
