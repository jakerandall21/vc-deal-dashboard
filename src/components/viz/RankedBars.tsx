"use client";
import { useCallback, useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import { useChartSize } from "./useChartSize";
import { useChartKeyboard } from "./useChartKeyboard";
import { Tooltip } from "./Tooltip";
import { usageHint } from "./svgParts";
import s from "./RankedBars.module.css";
import type { Formatter } from "./types";
import type { TableSpec } from "./ChartFrame";

export type RankedVariant = "normal" | "focus" | "context" | "residual";

export interface RankedItem {
  id: string;
  label: string;
  value: number;
  /** Share of the whole (0..1), printed after the value. */
  share?: number;
  /**
   * normal: accent bar. focus: accent bar with a bold label, the subject in focus.
   * context: gray bar. residual: outlined, hatched, never drillable (for example
   * "Deals under $100M").
   */
  variant?: RankedVariant;
  /** Extra line in the tooltip and the accessible label. */
  note?: string;
  /** Set false for an item with nowhere to drill to. Residual items are never drillable. */
  drillable?: boolean;
}

export interface RankedBarsProps {
  items: RankedItem[];
  label: string;
  formatValue: Formatter;
  formatShare?: Formatter;
  onSelect?: (id: string) => void;
  /** Plural noun for the keyboard hint. Default "items". */
  markNoun?: string;
  /** Text appended to residual items' accessible label. */
  residualNote?: string;
  /** Maximum value for the scale; default the largest item. Use to align several charts. */
  max?: number;
}

type Anchor = { x: number; y: number; width: number; height: number };

/** Horizontal bars, ranked by the caller, with direct value and share labels. */
export function RankedBars(props: RankedBarsProps) {
  const { items, formatValue, formatShare, onSelect, residualNote = "Not available for drill-down" } = props;
  const { attach: attachRoot, ...size } = useChartSize();
  const { measure } = size;
  const hintId = useId();
  const drillable = useCallback((i: number) => !!onSelect && !!items[i] && items[i].variant !== "residual" && items[i].drillable !== false, [onSelect, items]);
  const kb = useChartKeyboard({
    count: items.length,
    isDrillable: drillable,
    onActivate: (i) => onSelect?.(items[i].id),
  });
  const [hover, setHover] = useState<{ i: number; anchor: Anchor } | null>(null);
  const [kbAnchor, setKbAnchor] = useState<Anchor | null>(null);

  const max = props.max ?? Math.max(0, ...items.map((d) => d.value));
  const valueText = (d: RankedItem) => formatValue(d.value);
  const shareText = (d: RankedItem) => (formatShare && d.share !== undefined ? formatShare(d.share) : "");
  // Room reserved after the longest bar for its labels, measured with the label tokens.
  const room = useMemo(() => {
    if (size.width <= 0) return 96;
    const w = Math.max(
      0,
      ...items.map((d) => measure(valueText(d), "value", 600) + (shareText(d) ? measure(shareText(d), "label") + 8 : 0)),
    );
    return Math.ceil(w) + 12;
    // valueText/shareText depend only on the formatters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, size.width, measure, formatValue, formatShare]);

  const anchorOf = useCallback(
    (el: Element | null): Anchor | null => {
      const root = size.element;
      if (!el || !root) return null;
      const r = el.getBoundingClientRect();
      const o = root.getBoundingClientRect();
      return { x: r.left - o.left, y: r.top - o.top, width: r.width, height: r.height };
    },
    [size.element],
  );

  const { focused: kbFocused, active: kbActive, markId } = kb;
  useEffect(() => {
    if (!kbFocused || kbActive === null) return;
    // Tooltip position depends on rendered row geometry, read after layout.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKbAnchor(anchorOf(document.getElementById(markId(kbActive))?.querySelector(`.${s.bar}`) ?? null));
  }, [kbFocused, kbActive, markId, anchorOf, size.width]);

  const tipIndex = hover?.i ?? (kb.focused ? kb.active : null);
  const tipAnchor = hover?.anchor ?? (kb.focused ? kbAnchor : null);
  const tip = tipIndex !== null ? items[tipIndex] : null;

  // The option's name comes from its content, so the visible text is always part of the name
  // (WCAG 2.5.3 Label in Name). This adds what the row does not show.
  const hiddenSuffix = (d: RankedItem) => {
    const parts: string[] = [];
    if (shareText(d)) parts.push("of total");
    if (d.note) parts.push(d.note);
    if ((d.variant === "residual" || d.drillable === false) && onSelect) parts.push(residualNote);
    return parts.join(", ");
  };

  return (
    <div ref={attachRoot} className={s.root} data-viz-chart="ranked-bars" data-viz-drillable={onSelect ? "true" : "false"} style={{ "--viz-room": `${room}px` } as CSSProperties}>
      <p id={hintId} className={s.srOnly}>
        {usageHint({ noun: props.markNoun ?? "items", drillable: !!onSelect })}
      </p>
      <div
        {...kb.containerProps}
        className={s.list}
        role="listbox"
        aria-orientation="vertical"
        aria-label={props.label}
        aria-describedby={hintId}
        onPointerLeave={() => setHover(null)}
      >
        {items.map((d, i) => {
          const frac = max > 0 ? Math.max(0, d.value) / max : 0;
          const variant = d.variant ?? "normal";
          return (
            <div
              key={d.id}
              id={kb.markId(i)}
              role="option"
              aria-selected={kb.active === i}
              className={`${s.row} ${s[variant]} ${drillable(i) ? s.drillable : ""} ${kb.focused && kb.active === i ? s.active : ""}`}
              onPointerEnter={(e) => setHover({ i, anchor: anchorOf(e.currentTarget.querySelector(`.${s.bar}`))! })}
              onPointerDown={() => kb.setActive(i)}
              onClick={() => drillable(i) && onSelect?.(d.id)}
            >
              <span className={s.name}>{d.label}</span>{" "}
              <span className={s.track}>
                <span className={s.bar} style={{ "--viz-frac": frac } as CSSProperties} />
                <span className={s.values}>
                  <span className={s.value}>{valueText(d)}</span>
                  {shareText(d) && <> <span className={s.share}>{shareText(d)}</span></>}
                </span>
              </span>
              {hiddenSuffix(d) && <span className={s.srOnly}> {hiddenSuffix(d)}</span>}
            </div>
          );
        })}
      </div>
      {tip && tipAnchor && (
        <Tooltip
          anchor={tipAnchor}
          bounds={size.width}
          title={tip.label}
          rows={[
            { key: "v", label: "Value", value: valueText(tip) },
            ...(shareText(tip) ? [{ key: "s", label: "Share", value: shareText(tip) }] : []),
          ]}
          notes={[
            ...(tip.note ? [tip.note] : []),
            ...((tip.variant === "residual" || tip.drillable === false) && onSelect ? [residualNote] : []),
            ...(tipIndex !== null && drillable(tipIndex) ? [hover ? "Click to open" : "Press Enter to open"] : []),
          ]}
        />
      )}
    </div>
  );
}

/** Table view for RankedBars. */
export function rankedBarsTable(opts: {
  items: RankedItem[];
  nameHeader: string;
  valueHeader: string;
  shareHeader?: string;
  formatValue: Formatter;
  formatShare?: Formatter;
  onSelect?: (id: string) => void;
  hrefFor?: (id: string) => string | undefined;
}): TableSpec {
  const withShare = !!opts.formatShare && opts.items.some((d) => d.share !== undefined);
  return {
    columns: [
      { key: "n", label: opts.nameHeader },
      { key: "v", label: opts.valueHeader, numeric: true },
      ...(withShare ? [{ key: "s", label: opts.shareHeader ?? "Share", numeric: true }] : []),
    ],
    rows: opts.items.map((d) => {
      const can = d.variant !== "residual" && d.drillable !== false;
      const href = can ? opts.hrefFor?.(d.id) : undefined;
      return {
        key: d.id,
        cells: [
          d.label,
          opts.formatValue(d.value),
          ...(withShare ? [d.share !== undefined ? opts.formatShare!(d.share) : ""] : []),
        ],
        action: href
          ? { label: `Open ${d.label}`, href }
          : can && opts.onSelect
            ? { label: `Open ${d.label}`, onSelect: () => opts.onSelect!(d.id) }
            : undefined,
      };
    }),
  };
}
