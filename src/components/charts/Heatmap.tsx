"use client";
import { useState } from "react";
import s from "../ui.module.css";
import { Tooltip } from "../Tooltip";
import { useWidth } from "../useSize";

// Sequential blue ramp (dataviz reference), light to dark.
const SEQ = ["#eef4fc", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"];
// Diverging: red (decline) <- gray -> blue (growth).
const DIV_NEG = ["#fbe3e3", "#f5b3b3", "#ec7a7a", "#c93a3b"];
const DIV_POS = ["#d7e8fb", "#9dc8f7", "#519ced", "#1b64be"];
const MID = "#ebe8e1";

export interface HeatRow {
  id: string;
  label: string;
  values: (number | null)[];
}

export function Heatmap(props: {
  rows: HeatRow[];
  cols: string[];
  mode: "level" | "change";
  fmt: (v: number) => string;
  onSelectRow?: (id: string) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<[number, number] | null>(null);
  const LW = Math.min(280, width * 0.36);
  const cw = Math.max(24, (width - LW) / Math.max(props.cols.length, 1));
  const rh = 22;
  const all = props.rows.flatMap((r) => r.values.filter((v): v is number => v !== null));
  const max = Math.max(...all, 1);
  const color = (v: number | null) => {
    if (v === null) return "transparent";
    if (props.mode === "level") {
      const t = Math.sqrt(v / max);
      return SEQ[Math.min(SEQ.length - 1, Math.floor(t * SEQ.length))];
    }
    const a = Math.abs(v);
    if (a < 0.05) return MID;
    const k = a < 0.2 ? 0 : a < 0.4 ? 1 : a < 0.8 ? 2 : 3;
    return v > 0 ? DIV_POS[k] : DIV_NEG[k];
  };
  const textOn = (v: number | null) => {
    if (v === null) return "var(--ink)";
    if (props.mode === "level") return Math.sqrt(v / max) > 0.55 ? "#fff" : "var(--ink)";
    return Math.abs(v) >= 0.8 ? "#fff" : "var(--ink)";
  };
  const H = props.rows.length * rh + 24;
  const hv = hover ? props.rows[hover[0]].values[hover[1]] : null;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg className={s.svg} width={width} height={H}>
        {props.cols.map((c, j) => (
          <text key={c} className={s.axis} x={LW + j * cw + cw / 2} y={12} textAnchor="middle">
            {c}
          </text>
        ))}
        {props.rows.map((r, i) => (
          <g key={r.id}>
            <text className={s.label} x={LW - 8} y={24 + i * rh + rh / 2} dy="0.32em" textAnchor="end">
              {r.label.length > 42 ? r.label.slice(0, 41) + "…" : r.label}
            </text>
            {r.values.map((v, j) => (
              <g key={j}>
                <rect x={LW + j * cw + 1} y={24 + i * rh + 1} width={cw - 2} height={rh - 2} rx={2} fill={color(v)} />
                {cw >= 52 && v !== null && (
                  <text x={LW + j * cw + cw / 2} y={24 + i * rh + rh / 2} dy="0.32em" textAnchor="middle" fontSize={11} fill={textOn(v)} className="num">
                    {props.mode === "change" ? `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v * 100))}%` : props.fmt(v)}
                  </text>
                )}
                <rect
                  className={s.hit}
                  x={LW + j * cw}
                  y={24 + i * rh}
                  width={cw}
                  height={rh}
                  onPointerEnter={() => setHover([i, j])}
                  onPointerLeave={() => setHover(null)}
                  onClick={() => props.onSelectRow?.(r.id)}
                />
              </g>
            ))}
          </g>
        ))}
      </svg>
      {hover && (
        <Tooltip
          width={width}
          x={LW + hover[1] * cw}
          y={24 + hover[0] * rh + rh}
          title={`${props.rows[hover[0]].label}, ${props.cols[hover[1]]}`}
          rows={[
            {
              key: "v",
              label: props.mode === "change" ? "vs prior year" : "",
              value: hv === null ? "No prior year" : props.mode === "change" ? `${hv > 0 ? "+" : hv < 0 ? "−" : ""}${Math.abs(Math.round(hv * 100))}%` : props.fmt(hv),
              color: color(hv),
              shape: "rect",
            },
          ]}
        />
      )}
    </div>
  );
}
