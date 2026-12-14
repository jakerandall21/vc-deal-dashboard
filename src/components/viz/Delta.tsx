import s from "./Delta.module.css";
import type { Formatter } from "./types";

export interface DeltaProps {
  /** Signed change. null or non-finite renders "n/a". */
  value: number | null;
  /** Formats the magnitude (always called with a non-negative number), for example 0.12 -> "12%". */
  format: Formatter;
  /** Changes with a magnitude at or below this are shown as unchanged. Default 0. */
  threshold?: number;
  /** Appended to the accessible text, for example "vs prior 12 months". */
  context?: string;
  className?: string;
}

/**
 * Signed change in text ink with an arrow glyph, never red or green. Sighted readers get
 * "↑ +12%"; assistive tech gets "up 12%" (plus context).
 */
export function Delta({ value, format, threshold = 0, context, className }: DeltaProps) {
  const cls = `${s.delta} ${className ?? ""}`;
  if (value === null || !isFinite(value)) {
    return (
      <span className={cls}>
        <span aria-hidden="true">n/a</span>
        <span className={s.srOnly}>change not available</span>
      </span>
    );
  }
  const mag = format(Math.abs(value));
  const dir = Math.abs(value) <= threshold ? 0 : value > 0 ? 1 : -1;
  const glyph = dir > 0 ? "↑" : dir < 0 ? "↓" : "→";
  const sign = dir > 0 ? "+" : dir < 0 ? "−" : "";
  const spoken = dir > 0 ? `up ${mag}` : dir < 0 ? `down ${mag}` : `unchanged`;
  return (
    <span className={cls} data-direction={dir > 0 ? "up" : dir < 0 ? "down" : "flat"}>
      <span aria-hidden="true">
        <span className={s.arrow}>{glyph}</span>
        {dir === 0 ? mag : `${sign}${mag}`}
      </span>
      <span className={s.srOnly}>{context ? `${spoken} ${context}` : spoken}</span>
    </span>
  );
}
