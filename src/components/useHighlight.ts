import { useState } from "react";

// A chart and its adjacent list share the same category ID.
export function useHighlight() {
  const [pointer, point] = useState<string | null>(null);
  const [focus, focusOn] = useState<string | null>(null);
  return (id: string) => ({
    "data-highlight": (pointer ?? focus) === id || undefined,
    onPointerEnter: () => point(id),
    onPointerLeave: () => point(null),
    onFocus: () => focusOn(id),
    onBlur: () => focusOn(null),
  });
}
