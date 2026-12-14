"use client";
import { useState } from "react";
import { line } from "d3-shape";
import s from "../ui.module.css";
import { Tooltip } from "../Tooltip";
import { useWidth } from "../useSize";
import { M, niceMax, ticks, YAxis, labelEvery, showLabel } from "./common";
import type { TimePoint } from "./TimeColumns";

/** Single-series line with crosshair. Preliminary tail drawn dashed-free: a lighter segment. */
export function TimeLine(props: {
  data: TimePoint[];
  color: string;
  fmt: (v: number) => string;
  axisFmt: (v: number) => string;
  unit: string;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const H = props.height ?? 200;
  const plotW = width - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const max = niceMax(Math.max(...props.data.map((d) => d.value), 0));
  const band = plotW / Math.max(props.data.length, 1);
  const x = (i: number) => M.left + (i + 0.5) * band;
  const y = (v: number) => M.top + plotH - (v / max) * plotH;
  const firstPrelim = props.data.findIndex((d) => d.prelim);
  const solidEnd = firstPrelim < 0 ? props.data.length : firstPrelim;
  const gen = line<TimePoint>()
    .x((_, i) => x(i))
    .y((d) => y(d.value));
  const solid = gen(props.data.slice(0, solidEnd)) ?? "";
  const prelimPts = firstPrelim < 0 ? [] : props.data.slice(Math.max(firstPrelim - 1, 0));
  const prelimPath =
    line<TimePoint>()
      .x((_, i) => x(i + Math.max(firstPrelim - 1, 0)))
      .y((d) => y(d.value))(prelimPts) ?? "";
  const every = labelEvery(props.data.length, plotW);
  const last = props.data.length - 1;
  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    const i = Math.floor(((e.clientX - r.left) / r.width) * props.data.length);
    setHover(Math.min(Math.max(i, 0), last));
  };
  const hp = hover !== null ? props.data[hover] : null;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg className={s.svg} width={width} height={H} role="img" aria-label={`${props.unit} by period`}>
        <YAxis ticks={ticks(max)} y={y} width={width} fmt={props.axisFmt} unit={props.unit} />
        <path d={solid} fill="none" stroke={props.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {prelimPath && <path d={prelimPath} fill="none" stroke={props.color} strokeOpacity={0.4} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {props.data.map((d, i) =>
          showLabel(i, props.data.length, every) ? (
            <text key={d.key} className={s.axis} x={x(i)} y={H - 8} textAnchor="middle">
              {d.label}
              {d.partial ? "*" : ""}
            </text>
          ) : null,
        )}
        {last >= 0 && (
          <>
            <circle cx={x(last)} cy={y(props.data[last].value)} r={4} fill={props.color} stroke="var(--paper)" strokeWidth={2} />
            <text
              className={s.label}
              x={x(last)}
              y={Math.min(...props.data.slice(Math.max(0, last - 3)).map((d) => y(d.value))) - 10}
              textAnchor="end"
              style={{ paintOrder: "stroke", stroke: "var(--paper)", strokeWidth: 4 }}
            >
              {props.fmt(props.data[last].value)}
            </text>
          </>
        )}
        {hp && (
          <>
            <line x1={x(hover!)} x2={x(hover!)} y1={M.top} y2={M.top + plotH} stroke="var(--axis)" strokeWidth={1} />
            <circle cx={x(hover!)} cy={y(hp.value)} r={4} fill={props.color} stroke="var(--paper)" strokeWidth={2} />
          </>
        )}
        <rect
          className={s.hit}
          style={{ cursor: "crosshair" }}
          x={M.left}
          y={M.top}
          width={plotW}
          height={plotH}
          tabIndex={0}
          aria-label="Move across the chart to read values"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setHover((h) => Math.min((h ?? -1) + 1, last));
            if (e.key === "ArrowLeft") setHover((h) => Math.max((h ?? last + 1) - 1, 0));
          }}
          onBlur={() => setHover(null)}
        />
      </svg>
      {hp && (
        <Tooltip
          width={width}
          x={x(hover!)}
          y={y(hp.value) - 40}
          title={`${hp.label}${hp.partial ? " (partial period)" : ""}`}
          rows={[{ key: "v", label: props.unit, value: props.fmt(hp.value), color: props.color }]}
          note={hp.prelim ? "Preliminary: PitchBook is still adding deals for this period" : undefined}
        />
      )}
    </div>
  );
}
