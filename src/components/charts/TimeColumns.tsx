"use client";
import { useState } from "react";
import s from "../ui.module.css";
import { Tooltip } from "../Tooltip";
import { useWidth } from "../useSize";
import { M, niceMax, ticks, colPath, YAxis, HatchDefs, labelEvery, showLabel } from "./common";

export interface TimePoint {
  key: string;
  label: string;
  value: number;
  prelim: boolean;
  partial: boolean;
  extra?: { label: string; value: string }[];
}

export function TimeColumns(props: {
  data: TimePoint[];
  color: string;
  fmt: (v: number) => string;
  axisFmt: (v: number) => string;
  unit: string;
  height?: number;
  onSelect?: (key: string) => void;
  id: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const H = props.height ?? 240;
  const plotW = width - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const max = niceMax(Math.max(...props.data.map((d) => d.value), 0));
  const y = (v: number) => M.top + plotH - (v / max) * plotH;
  const band = plotW / Math.max(props.data.length, 1);
  const bw = Math.min(24, Math.max(2, band - 2));
  const every = labelEvery(props.data.length, plotW);
  const hp = hover !== null ? props.data[hover] : null;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg className={s.svg} width={width} height={H} role="img" aria-label={`${props.unit} by period`}>
        <HatchDefs id={`hatch-${props.id}`} color={props.color} />
        <YAxis ticks={ticks(max)} y={y} width={width} fmt={props.axisFmt} unit={props.unit} />
        {props.data.map((d, i) => {
          const x = M.left + i * band + (band - bw) / 2;
          const h = M.top + plotH - y(d.value);
          return (
            <g key={d.key}>
              <path
                d={colPath(x, y(d.value), bw, h)}
                fill={d.prelim ? `url(#hatch-${props.id})` : props.color}
                className={hover === i ? s.markHover : undefined}
              />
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
                aria-label={`${d.label}: ${props.fmt(d.value)}`}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                onClick={() => props.onSelect?.(d.key)}
                onKeyDown={(e) => e.key === "Enter" && props.onSelect?.(d.key)}
              />
            </g>
          );
        })}
      </svg>
      {hp && (
        <Tooltip
          width={width}
          x={M.left + (hover! + 0.5) * band}
          y={y(hp.value) - 40}
          title={`${hp.label}${hp.partial ? " (partial period)" : ""}`}
          rows={[{ key: "v", label: props.unit, value: props.fmt(hp.value), color: props.color, shape: "rect" }, ...(hp.extra ?? []).map((e, j) => ({ key: "e" + j, label: e.label, value: e.value }))]}
          note={hp.prelim ? "Preliminary: PitchBook is still adding deals for this period" : props.onSelect ? "Click to focus on this period" : undefined}
        />
      )}
    </div>
  );
}
