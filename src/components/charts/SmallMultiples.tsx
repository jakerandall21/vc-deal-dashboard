"use client";
import { useState } from "react";
import { area, line } from "d3-shape";
import s from "../ui.module.css";
import { useWidth } from "../useSize";

export interface Multiple {
  id: string;
  name: string;
  color: string;
  values: number[];
  total: number;
}

/** Small multiples on a shared y scale, so panel heights compare. */
export function SmallMultiples(props: {
  items: Multiple[];
  labels: string[];
  fmt: (v: number) => string;
  shared?: boolean;
  onSelect?: (id: string) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const cols = props.items.length === 4 && width <= 900 ? 2 : width > 900 ? 4 : width > 560 ? 3 : 2;
  const gap = 20;
  const cw = (width - gap * (cols - 1)) / cols;
  const ch = 96;
  const n = props.labels.length;
  const gmax = Math.max(1, ...props.items.flatMap((d) => d.values));
  return (
    <div ref={ref} style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: `18px ${gap}px` }}>
      {props.items.map((d) => {
        const max = props.shared === false ? Math.max(1, ...d.values) : gmax;
        const x = (i: number) => (n <= 1 ? cw / 2 : (i / (n - 1)) * (cw - 8) + 4);
        const y = (v: number) => 6 + (ch - 12) * (1 - v / max);
        const pts = d.values.map((v, i) => [x(i), y(v)] as [number, number]);
        const ln = line()(pts) ?? "";
        const ar = area<[number, number]>().x((p) => p[0]).y0(ch - 6).y1((p) => p[1])(pts) ?? "";
        const last = d.values[n - 1] ?? 0;
        return (
          <button
            key={d.id}
            onClick={() => props.onSelect?.(d.id)}
            style={{ background: "none", border: 0, padding: 0, textAlign: "left", cursor: props.onSelect ? "pointer" : "default" }}
            aria-label={`${d.name}: total ${props.fmt(d.total)}`}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 2, gap: 8 }}>
              <span style={{ fontWeight: 600 }}>{d.name}</span>
              <span className="num" style={{ color: "var(--ink-2)" }}>
                {props.fmt(d.total)}
              </span>
            </div>
            <svg
              className={s.svg}
              width={cw}
              height={ch}
              onPointerMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setHover(Math.round(((e.clientX - r.left - 4) / (cw - 8)) * (n - 1)));
              }}
              onPointerLeave={() => setHover(null)}
            >
              <line className={s.baseline} x1={0} x2={cw} y1={ch - 6} y2={ch - 6} />
              <path d={ar} fill={d.color} opacity={0.1} />
              <path d={ln} fill="none" stroke={d.color} strokeWidth={2} strokeLinejoin="round" />
              {hover !== null && hover >= 0 && hover < n ? (
                <>
                  <line x1={x(hover)} x2={x(hover)} y1={0} y2={ch - 6} stroke="var(--axis)" />
                  <circle cx={x(hover)} cy={y(d.values[hover])} r={4} fill={d.color} stroke="var(--paper)" strokeWidth={2} />
                  <text className={s.label} x={Math.min(Math.max(x(hover), 30), cw - 30)} y={10} textAnchor="middle">
                    {props.labels[hover]}: {props.fmt(d.values[hover])}
                  </text>
                </>
              ) : (
                <circle cx={x(n - 1)} cy={y(last)} r={3.5} fill={d.color} stroke="var(--paper)" strokeWidth={2} />
              )}
            </svg>
          </button>
        );
      })}
    </div>
  );
}
