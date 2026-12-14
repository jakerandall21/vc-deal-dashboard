"use client";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import s from "./Tooltip.module.css";

export interface TooltipRow {
  key: string;
  label: string;
  value: string;
  /** Series key shown as a short line in the series colour: "accent", "context" or 1..4. */
  swatch?: "accent" | "context" | 1 | 2 | 3 | 4;
}

export interface TooltipProps {
  /** Rectangle of the mark, in px relative to the positioned chart root. */
  anchor: { x: number; y: number; width: number; height: number };
  /** Width of the positioned chart root, used to keep the tooltip inside it. */
  bounds: number;
  title: string;
  rows: TooltipRow[];
  notes?: ReactNode[];
}

const GAP = 8;

/**
 * Hover and keyboard-focus readout. Purely visual: aria-hidden and never a live region,
 * because the same text is on the active mark's aria-label and in the table view.
 * Placement prefers above the mark, then right, then left, clamped to the chart root.
 */
export function Tooltip({ anchor, bounds, title, rows, notes }: TooltipProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const clampX = (x: number) => Math.max(0, Math.min(x, Math.max(0, bounds - w)));
    let next: { left: number; top: number };
    if (anchor.y - h - GAP >= 0) {
      next = { left: clampX(anchor.x + anchor.width / 2 - w / 2), top: anchor.y - h - GAP };
    } else if (anchor.x + anchor.width + GAP + w <= bounds) {
      next = { left: anchor.x + anchor.width + GAP, top: Math.max(0, anchor.y) };
    } else if (anchor.x - GAP - w >= 0) {
      next = { left: anchor.x - GAP - w, top: Math.max(0, anchor.y) };
    } else {
      next = { left: clampX(anchor.x + anchor.width / 2 - w / 2), top: anchor.y + anchor.height + GAP };
    }
    // Measuring the rendered tooltip is the only way to place it; this runs before paint.
    setPos((p) => (p && p.left === next.left && p.top === next.top ? p : next));
  }, [anchor.x, anchor.y, anchor.width, anchor.height, bounds, title, rows.length, notes?.length]);

  return (
    <div
      ref={ref}
      className={s.tip}
      aria-hidden="true"
      data-viz-tooltip=""
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" }}
    >
      <div className={s.title}>{title}</div>
      {rows.length > 0 && (
        <dl className={s.rows}>
          {rows.map((r) => (
            <div key={r.key} className={s.row}>
              <dt className={s.label}>
                {r.swatch !== undefined && <span className={`${s.key} ${s[`key-${r.swatch}`] ?? ""}`} />}
                {r.label}
              </dt>
              <dd className={s.value}>{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {notes?.map((n, i) => (
        <p key={i} className={s.note}>
          {n}
        </p>
      ))}
    </div>
  );
}
