"use client";
import { useState } from "react";
import s from "../ui.module.css";
import { Tooltip } from "../Tooltip";
import { useWidth } from "../useSize";
import { barPath } from "./common";

export interface BarItem {
  id: string;
  label: string;
  value: number;
  share: number;
  color: string;
  sub?: string;
  muted?: boolean;
}

/** Ranked horizontal bars, value and share labelled at the bar end. Click drills in. */
export function RankedBars(props: {
  items: BarItem[];
  fmt: (v: number) => string;
  onSelect?: (id: string) => void;
  selectHint?: string;
  labelWidth?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const LW = Math.min(props.labelWidth ?? 270, width * 0.42);
  const VALW = 104;
  const rowH = 28;
  const bh = 16;
  const H = props.items.length * rowH + 4;
  const max = Math.max(...props.items.map((d) => d.value), 0) || 1;
  const plotW = Math.max(width - LW - VALW, 40);
  const hp = hover !== null ? props.items[hover] : null;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg className={s.svg} width={width} height={H} role="list">
        <line className={s.baseline} x1={LW} x2={LW} y1={0} y2={H} />
        {props.items.map((d, i) => {
          const y = i * rowH + (rowH - bh) / 2;
          const w = (d.value / max) * plotW;
          return (
            <g key={d.id} role="listitem">
              <text className={d.muted ? s.labelMuted : s.label} x={LW - 10} y={y + bh / 2} dy="0.32em" textAnchor="end">
                {d.label.length > 42 ? d.label.slice(0, 41) + "…" : d.label}
              </text>
              <path d={barPath(LW, y, w, bh)} fill={d.color} className={hover === i ? s.markHover : undefined} />
              <text className={s.label} x={LW + w + 6} y={y + bh / 2} dy="0.32em">
                {props.fmt(d.value)}
                <tspan className={s.labelMuted} dx={6}>
                  {(d.share * 100).toFixed(d.share < 0.01 && d.share > 0 ? 1 : 0)}%
                </tspan>
              </text>
              <rect
                className={s.hit}
                x={0}
                y={i * rowH}
                width={width}
                height={rowH}
                tabIndex={props.onSelect ? 0 : -1}
                aria-label={`${d.label}: ${props.fmt(d.value)}, ${(d.share * 100).toFixed(1)}% of total`}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                onClick={() => props.onSelect?.(d.id)}
                onKeyDown={(e) => e.key === "Enter" && props.onSelect?.(d.id)}
              />
            </g>
          );
        })}
      </svg>
      {hp && (
        <Tooltip
          width={width}
          x={LW + (hp.value / max) * plotW * 0.5}
          y={hover! * rowH + rowH}
          title={hp.label}
          rows={[
            { key: "v", label: "", value: props.fmt(hp.value), color: hp.color, shape: "rect" },
            { key: "s", label: "of total", value: `${(hp.share * 100).toFixed(1)}%` },
          ]}
          note={hp.sub ?? props.selectHint}
        />
      )}
    </div>
  );
}
