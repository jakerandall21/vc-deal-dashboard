"use client";
import { useId, useMemo, useState } from "react";
import { useChartSize } from "./useChartSize";
import { useChartKeyboard } from "./useChartKeyboard";
import { Tooltip } from "./Tooltip";
import { Legend, type LegendItem } from "./Legend";
import { KnockoutPattern, YAxis, FocusRing, usageHint, svgId, chartBase as s } from "./svgParts";
import { columnPath, placeAnnotations, thinLabels, truncate, valueAxis } from "./layout";
import type { Formatter } from "./types";
import type { TableSpec } from "./ChartFrame";

export interface TimePoint {
  key: string;
  /** Axis label, short (for example "Q3 24"). */
  label: string;
  /** Full period name for assistive tech and the tooltip (for example "2024 Q3"). Default: label. */
  longLabel?: string;
  value: number;
  /** Data for this period is still being added: drawn with a hatch texture. */
  preliminary?: boolean;
  /** Period is not complete: marked in its axis label. */
  partial?: boolean;
}

export interface TimeAnnotation {
  /** Key of the period the annotation points at. */
  key: string;
  label: string;
}

export interface TimeColumnsProps {
  data: TimePoint[];
  /** Accessible name of the chart, for example "Capital invested by quarter". */
  label: string;
  /** Name of the measure, shown in the tooltip, for example "Capital". */
  valueName: string;
  formatValue: Formatter;
  formatAxis: Formatter;
  /** Unit shown above the value axis, for example "$B". */
  axisUnit?: string;
  annotations?: TimeAnnotation[];
  onSelect?: (periodKey: string) => void;
  /** Which columns carry a direct value label. Default "last". */
  valueLabels?: "last" | "max-and-last" | "none";
  height?: number;
  /** Plural noun for the keyboard hint. Default "periods". */
  markNoun?: string;
  preliminaryNote?: string;
  partialNote?: string;
  /** Marker appended to partial period labels. Default "*". */
  partialMarker?: string;
}

const PRELIM_NOTE = "Preliminary: figures for this period are still being added";
const PARTIAL_NOTE = "Partial period: the data does not cover the whole period";
const BAR_MAX = 24;
const MAX_LANES = 3;

/** Single series of columns by period. */
export function TimeColumns(props: TimeColumnsProps) {
  const {
    data,
    formatValue,
    formatAxis,
    onSelect,
    valueLabels = "last",
    height = 240,
    partialMarker = "*",
    preliminaryNote = PRELIM_NOTE,
    partialNote = PARTIAL_NOTE,
  } = props;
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

  const annByKey = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const a of props.annotations ?? []) m.set(a.key, [...(m.get(a.key) ?? []), a.label]);
    return m;
  }, [props.annotations]);

  const W = size.width;
  const layout = useMemo(() => {
    if (W <= 0 || data.length === 0) return null;
    const m = metrics;
    const lineH = Math.ceil(m.labelPx * 1.35);
    const maxV = Math.max(0, ...data.map((d) => d.value));
    // First pass for tick widths uses a provisional plot height.
    const provisional = valueAxis(maxV, height - 60);
    const tickW = Math.max(...provisional.ticks.map((t) => measure(formatAxis(t))), props.axisUnit ? measure(props.axisUnit) : 0);
    const left = Math.ceil(tickW) + 10;
    const right = 4;
    const plotW = Math.max(10, W - left - right);
    const band = plotW / data.length;
    const barW = Math.max(1, Math.min(BAR_MAX, band * 0.68));
    const cx = (i: number) => left + band * i + band / 2;

    // Annotations above the plot, in lanes.
    const annList = (props.annotations ?? [])
      .map((a) => ({ a, i: data.findIndex((d) => d.key === a.key) }))
      .filter((x) => x.i >= 0);
    const maxAnnW = Math.max(40, W - 8);
    const annText = annList.map(({ a }) => truncate(a.label, maxAnnW, (t) => measure(t)));
    const placed = placeAnnotations(
      annList.map(({ i }, k) => ({ anchor: cx(i), width: measure(annText[k]) })),
      [0, W],
      MAX_LANES,
      8,
    );
    const lanes = placed.reduce((n, p) => (p ? Math.max(n, p.lane + 1) : n), 0);

    const unitH = props.axisUnit ? lineH + 4 : 0;
    const annH = lanes * lineH + (lanes ? 6 : 0);
    const headroom = valueLabels === "none" ? 6 : Math.ceil(m.valuePx * 1.4);
    const top = unitH + annH + headroom;
    const bottom = lineH + 8;
    const plotH = Math.max(40, height - top - bottom);
    const axis = valueAxis(maxV, plotH);
    const y = (v: number) => top + plotH - (v / axis.top) * plotH;
    const baseY = top + plotH;

    // Axis labels: partial periods and the latest period always shown; others thinned.
    const xText = data.map((d) => d.label + (d.partial ? partialMarker : ""));
    const required = [data.length - 1, ...data.flatMap((d, i) => (d.partial ? [i] : []))];
    const showX = thinLabels(
      data.map((_, i) => cx(i)),
      xText.map((t) => measure(t)),
      [left - 6, W],
      10,
      required,
    );

    // Direct value labels.
    const labelled = new Set<number>();
    if (valueLabels !== "none") labelled.add(data.length - 1);
    if (valueLabels === "max-and-last") {
      let mi = 0;
      data.forEach((d, i) => d.value > data[mi].value && (mi = i));
      const a = cx(mi);
      const b = cx(data.length - 1);
      const wa = measure(formatValue(data[mi].value), "value", 600);
      const wb = measure(formatValue(data[data.length - 1].value), "value", 600);
      if (Math.abs(a - b) > (wa + wb) / 2 + 8) labelled.add(mi);
    }

    return { left, right, plotW, band, barW, cx, y, baseY, top, plotH, axis, lineH, unitH, xText, showX, labelled, annList, annText, placed, annH };
  }, [W, data, height, metrics, measure, formatAxis, formatValue, props.axisUnit, props.annotations, valueLabels, partialMarker]);

  const tipIndex = hover ?? (kb.focused ? kb.active : null);
  const legendItems: LegendItem[] = [];
  if (data.some((d) => d.preliminary)) legendItems.push({ key: "p", label: preliminaryNote, swatch: "preliminary" });
  if (data.some((d) => d.partial)) legendItems.push({ key: "q", label: partialNote, swatch: { glyph: partialMarker } });

  const markLabel = (d: TimePoint) => {
    const parts = [`${d.longLabel ?? d.label}: ${formatValue(d.value)}`];
    if (d.preliminary) parts.push("preliminary");
    if (d.partial) parts.push("partial period");
    const ann = annByKey.get(d.key);
    if (ann) parts.push(`note: ${ann.join("; ")}`);
    return parts.join(", ");
  };

  return (
    <div ref={attachRoot} className={s.root} data-viz-chart="time-columns" data-viz-drillable={onSelect ? "true" : "false"}>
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
              format={formatAxis}
              unit={props.axisUnit}
              unitY={metrics.labelPx}
            />
            {tipIndex !== null && (
              <rect
                className={s.hoverBand}
                aria-hidden="true"
                x={layout.left + layout.band * tipIndex}
                y={layout.top}
                width={layout.band}
                height={layout.plotH}
              />
            )}
            <g aria-hidden="true">
              {data.map((d, i) => {
                const x = layout.cx(i) - layout.barW / 2;
                const yTop = layout.y(Math.max(0, d.value));
                const h = layout.baseY - yTop;
                const path = columnPath(x, yTop, layout.barW, h, metrics.barRadius);
                return (
                  <g key={d.key}>
                    <path className={s.mark} d={path} />
                    {d.preliminary && <path className={s.knockoutFill} d={path} fill={`url(#${patternId})`} />}
                  </g>
                );
              })}
              {/* re-draw baseline over the columns */}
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
              {[...layout.labelled].map((i) => {
                const t = formatValue(data[i].value);
                const w = measure(t, "value", 600);
                const x = Math.min(Math.max(layout.cx(i), layout.left + w / 2), W - w / 2);
                return (
                  <text key={i} className={s.valueLabel} x={x} y={layout.y(data[i].value) - 6} textAnchor="middle">
                    {t}
                  </text>
                );
              })}
              {layout.annList.map(({ i }, k) => {
                const p = layout.placed[k];
                if (!p) return null;
                const textY = layout.unitH + (layout.annH - 6) - p.lane * layout.lineH - 4;
                const leaderTop = textY + 4;
                const colTop = layout.y(data[i].value) - (layout.labelled.has(i) ? metrics.valuePx * 1.4 : 3);
                return (
                  <g key={k}>
                    {colTop > leaderTop && <line className={s.leader} x1={layout.cx(i)} x2={layout.cx(i)} y1={leaderTop} y2={colTop} />}
                    <text className={s.annotation} x={p.x0} y={textY}>
                      {layout.annText[k]}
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
                  aria-label={markLabel(d)}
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
                y={layout.y(Math.max(0, data[kb.active].value))}
                width={layout.barW}
                height={Math.max(2, layout.baseY - layout.y(Math.max(0, data[kb.active].value)))}
              />
            )}
          </svg>
        )}
      </div>
      {layout && tipIndex !== null && data[tipIndex] && (
        <Tooltip
          anchor={{
            x: layout.cx(tipIndex) - layout.barW / 2,
            y: layout.y(Math.max(0, data[tipIndex].value)),
            width: layout.barW,
            height: layout.baseY - layout.y(Math.max(0, data[tipIndex].value)),
          }}
          bounds={W}
          title={data[tipIndex].longLabel ?? data[tipIndex].label}
          rows={[{ key: "v", label: props.valueName, value: formatValue(data[tipIndex].value), swatch: "accent" }]}
          notes={[
            ...(annByKey.get(data[tipIndex].key) ?? []),
            ...(data[tipIndex].preliminary ? [preliminaryNote] : []),
            ...(data[tipIndex].partial ? [partialNote] : []),
            ...(onSelect ? [hover !== null ? "Click to open" : "Press Enter to open"] : []),
          ]}
        />
      )}
      {legendItems.length > 0 && <Legend className={s.legendRow} items={legendItems} label="Chart notes" />}
      {layout && layout.placed.some((p) => p === null) && (
        <p className={s.chartNote}>
          {layout.placed.filter((p) => p === null).length} of {layout.placed.length} labels do not fit at this width. They are in the tooltips and the table view.
        </p>
      )}
    </div>
  );
}

/** Table view for TimeColumns, for ChartFrame's "View as table". */
export function timeColumnsTable(opts: {
  data: TimePoint[];
  periodHeader: string;
  valueHeader: string;
  formatValue: Formatter;
  annotations?: TimeAnnotation[];
  onSelect?: (periodKey: string) => void;
  actionLabel?: (p: TimePoint) => string;
}): TableSpec {
  const ann = new Map<string, string[]>();
  for (const a of opts.annotations ?? []) ann.set(a.key, [...(ann.get(a.key) ?? []), a.label]);
  const hasNotes = opts.data.some((d) => d.preliminary || d.partial || ann.has(d.key));
  return {
    columns: [
      { key: "p", label: opts.periodHeader },
      { key: "v", label: opts.valueHeader, numeric: true },
      ...(hasNotes ? [{ key: "n", label: "Notes" }] : []),
    ],
    rows: opts.data.map((d) => ({
      key: d.key,
      cells: [
        d.longLabel ?? d.label,
        opts.formatValue(d.value),
        ...(hasNotes
          ? [[d.preliminary ? "Preliminary" : "", d.partial ? "Partial period" : "", ...(ann.get(d.key) ?? [])].filter(Boolean).join("; ")]
          : []),
      ],
      action: opts.onSelect
        ? { label: opts.actionLabel?.(d) ?? `Open ${d.longLabel ?? d.label}`, onSelect: () => opts.onSelect!(d.key) }
        : undefined,
    })),
  };
}
