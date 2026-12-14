"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import s from "./CoverageTag.module.css";

export type CoverageVariant = "all" | "large";

export interface CoverageTagProps {
  /** "all": totals from pivots of every deal size. "large": individual deals of $100M or more. */
  variant: CoverageVariant;
  /** Extra detail for the large variant, for example "58% of capital in this scope". */
  detail?: string;
  /** Overrides the default explanation text. */
  explanation?: ReactNode;
  className?: string;
}

const LABEL: Record<CoverageVariant, string> = { all: "All deals", large: "$100M+ deals" };
const EXPLAIN: Record<CoverageVariant, string> = {
  all: "Totals from PitchBook pivot tables, which cover deals of every size.",
  large: "Built from individual deal records of $100M or more. Smaller deals are not included, so totals are lower than for all deals.",
};

/**
 * Small text tag naming the data coverage of a panel. The tag is a disclosure button: its
 * explanation opens below it, reachable by keyboard and screen reader (no title attribute).
 */
export function CoverageTag({ variant, detail, explanation, className }: CoverageTagProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  return (
    <span
      ref={rootRef}
      className={`${s.root} ${className ?? ""}`}
      data-variant={variant}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
          btnRef.current?.focus();
        }
      }}
    >
      <button
        ref={btnRef}
        type="button"
        className={s.tag}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={s.srOnly}>Coverage: </span>
        <span className={s.mark} aria-hidden="true" />
        {LABEL[variant]}
        {variant === "large" && detail && <span className={s.detail}>{detail}</span>}
        <span className={s.info} aria-hidden="true">
          i
        </span>
        <span className={s.srOnly}>, about this coverage</span>
      </button>
      <span id={panelId} className={s.panel} hidden={!open}>
        {explanation ?? EXPLAIN[variant]}
      </span>
    </span>
  );
}
