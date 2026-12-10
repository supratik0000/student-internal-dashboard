"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";

// React resets a form when its action finishes, even after a failed save, and a plain
// select doesn't survive that. One with a value jumps to its first option while its state
// keeps the real choice, so saving again sends the wrong value. One with a default falls
// back to the first default it had and loses the refilled choice.
export function SelectControl(props: ComponentProps<"select">) {
  const ref = useRef<HTMLSelectElement>(null);
  const { value, defaultValue } = props;

  // A reset goes back to whichever option is marked as the default, so that follows the value.
  useLayoutEffect(() => {
    if (value === undefined) return;
    for (const option of ref.current?.options ?? []) {
      option.defaultSelected = option.value === String(value);
    }
  });

  // A select only reads its default once, so a refilled default needs a new element.
  return <select key={String(defaultValue)} ref={ref} {...props} />;
}
