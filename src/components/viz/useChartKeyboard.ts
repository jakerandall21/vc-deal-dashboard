"use client";
import { useCallback, useEffect, useId, useState, type KeyboardEvent } from "react";

/**
 * One tab stop per chart. The chart's container is the only focusable element; marks are
 * referenced with aria-activedescendant. Each mark must render with `id={markId(i)}`, a role
 * (option or gridcell) and an aria-label that carries its full value text.
 *
 * Keys: arrows move (2D when `columns` is set), Home/End jump to the first/last mark (row
 * start/end in a grid; Ctrl+Home/End for the whole grid), Enter or Space activates a
 * drillable mark, Escape clears the active mark and leaves the chart.
 */
export interface ChartKeyboardOptions {
  count: number;
  /** Set for a 2D grid laid out row by row. */
  columns?: number;
  /** Mark that becomes active when the chart first receives focus. Default 0. */
  initialIndex?: number;
  isDrillable?: (index: number) => boolean;
  onActivate?: (index: number) => void;
}

export function useChartKeyboard<T extends HTMLElement = HTMLDivElement>(opts: ChartKeyboardOptions) {
  const { count, columns, initialIndex = 0, isDrillable, onActivate } = opts;
  const base = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [active, setActive] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);

  const markId = useCallback((i: number) => `${base}-m${i}`, [base]);
  const clamped = active !== null && active >= count ? (count > 0 ? count - 1 : null) : active;

  // Keep the active mark visible inside its own scroll container (wide grids scroll).
  useEffect(() => {
    if (!focused || clamped === null) return;
    const el = document.getElementById(markId(clamped));
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [focused, clamped, markId]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent<T>) => {
      if (count === 0) return;
      const cur = clamped ?? Math.min(Math.max(initialIndex, 0), count - 1);
      const cols = columns && columns > 0 ? columns : 0;
      let next: number | null = null;
      switch (e.key) {
        case "ArrowRight":
          next = cols ? (cur % cols < cols - 1 ? cur + 1 : cur) : Math.min(cur + 1, count - 1);
          break;
        case "ArrowLeft":
          next = cols ? (cur % cols > 0 ? cur - 1 : cur) : Math.max(cur - 1, 0);
          break;
        case "ArrowDown":
          next = cols ? (cur + cols < count ? cur + cols : cur) : Math.min(cur + 1, count - 1);
          break;
        case "ArrowUp":
          next = cols ? (cur - cols >= 0 ? cur - cols : cur) : Math.max(cur - 1, 0);
          break;
        case "Home":
          next = cols && !e.ctrlKey && !e.metaKey ? cur - (cur % cols) : 0;
          break;
        case "End":
          next = cols && !e.ctrlKey && !e.metaKey ? Math.min(cur - (cur % cols) + cols - 1, count - 1) : count - 1;
          break;
        case "Enter":
        case " ":
          e.preventDefault();
          if (clamped !== null && (isDrillable?.(clamped) ?? false)) onActivate?.(clamped);
          return;
        case "Escape":
          e.preventDefault();
          setActive(null);
          e.currentTarget.blur();
          return;
        default:
          return;
      }
      e.preventDefault();
      setActive(next);
    },
    [count, columns, clamped, initialIndex, isDrillable, onActivate],
  );

  const onFocus = useCallback(() => {
    setFocused(true);
    setActive((a) => (a === null && count > 0 ? Math.min(Math.max(initialIndex, 0), count - 1) : a));
  }, [count, initialIndex]);
  const onBlur = useCallback(() => setFocused(false), []);

  return {
    /** Index of the keyboard-active mark, or null. */
    active: clamped,
    /** True while the chart container has focus. */
    focused,
    setActive,
    markId,
    containerProps: {
      tabIndex: 0,
      "aria-activedescendant": focused && clamped !== null ? markId(clamped) : undefined,
      onKeyDown,
      onFocus,
      onBlur,
    },
  };
}
