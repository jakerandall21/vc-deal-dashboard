"use client";
import { useCallback, useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import { useChartSize } from "./useChartSize";
import { useChartKeyboard } from "./useChartKeyboard";
import { Tooltip } from "./Tooltip";
import { usageHint } from "./svgParts";
import s from "./ChangeHeatmap.module.css";
import type { Formatter } from "./types";
import type { TableSpec } from "./ChartFrame";

export interface HeatmapAxisItem {
  key: string;
  label: string;
}

export interface ChangeHeatmapProps {
  rows: HeatmapAxisItem[];
  columns: HeatmapAxisItem[];
  /** values[r][c]: signed change as a fraction (0.12 = +12%), or null where not defined. */
  values: (number | null)[][];
  label: string;
  /** Header of the row label column, for example "Industry". */
  rowHeader: string;
  /** Formats a signed change, for example 0.12 -> "+12%". */
  formatValue: Formatter;
  /** Magnitude at which the colour scale saturates. Default: largest absolute value rounded up to 10%, capped at 100%. */
  domain?: number;
  onSelect?: (rowKey: string, columnKey: string) => void;
}

const BINS = [-3, -2, -1, 0, 1, 2, 3] as const;
type Bin = (typeof BINS)[number];

function binOf(v: number, domain: number): Bin {
  const t = Math.max(-1, Math.min(1, v / domain));
  return Math.round(t * 3) as Bin;
}

/** Year-on-year change grid with a diverging scale. One tab stop; 2D arrow-key model. */
export function ChangeHeatmap(props: ChangeHeatmapProps) {
  const { rows, columns, values, formatValue, onSelect } = props;
  const { attach: attachRoot, ...size } = useChartSize();
  const { measure } = size;
  const hintId = useId();
  const nCols = columns.length;
  const kb = useChartKeyboard<HTMLTableElement>({
    count: rows.length * nCols,
    columns: nCols,
    isDrillable: (i) => !!onSelect && values[Math.floor(i / nCols)]?.[i % nCols] != null,
    onActivate: (i) => onSelect?.(rows[Math.floor(i / nCols)].key, columns[i % nCols].key),
  });
  const [hover, setHover] = useState<{ i: number; anchor: Anchor } | null>(null);
  const [kbAnchor, setKbAnchor] = useState<Anchor | null>(null);

  const domain = useMemo(() => {
    if (props.domain && props.domain > 0) return props.domain;
    const m = Math.max(0, ...values.flat().map((v) => (v === null || !isFinite(v) ? 0 : Math.abs(v))));
    if (m === 0) return 1;
    // Year-on-year declines cannot pass -100%, so the symmetric scale saturates at 100%
    // unless the caller sets a domain; larger rises read as "+100% or more".
    return Math.min(1, Math.ceil(m / 0.1) * 0.1);
  }, [props.domain, values]);

  // Decide whether printed values fit in a cell at the current width.
  const fit = useMemo(() => {
    const W = size.width;
    if (W <= 0) return { labelW: 0, showText: true };
    // Cells need room for their column header; the row label column takes what is left,
    // up to its natural width, so narrow containers fit without scrolling where possible.
    const cellNeed = Math.max(28, Math.max(...columns.map((c) => measure(c.label, "label", 600))) + 4) + 2;
    const desired = Math.min(Math.max(...rows.map((r) => measure(r.label, "value"))) + 24, Math.max(96, W * 0.38));
    // Never narrower than the longest single word: words are not broken mid-word. If that
    // does not fit, the grid scrolls inside its own container.
    const longestWord = Math.max(...rows.flatMap((r) => r.label.split(/\s+/).map((w) => measure(w, "label")))) + 20;
    const labelW = Math.max(longestWord, Math.min(desired, W - nCols * cellNeed - 8));
    const cellW = (W - labelW) / Math.max(1, nCols);
    const textW = Math.max(...values.flat().map((v) => (v === null ? 0 : measure(formatValue(v), "label"))));
    return { labelW, showText: cellW >= textW + 10 };
  }, [size.width, measure, rows, columns, values, nCols, formatValue]);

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
    // Tooltip position depends on rendered cell geometry, read after layout.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKbAnchor(anchorOf(document.getElementById(markId(kbActive))));
  }, [kbFocused, kbActive, markId, anchorOf, size.width]);

  const cellText = (v: number | null) => (v === null || !isFinite(v) ? "no data" : formatValue(v));
  const cellLabel = (r: number, c: number) => `${rows[r].label}, ${columns[c].label}: ${cellText(values[r]?.[c] ?? null)}`;

  const tipI = hover?.i ?? (kb.focused ? kb.active : null);
  const tipAnchor = hover?.anchor ?? (kb.focused ? kbAnchor : null);

  return (
    <div ref={attachRoot} className={s.root} data-viz-chart="change-heatmap" data-viz-drillable={onSelect ? "true" : "false"} style={{ "--viz-row-label": `${Math.round(fit.labelW)}px` } as CSSProperties}>
      <p id={hintId} className={s.srOnly}>
        {usageHint({ noun: "cells", drillable: !!onSelect, grid: true })}
      </p>
      <div className={s.scroller}>
        <table
          {...kb.containerProps}
          className={s.grid}
          role="grid"
          aria-label={props.label}
          aria-describedby={hintId}
          onPointerLeave={() => setHover(null)}
        >
          <thead>
            <tr>
              <th scope="col" className={s.corner}>
                {props.rowHeader}
              </th>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={s.colHead}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={r.key}>
                <th scope="row" className={s.rowHead}>
                  {r.label}
                </th>
                {columns.map((c, ci) => {
                  const i = ri * nCols + ci;
                  const v = values[ri]?.[ci] ?? null;
                  const missing = v === null || !isFinite(v);
                  const bin = missing ? null : binOf(v, domain);
                  const drill = !!onSelect && !missing;
                  return (
                    <td
                      key={c.key}
                      id={kb.markId(i)}
                      role="gridcell"
                      aria-label={cellLabel(ri, ci)}
                      aria-selected={kb.focused && kb.active === i ? true : undefined}
                      className={`${s.cell} ${missing ? s.missing : s[`b${bin! < 0 ? "n" : "p"}${Math.abs(bin!)}`]} ${drill ? s.drillable : ""} ${kb.focused && kb.active === i ? s.active : ""}`}
                      onPointerEnter={(e) => setHover({ i, anchor: anchorOf(e.currentTarget)! })}
                      onPointerDown={() => kb.setActive(i)}
                      onClick={() => drill && onSelect?.(r.key, c.key)}
                    >
                      <span aria-hidden="true">
                        {missing ? (fit.showText ? "n/a" : "") : fit.showText ? formatValue(v) : v > 0 ? "+" : v < 0 ? "−" : "0"}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className={s.scale} aria-label="Colour scale">
        {BINS.map((b) => (
          <li key={b} className={s.scaleItem}>
            <span className={`${s.scaleSwatch} ${s[`b${b < 0 ? "n" : "p"}${Math.abs(b)}`]}`} aria-hidden="true" />
            {b === -3 ? (
              <span className={s.scaleLabel}>{formatValue(-domain)} or less</span>
            ) : b === 0 ? (
              <span className={s.scaleLabel}>{formatValue(0)}</span>
            ) : b === 3 ? (
              <span className={s.scaleLabel}>{formatValue(domain)} or more</span>
            ) : (
              <span className={s.srOnly}>{formatValue((b / 3) * domain)}</span>
            )}
          </li>
        ))}
      </ul>
      {tipI !== null && tipAnchor && rows[Math.floor(tipI / nCols)] && (
        <Tooltip
          anchor={tipAnchor}
          bounds={size.width}
          title={`${rows[Math.floor(tipI / nCols)].label}, ${columns[tipI % nCols].label}`}
          rows={[{ key: "v", label: "Change", value: cellText(values[Math.floor(tipI / nCols)]?.[tipI % nCols] ?? null) }]}
          notes={
            onSelect && values[Math.floor(tipI / nCols)]?.[tipI % nCols] != null ? [hover ? "Click to open" : "Press Enter to open"] : []
          }
        />
      )}
    </div>
  );
}

type Anchor = { x: number; y: number; width: number; height: number };

/** Table view for ChangeHeatmap. */
export function changeHeatmapTable(opts: {
  rows: HeatmapAxisItem[];
  columns: HeatmapAxisItem[];
  values: (number | null)[][];
  rowHeader: string;
  formatValue: Formatter;
}): TableSpec {
  return {
    columns: [{ key: "r", label: opts.rowHeader }, ...opts.columns.map((c) => ({ key: c.key, label: c.label, numeric: true }))],
    rows: opts.rows.map((r, ri) => ({
      key: r.key,
      cells: [r.label, ...opts.columns.map((_, ci) => {
        const v = opts.values[ri]?.[ci];
        return v === null || v === undefined || !isFinite(v) ? "no data" : opts.formatValue(v);
      })],
    })),
  };
}
