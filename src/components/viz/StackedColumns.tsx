"use client";
import { useId, useMemo, useState } from "react";
import { useChartSize } from "./useChartSize";
import { useChartKeyboard } from "./useChartKeyboard";
import { Tooltip, type TooltipRow } from "./Tooltip";
import { Legend, type LegendItem } from "./Legend";
import { KnockoutPattern, YAxis, FocusRing, usageHint, svgId, chartBase as s } from "./svgParts";
import { columnPath, dodge, thinLabels, truncate, valueAxis } from "./layout";
import type { Formatter } from "./types";
import type { TableSpec } from "./ChartFrame";

export interface StackSeries {
  key: string;
  label: string;
}

export interface StackPoint {
  key: string;
  label: string;
  longLabel?: string;
  /** One value per series, in series order (bottom of the stack first). */
  values: number[];
  preliminary?: boolean;
  partial?: boolean;
}

export interface StackedColumnsProps {
  data: StackPoint[];
  /** Up to four ordered series, bottom of the stack first. Extra series are ignored. */
  series: StackSeries[];
  label: string;
  mode?: "absolute" | "percent";
  formatValue: Formatter;
  /** Axis ticks in absolute mode. */
  formatAxis: Formatter;
  /** Shares (0..1): percent-mode axis, tooltips and labels. */
  formatShare: Formatter;
  axisUnit?: string;
  /** "categorical" uses the four categorical hues; "ordinal" a single-hue ramp. */
  ramp?: "categorical" | "ordinal";
  onSelect?: (periodKey: string) => void;
  height?: number;
  markNoun?: string;
  preliminaryNote?: string;
  partialNote?: string;
  partialMarker?: string;
}

const PRELIM_NOTE = "Preliminary: figures for this period are still being added";
const PARTIAL_NOTE = "Partial period: the data does not cover the whole period";
const BAR_MAX = 24;
const GAP = 2; // surface gap between stacked segments

export function StackedColumns(props: StackedColumnsProps) {
  const {
    data,
    mode = "absolute",
    formatValue,
    formatAxis,
    formatShare,
    onSelect,
    height = 260,
    ramp = "categorical",
    partialMarker = "*",
    preliminaryNote = PRELIM_NOTE,
    partialNote = PARTIAL_NOTE,
  } = props;
  const series = props.series.slice(0, 4);
  const { attach: attachRoot, ...size } = useChartSize();
  const { measure, metrics } = size;
  const hintId = useId();
  const patternId = svgId(useId()) + "k";
  const [hover, setHover] = useState<number | null>(null);
  const kb = useChartKeyboard({
    count: data.length,
    initialIndex: data.length - 1,
    isDrillable: () => !!onSelect,
    onActivate: (i) => onSelect?.(data[i].key),
  });
  const fillClass = (j: number) => (ramp === "ordinal" ? [s.o1, s.o2, s.o3, s.o4] : [s.s1, s.s2, s.s3, s.s4])[j];
  const totals = useMemo(() => data.map((d) => series.reduce((a, _, j) => a + Math.max(0, d.values[j] ?? 0), 0)), [data, series]);
  const shown = (i: number, j: number) => {
    const v = Math.max(0, data[i].values[j] ?? 0);
    return mode === "percent" ? (totals[i] > 0 ? v / totals[i] : 0) : v;
  };

  const W = size.width;
  const layout = useMemo(() => {
    if (W <= 0 || data.length === 0) return null;
    const m = metrics;
    const lineH = Math.ceil(m.labelPx * 1.35);
    const fmtTick = mode === "percent" ? formatShare : formatAxis;
    const maxV = mode === "percent" ? 1 : Math.max(0, ...totals);
    const provisional = valueAxis(maxV, height - 60);
    const tickW = Math.max(...provisional.ticks.map((t) => measure(fmtTick(t))), props.axisUnit ? measure(props.axisUnit) : 0);
    const left = Math.ceil(tickW) + 10;

    // End labels for the latest column when there is room on the right.
    const last = data.length - 1;
    const endText = series.map((sr, j) => `${sr.label} ${mode === "percent" ? formatShare(shown(last, j)) : formatValue(shown(last, j))}`);
    const endW = Math.max(...endText.map((t) => measure(t)));
    const withEnd = W >= 520 && endW + 24 <= W * 0.32;
    const right = withEnd ? Math.ceil(endW) + 24 : 4;

    const plotW = Math.max(10, W - left - right);
    const band = plotW / data.length;
    const barW = Math.max(1, Math.min(BAR_MAX, band * 0.68));
    const cx = (i: number) => left + band * i + band / 2;
    const unitH = props.axisUnit ? lineH + 4 : 0;
    const top = unitH + 8;
    const bottom = lineH + 8;
    const plotH = Math.max(40, height - top - bottom);
    const axis = mode === "percent" ? { top: 1, ticks: [0, 0.25, 0.5, 0.75, 1] } : valueAxis(maxV, plotH);
    const y = (v: number) => top + plotH - (v / axis.top) * plotH;
    const baseY = top + plotH;

    const segs = data.map((_, i) => {
      let acc = 0;
      return series.map((__, j) => {
        const v = shown(i, j);
        const y1 = y(acc);
        acc += v;
        const y0 = y(acc);
        return { y0, y1 };
      });
    });

    const xText = data.map((d) => d.label + (d.partial ? partialMarker : ""));
    const required = [last, ...data.flatMap((d, i) => (d.partial ? [i] : []))];
    const showX = thinLabels(
      data.map((_, i) => cx(i)),
      xText.map((t) => measure(t)),
      [left - 6, W],
      10,
      required,
    );

    let ends: { y: number; mid: number; text: string }[] = [];
    if (withEnd) {
      const mids = series.map((_, j) => (segs[last][j].y0 + segs[last][j].y1) / 2);
      const ys = dodge(mids, lineH, top + lineH / 2, baseY - 2);
      ends = series.map((_, j) => ({
        y: ys[j],
        mid: mids[j],
        text: truncate(endText[j], right - 16, (t) => measure(t)),
      }));
    }
    return { left, right, band, barW, cx, y, baseY, top, plotH, axis, lineH, fmtTick, segs, xText, showX, ends, withEnd };
    // shown() depends on data, totals and mode, all listed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W, data, series, totals, mode, height, metrics, measure, formatAxis, formatShare, formatValue, props.axisUnit, partialMarker]);

  const tipIndex = hover ?? (kb.focused ? kb.active : null);
  const swatch = (j: number): LegendItem["swatch"] =>
    (ramp === "ordinal" ? (["ordinal-1", "ordinal-2", "ordinal-3", "ordinal-4"] as const) : (["series-1", "series-2", "series-3", "series-4"] as const))[j];
  // Legend lists the stack top first so it reads in the same order as the columns.
  const legendItems: LegendItem[] = series.map((sr, j) => ({ key: sr.key, label: sr.label, swatch: swatch(j) })).reverse();
  const notes: LegendItem[] = [];
  if (data.some((d) => d.preliminary)) notes.push({ key: "p", label: preliminaryNote, swatch: "preliminary" });
  if (data.some((d) => d.partial)) notes.push({ key: "q", label: partialNote, swatch: { glyph: partialMarker } });

  const markLabel = (i: number) => {
    const d = data[i];
    const parts = series.map((sr, j) => {
      const v = Math.max(0, d.values[j] ?? 0);
      const sh = totals[i] > 0 ? v / totals[i] : 0;
      return `${sr.label} ${formatValue(v)} (${formatShare(sh)})`;
    });
    const flags = [d.preliminary ? "preliminary" : "", d.partial ? "partial period" : ""].filter(Boolean);
    return `${d.longLabel ?? d.label}: total ${formatValue(totals[i])}; ${parts.join("; ")}${flags.length ? "; " + flags.join(", ") : ""}`;
  };

  const tipRows = (i: number): TooltipRow[] =>
    series
      .map((sr, j) => {
        const v = Math.max(0, data[i].values[j] ?? 0);
        const sh = totals[i] > 0 ? v / totals[i] : 0;
        return {
          key: sr.key,
          label: sr.label,
          value: mode === "percent" ? `${formatShare(sh)}  ${formatValue(v)}` : `${formatValue(v)}  ${formatShare(sh)}`,
          swatch: ramp === "categorical" ? ((j + 1) as 1 | 2 | 3 | 4) : undefined,
        };
      })
      .reverse()
      .concat([{ key: "total", label: "Total", value: formatValue(totals[i]), swatch: undefined }]);

  return (
    <div ref={attachRoot} className={s.root} data-viz-chart="stacked-columns" data-viz-drillable={onSelect ? "true" : "false"}>
      <Legend items={legendItems} label="Series" />
      <p id={hintId} className={s.srOnly}>
        {usageHint({ noun: props.markNoun ?? "periods", drillable: !!onSelect })}
      </p>
      <div
        {...kb.containerProps}
        className={s.focusable}
        role="listbox"
        aria-orientation="horizontal"
        aria-label={props.label}
        aria-describedby={hintId}
      >
        {!layout ? (
          <svg className={s.placeholder} width="100%" height={height} role="presentation" />
        ) : (
          <svg className={s.svg} width={W} height={height} role="presentation" onPointerLeave={() => setHover(null)}>
            <defs>
              <KnockoutPattern id={patternId} />
            </defs>
            <YAxis
              ticks={layout.axis.ticks}
              y={layout.y}
              x0={layout.left}
              x1={W - layout.right}
              format={layout.fmtTick}
              unit={mode === "percent" ? undefined : props.axisUnit}
              unitY={metrics.labelPx}
            />
            {tipIndex !== null && (
              <rect className={s.hoverBand} aria-hidden="true" x={layout.left + layout.band * tipIndex} y={layout.top} width={layout.band} height={layout.plotH} />
            )}
            <g aria-hidden="true">
              {data.map((d, i) => {
                const x = layout.cx(i) - layout.barW / 2;
                // Index of the top-most non-empty segment gets the rounded data end.
                let topJ = -1;
                series.forEach((_, j) => shown(i, j) > 0 && (topJ = j));
                return (
                  <g key={d.key}>
                    {series.map((sr, j) => {
                      const sg = layout.segs[i][j];
                      const h = sg.y1 - sg.y0 - (j < topJ ? GAP : 0);
                      if (h <= 0.5) return null;
                      const p = j === topJ ? columnPath(x, sg.y0, layout.barW, sg.y1 - sg.y0, 4) : `M${x},${sg.y0 + GAP}h${layout.barW}v${h}h${-layout.barW}Z`;
                      return (
                        <g key={sr.key}>
                          <path className={fillClass(j)} d={p} />
                          {d.preliminary && <path className={s.knockoutFill} d={p} fill={`url(#${patternId})`} />}
                        </g>
                      );
                    })}
                  </g>
                );
              })}
              <line className={s.baseline} x1={layout.left} x2={W - layout.right} y1={layout.baseY} y2={layout.baseY} />
              {data.map((d, i) =>
                layout.showX[i] ? (
                  <text
                    key={d.key}
                    className={s.xLabel}
                    x={Math.min(Math.max(layout.cx(i), layout.left - 6 + measure(layout.xText[i]) / 2), W - measure(layout.xText[i]) / 2)}
                    y={layout.baseY + layout.lineH + 2}
                    textAnchor="middle"
                  >
                    {layout.xText[i]}
                  </text>
                ) : null,
              )}
              {layout.ends.map((e, j) => {
                const x0 = layout.cx(data.length - 1) + layout.barW / 2 + 3;
                const tx = W - layout.right + 14;
                return (
                  <g key={series[j].key}>
                    <path className={s.leader} d={`M${x0},${e.mid}H${tx - 10}L${tx - 4},${e.y}`} />
                    <text className={s.seriesLabel} x={tx} y={e.y} dy="0.32em">
                      {e.text}
                    </text>
                  </g>
                );
              })}
            </g>
            <g>
              {data.map((d, i) => (
                <rect
                  key={d.key}
                  id={kb.markId(i)}
                  role="option"
                  aria-selected={kb.active === i}
                  aria-label={markLabel(i)}
                  className={`${s.hit} ${onSelect ? s.drillable : ""}`}
                  x={layout.left + layout.band * i}
                  y={layout.top}
                  width={layout.band}
                  height={layout.plotH + layout.lineH + 8}
                  onPointerEnter={() => setHover(i)}
                  onPointerDown={() => kb.setActive(i)}
                  onClick={() => onSelect?.(d.key)}
                />
              ))}
            </g>
            {kb.focused && kb.active !== null && data[kb.active] && (
              <FocusRing
                x={layout.cx(kb.active) - layout.barW / 2}
                y={layout.y(mode === "percent" ? (totals[kb.active] > 0 ? 1 : 0) : totals[kb.active])}
                width={layout.barW}
                height={Math.max(2, layout.baseY - layout.y(mode === "percent" ? (totals[kb.active] > 0 ? 1 : 0) : totals[kb.active]))}
              />
            )}
          </svg>
        )}
      </div>
      {layout && tipIndex !== null && data[tipIndex] && (
        <Tooltip
          anchor={{
            x: layout.cx(tipIndex) - layout.barW / 2,
            y: layout.top,
            width: layout.barW,
            height: layout.plotH,
          }}
          bounds={W}
          title={data[tipIndex].longLabel ?? data[tipIndex].label}
          rows={tipRows(tipIndex)}
          notes={[
            ...(data[tipIndex].preliminary ? [preliminaryNote] : []),
            ...(data[tipIndex].partial ? [partialNote] : []),
            ...(onSelect ? [hover !== null ? "Click to open" : "Press Enter to open"] : []),
          ]}
        />
      )}
      {notes.length > 0 && <Legend className={s.legendRow} items={notes} label="Chart notes" />}
    </div>
  );
}

/** Table view for StackedColumns: one row per period, value and share per series. */
export function stackedColumnsTable(opts: {
  data: StackPoint[];
  series: StackSeries[];
  periodHeader: string;
  formatValue: Formatter;
  formatShare: Formatter;
  onSelect?: (periodKey: string) => void;
}): TableSpec {
  const series = opts.series.slice(0, 4);
  return {
    columns: [
      { key: "p", label: opts.periodHeader },
      ...series.map((sr) => ({ key: sr.key, label: sr.label, numeric: true })),
      { key: "t", label: "Total", numeric: true },
    ],
    rows: opts.data.map((d) => {
      const tot = series.reduce((a, _, j) => a + Math.max(0, d.values[j] ?? 0), 0);
      const flag = [d.preliminary ? "preliminary" : "", d.partial ? "partial" : ""].filter(Boolean).join(", ");
      return {
        key: d.key,
        cells: [
          `${d.longLabel ?? d.label}${flag ? ` (${flag})` : ""}`,
          ...series.map((_, j) => {
            const v = Math.max(0, d.values[j] ?? 0);
            return `${opts.formatValue(v)} (${opts.formatShare(tot > 0 ? v / tot : 0)})`;
          }),
          opts.formatValue(tot),
        ],
        action: opts.onSelect ? { label: `Open ${d.longLabel ?? d.label}`, onSelect: () => opts.onSelect!(d.key) } : undefined,
      };
    }),
  };
}
