"use client";
import s from "../ui.module.css";

export const M = { top: 22, right: 12, bottom: 26, left: 44 };

function niceStep(v: number, target = 5): number {
  const raw = v / target;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const k of [1, 2, 2.5, 5, 10]) if (k * p >= raw) return k * p;
  return 10 * p;
}

export function niceMax(v: number): number {
  if (!(v > 0)) return 1;
  const step = niceStep(v);
  return step * Math.ceil(v / step - 1e-9);
}

export function ticks(max: number): number[] {
  const step = niceStep(max);
  const n = Math.round(max / step);
  return Array.from({ length: n + 1 }, (_, i) => i * step);
}

/** Hatch pattern for preliminary periods (texture is a secondary channel, never color alone). */
export function HatchDefs({ id, color }: { id: string; color: string }) {
  return (
    <defs>
      <pattern id={id} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
        <rect width="6" height="6" fill={color} opacity="0.45" />
        <line x1="0" y1="0" x2="0" y2="6" stroke={color} strokeWidth="2.5" />
      </pattern>
    </defs>
  );
}

/** Column path with 4px rounded data end, square at the baseline. */
export function colPath(x: number, y: number, w: number, h: number, r = 4): string {
  if (h <= 0) return "";
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}
/** Horizontal bar with 4px rounded data end on the right. */
export function barPath(x: number, y: number, w: number, h: number, r = 4): string {
  if (w <= 0) return "";
  const rr = Math.min(r, h / 2, w);
  return `M${x},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x}Z`;
}

export function YAxis(props: { ticks: number[]; y: (v: number) => number; width: number; fmt: (v: number) => string; unit: string }) {
  return (
    <g>
      <text className={s.axisUnit} x={0} y={M.top - 10}>
        {props.unit}
      </text>
      {props.ticks.map((t) => (
        <g key={t}>
          <line className={t === 0 ? s.baseline : s.gridline} x1={M.left} x2={props.width - M.right} y1={props.y(t)} y2={props.y(t)} />
          <text className={s.axis} x={M.left - 6} y={props.y(t)} dy="0.32em" textAnchor="end">
            {props.fmt(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

/** Choose which x labels to show so they never collide. */
/** True when period i gets an axis label: evenly spaced, anchored on the latest period. */
export function showLabel(i: number, n: number, every: number): boolean {
  return (n - 1 - i) % every === 0;
}

export function labelEvery(n: number, plotW: number, minPx = 66): number {
  const per = plotW / Math.max(n, 1);
  return Math.max(1, Math.ceil(minPx / per));
}
