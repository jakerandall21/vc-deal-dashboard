"use client";
import { useState } from "react";
import s from "../ui.module.css";
import { Tooltip } from "../Tooltip";
import { useWidth } from "../useSize";
import { M, niceMax, ticks, colPath, YAxis, labelEvery, showLabel } from "./common";

export interface StackSeries {
  id: string;
  name: string;
  color: string;
}
export interface StackPoint {
  key: string;
  label: string;
  values: number[]; // aligned with series
  partial: boolean;
  prelim: boolean;
}

export function StackedColumns(props: {
  series: StackSeries[];
  data: StackPoint[];
  pct: boolean;
  fmt: (v: number) => string;
  axisFmt: (v: number) => string;
  unit: string;
  height?: number;
  onSelectSeries?: (i: number) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const H = props.height ?? 240;
  const plotW = width - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const totals = props.data.map((d) => d.values.reduce((a, b) => a + b, 0));
  const max = props.pct ? 1 : niceMax(Math.max(...totals, 0));
  const y = (v: number) => M.top + plotH - (v / max) * plotH;
  const band = plotW / Math.max(props.data.length, 1);
  const bw = Math.min(24, Math.max(2, band - 2));
  const every = labelEvery(props.data.length, plotW);
  const gap = 2;
  const hp = hover !== null ? props.data[hover] : null;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <ul className={s.legend}>
        {props.series.map((se, i) => (
          <li key={se.id}>
            <button className={s.legendBtn} onClick={() => props.onSelectSeries?.(i)} title={`Filter to ${se.name}`}>
              <span className={s.keyRect} style={{ background: se.color }} />
              {se.name}
            </button>
          </li>
        ))}
      </ul>
      <svg className={s.svg} width={width} height={H} role="img" aria-label={`${props.unit} by period and stage`}>
        <YAxis ticks={ticks(max)} y={y} width={width} fmt={props.pct ? (v) => `${Math.round(v * 100)}%` : props.axisFmt} unit={props.pct ? "Share" : props.unit} />
        {props.data.map((d, i) => {
          const x = M.left + i * band + (band - bw) / 2;
          let acc = 0;
          const tot = totals[i] || 1;
          const segs = d.values.map((v, j) => {
            const val = props.pct ? v / tot : v;
            const y0 = y(acc);
            acc += val;
            const y1 = y(acc);
            const top = j === d.values.length - 1 || d.values.slice(j + 1).every((z) => z === 0);
            const h = Math.max(0, y0 - y1 - (j > 0 ? gap : 0));
            if (h <= 0) return null;
            return top ? (
              <path key={j} d={colPath(x, y1, bw, h)} fill={props.series[j].color} opacity={d.prelim ? 0.55 : 1} />
            ) : (
              <rect key={j} x={x} y={y1} width={bw} height={h} fill={props.series[j].color} opacity={d.prelim ? 0.55 : 1} />
            );
          });
          return (
            <g key={d.key}>
              {segs}
              {(showLabel(i, props.data.length, every)) && (
                <text className={s.axis} x={x + bw / 2} y={H - 8} textAnchor="middle">
                  {d.label}
                  {d.partial ? "*" : ""}
                </text>
              )}
              <rect
                className={s.hit}
                x={M.left + i * band}
                y={M.top}
                width={band}
                height={plotH}
                tabIndex={0}
                aria-label={`${d.label}: ${props.series.map((se, j) => `${se.name} ${props.fmt(d.values[j])}`).join(", ")}`}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
              />
            </g>
          );
        })}
      </svg>
      {hp && (
        <Tooltip
          width={width}
          x={M.left + (hover! + 0.5) * band}
          y={M.top}
          title={hp.label}
          rows={props.series
            .map((se, j) => ({
              key: se.id,
              label: `${se.name} (${Math.round((hp.values[j] / (totals[hover!] || 1)) * 100)}%)`,
              value: props.fmt(hp.values[j]),
              color: se.color,
              shape: "rect" as const,
            }))
            .reverse()}
          note={hp.prelim ? "Preliminary period" : undefined}
        />
      )}
    </div>
  );
}
