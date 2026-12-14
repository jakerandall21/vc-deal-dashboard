"use client";
import s from "./Legend.module.css";

export type LegendSwatch =
  | "accent"
  | "context"
  | "series-1"
  | "series-2"
  | "series-3"
  | "series-4"
  | "ordinal-1"
  | "ordinal-2"
  | "ordinal-3"
  | "ordinal-4"
  | "preliminary"
  | "residual"
  | "line"
  | "line-context"
  | { glyph: string };

export interface LegendItem {
  key: string;
  label: string;
  swatch: LegendSwatch;
}

export interface LegendProps {
  items: LegendItem[];
  /** Accessible name of the list. Default "Legend". */
  label?: string;
  className?: string;
}

const CLASS: Record<Exclude<LegendSwatch, { glyph: string }>, string> = {
  accent: s.accent,
  context: s.context,
  "series-1": s.s1,
  "series-2": s.s2,
  "series-3": s.s3,
  "series-4": s.s4,
  "ordinal-1": s.o1,
  "ordinal-2": s.o2,
  "ordinal-3": s.o3,
  "ordinal-4": s.o4,
  preliminary: s.preliminary,
  residual: s.residual,
  line: s.line,
  "line-context": s.lineContext,
};

/** Static legend: a list of swatches with text labels. Text always in text ink. */
export function Legend({ items, label = "Legend", className }: LegendProps) {
  if (items.length === 0) return null;
  return (
    <ul className={`${s.legend} ${className ?? ""}`} aria-label={label}>
      {items.map((it) => (
        <li key={it.key} className={s.item}>
          {typeof it.swatch === "object" ? (
            <span className={s.glyph} aria-hidden="true">
              {it.swatch.glyph}
            </span>
          ) : (
            <span className={`${s.swatch} ${CLASS[it.swatch]}`} aria-hidden="true" />
          )}
          <span>{it.label}</span>
        </li>
      ))}
    </ul>
  );
}
