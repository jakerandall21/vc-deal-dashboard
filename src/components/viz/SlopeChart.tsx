"use client";
import { useId, useMemo, useState } from "react";
import { scaleLinear } from "d3-scale";
import { useChartSize } from "./useChartSize";
import { useChartKeyboard } from "./useChartKeyboard";
import { Tooltip } from "./Tooltip";
import { usageHint, chartBase as s } from "./svgParts";
import { dodge, truncate } from "./layout";
import type { Formatter, MarkVariant } from "./types";
import type { TableSpec } from "./ChartFrame";

export interface SlopeItem {
  id: string;
  label: string;
  from: number;
  to: number;
  variant?: MarkVariant;
}

export interface SlopeChartProps {
  items: SlopeItem[];
  /** Labels of the two periods, for example ["2019", "2025"]. */
  periods: [string, string];
  label: string;
  formatValue: Formatter;
  /** Formats the change (to minus from), for example "+3.1 pts". */
  formatChange?: Formatter;
  onSelect?: (id: string) => void;
  /** Minimum height; grows with the number of items so end labels never collide. */
  height?: number;
  /** Start the value scale at zero. Default false (the slope is the message). */
  zeroBased?: boolean;
  markNoun?: string;
}

const DOT_R = 4;

export function SlopeChart(props: SlopeChartProps) {
  const { items, periods, formatValue, formatChange, onSelect, zeroBased = false } = props;
  const { attach: attachRoot, ...size } = useChartSize();
  const { measure, metrics } = size;
  const hintId = useId();
  const [hover, setHover] = useState<number | null>(null);
  // Keyboard order: by end value, largest first, which matches the right-hand labels.
  const order = useMemo(() => items.map((_, i) => i).sort((a, b) => items[b].to - items[a].to), [items]);
  const kb = useChartKeyboard({
    count: items.length,
    isDrillable: () => !!onSelect,
    onActivate: (k) => onSelect?.(items[order[k]].id),
  });

  const W = size.width;
  const lineH = Math.ceil(metrics.labelPx * 1.4);
  const height = Math.max(props.height ?? 280, items.length * (lineH + 2) + lineH * 2 + 24);

  const layout = useMemo(() => {
    if (W <= 0 || items.length === 0) return null;
    const leftText = items.map((d) => formatValue(d.from));
    const leftW = Math.max(...leftText.map((t) => measure(t))) + 14;
    const rightRaw = items.map((d) => `${formatValue(d.to)}  ${d.label}`);
    const rightMax = Math.max(...rightRaw.map((t) => measure(t))) + 14;
    const minPlot = Math.min(160, W * 0.3);
    const rightW = Math.min(rightMax, W - leftW - minPlot);
    const x0 = leftW;
    // Slopes read best when the run is not much longer than the rise: cap the run.
    const x1 = Math.min(W - rightW, x0 + Math.max(minPlot, 480));
    const rightText = rightRaw.map((t) => truncate(t, rightW - 14, (u) => measure(u)));
    // Period labels sit over their axes, kept inside the chart; when they would collide
    // (long labels on a narrow chart) the second one drops to its own line.
    const pw = periods.map((t) => measure(t, "label", 600));
    const clampX = (x: number, w: number) => Math.min(Math.max(x, w / 2), Math.max(w / 2, W - w / 2));
    const p0x = clampX(x0, pw[0]);
    const p1x = clampX(x1, pw[1]);
    const stacked = p0x + pw[0] / 2 + 8 > p1x - pw[1] / 2;
    const top = (stacked ? 2 * lineH : lineH) + 14;
    const bottom = 8;
    const vals = items.flatMap((d) => [d.from, d.to]);
    const lo = zeroBased ? 0 : Math.min(...vals);
    const hi = Math.max(...vals);
    const y = scaleLinear()
      .domain(lo === hi ? [lo - 1, hi + 1] : [lo, hi])
      .range([height - bottom - lineH / 2, top + lineH / 2]);
    const ly = dodge(items.map((d) => y(d.from)), lineH, top + lineH / 2, height - bottom - lineH / 2);
    const ry = dodge(items.map((d) => y(d.to)), lineH, top + lineH / 2, height - bottom - lineH / 2);
    return { x0, x1, y, ly, ry, leftText, rightText, top, p0x, p1x, p1y: stacked ? 2 * lineH : lineH };
  }, [W, items, measure, formatValue, zeroBased, height, lineH, periods]);

  const kOf = (i: number) => order.indexOf(i);
  const activeItem = kb.focused && kb.active !== null ? order[kb.active] : null;
  const tipItem = hover ?? activeItem;

  const ariaLabel = (d: SlopeItem) =>
    `${d.label}: ${formatValue(d.from)} in ${periods[0]}, ${formatValue(d.to)} in ${periods[1]}${formatChange ? `, change ${formatChange(d.to - d.from)}` : ""}`;

  const rank = (v: MarkVariant | undefined) => (v === "context" ? 0 : v === "focus" ? 2 : 1);
  const drawOrder = items.map((_, i) => i).sort((a, b) => rank(items[a].variant) - rank(items[b].variant));

  return (
    <div ref={attachRoot} className={s.root} data-viz-chart="slope" data-viz-drillable={onSelect ? "true" : "false"}>
      <p id={hintId} className={s.srOnly}>
        {usageHint({ noun: props.markNoun ?? "items", drillable: !!onSelect })}
      </p>
      <div
        {...kb.containerProps}
        className={s.focusable}
        role="listbox"
        aria-orientation="vertical"
        aria-label={props.label}
        aria-describedby={hintId}
      >
        {!layout ? (
          <svg className={s.placeholder} width="100%" height={height} role="presentation" />
        ) : (
          <svg className={s.svg} width={W} height={height} role="presentation" onPointerLeave={() => setHover(null)}>
            <g aria-hidden="true">
              <text className={s.periodLabel} x={layout.p0x} y={lineH} textAnchor="middle">
                {periods[0]}
              </text>
              <text className={s.periodLabel} x={layout.p1x} y={layout.p1y} textAnchor="middle">
                {periods[1]}
              </text>
              <line className={s.grid} x1={layout.x0} x2={layout.x0} y1={layout.top} y2={height - 4} />
              <line className={s.grid} x1={layout.x1} x2={layout.x1} y1={layout.top} y2={height - 4} />
            </g>
            {drawOrder.map((i) => {
              const d = items[i];
              const k = kOf(i);
              const ctx = d.variant === "context";
              const strong = d.variant === "focus" || tipItem === i;
              const ya = layout.y(d.from);
              const yb = layout.y(d.to);
              const isActive = activeItem === i;
              return (
                <g
                  key={d.id}
                  id={kb.markId(k)}
                  role="option"
                  aria-selected={kb.active === k}
                  aria-posinset={k + 1}
                  aria-setsize={items.length}
                  aria-label={ariaLabel(d)}
                  className={onSelect ? s.drillable : undefined}
                  onPointerEnter={() => setHover(i)}
                  onPointerDown={() => kb.setActive(k)}
                  onClick={() => onSelect?.(d.id)}
                >
                  <g aria-hidden="true">
                    {isActive && (
                      <>
                        <line className={s.ringLine} x1={layout.x0} y1={ya} x2={layout.x1} y2={yb} />
                        <line className={s.ringLineHalo} x1={layout.x0} y1={ya} x2={layout.x1} y2={yb} />
                      </>
                    )}
                    <line className={`${s.line} ${ctx ? s.lineContext : ""} ${strong ? s.lineFocus : ""}`} x1={layout.x0} y1={ya} x2={layout.x1} y2={yb} />
                    <circle className={`${s.dot} ${ctx ? s.dotContext : ""}`} cx={layout.x0} cy={ya} r={DOT_R} />
                    <circle className={`${s.dot} ${ctx ? s.dotContext : ""}`} cx={layout.x1} cy={yb} r={DOT_R} />
                    {Math.abs(layout.ly[i] - ya) > 2 && <path className={s.leader} d={`M${layout.x0 - DOT_R - 2},${ya}L${layout.x0 - 10},${layout.ly[i]}`} />}
                    {Math.abs(layout.ry[i] - yb) > 2 && <path className={s.leader} d={`M${layout.x1 + DOT_R + 2},${yb}L${layout.x1 + 10},${layout.ry[i]}`} />}
                  </g>
                  <line className={s.lineHit} x1={layout.x0} y1={ya} x2={layout.x1} y2={yb} />
                  <rect className={s.hit} x={layout.x1 + 8} y={layout.ry[i] - lineH / 2} width={Math.max(0, Math.min(W - layout.x1 - 8, measure(layout.rightText[i]) + 8))} height={lineH} />
                </g>
              );
            })}
            {/* End labels sit outside the options, so each option's name (which starts with the
                series name) is not contradicted by text inside it. The hit areas above cover them. */}
            <g aria-hidden="true" pointerEvents="none">
              {items.map((d, i) => {
                const strong = d.variant === "focus" || tipItem === i;
                return (
                  <g key={d.id}>
                    <text className={`${s.seriesLabel} ${strong ? s.endLabelStrong : ""}`} x={layout.x0 - 12} y={layout.ly[i]} dy="0.32em" textAnchor="end">
                      {layout.leftText[i]}
                    </text>
                    <text className={`${s.seriesLabel} ${strong ? s.endLabelStrong : ""}`} x={layout.x1 + 12} y={layout.ry[i]} dy="0.32em">
                      {layout.rightText[i]}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        )}
      </div>
      {layout && tipItem !== null && items[tipItem] && (
        <Tooltip
          anchor={{
            x: layout.x0,
            y: Math.min(layout.y(items[tipItem].from), layout.y(items[tipItem].to)),
            width: layout.x1 - layout.x0,
            height: Math.abs(layout.y(items[tipItem].from) - layout.y(items[tipItem].to)) + 1,
          }}
          bounds={W}
          title={items[tipItem].label}
          rows={[
            { key: "a", label: periods[0], value: formatValue(items[tipItem].from) },
            { key: "b", label: periods[1], value: formatValue(items[tipItem].to) },
            ...(formatChange ? [{ key: "c", label: "Change", value: formatChange(items[tipItem].to - items[tipItem].from) }] : []),
          ]}
          notes={onSelect ? [hover !== null ? "Click to open" : "Press Enter to open"] : []}
        />
      )}
    </div>
  );
}

/** Table view for SlopeChart. */
export function slopeChartTable(opts: {
  items: SlopeItem[];
  periods: [string, string];
  nameHeader: string;
  formatValue: Formatter;
  formatChange?: Formatter;
  onSelect?: (id: string) => void;
}): TableSpec {
  const rows = [...opts.items].sort((a, b) => b.to - a.to);
  return {
    columns: [
      { key: "n", label: opts.nameHeader },
      { key: "a", label: opts.periods[0], numeric: true },
      { key: "b", label: opts.periods[1], numeric: true },
      ...(opts.formatChange ? [{ key: "c", label: "Change", numeric: true }] : []),
    ],
    rows: rows.map((d) => ({
      key: d.id,
      cells: [d.label, opts.formatValue(d.from), opts.formatValue(d.to), ...(opts.formatChange ? [opts.formatChange(d.to - d.from)] : [])],
      action: opts.onSelect ? { label: `Open ${d.label}`, onSelect: () => opts.onSelect!(d.id) } : undefined,
    })),
  };
}
