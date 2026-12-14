"use client";
/** Internal building blocks shared by the SVG charts. Not exported from the package index. */
import s from "./ChartBase.module.css";
import type { Formatter } from "./types";

/** Usage hint read after the chart name (aria-describedby). Kept short on purpose. */
export function usageHint(opts: { noun: string; drillable: boolean; grid?: boolean }): string {
  const move = opts.grid ? "Use the arrow keys to move between cells." : `Use the arrow keys to move between ${opts.noun}.`;
  const open = opts.drillable ? " Press Enter to open one." : "";
  return `${move}${open} Press Escape to leave.`;
}

/** Sanitised id usable inside url(#...) references. */
export function svgId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "");
}

/** Knockout stripes for preliminary marks (texture, never opacity). */
export function KnockoutPattern({ id }: { id: string }) {
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
      <line className={s.knockout} x1="0" y1="0" x2="0" y2="6" />
    </pattern>
  );
}

export function YAxis(props: {
  ticks: number[];
  y: (v: number) => number;
  x0: number;
  x1: number;
  format: Formatter;
  unit?: string;
  unitY: number;
}) {
  return (
    <g aria-hidden="true">
      {props.unit && (
        <text className={s.unit} x={0} y={props.unitY}>
          {props.unit}
        </text>
      )}
      {props.ticks.map((t) => (
        <g key={t}>
          <line className={t === 0 ? s.baseline : s.grid} x1={props.x0} x2={props.x1} y1={props.y(t)} y2={props.y(t)} />
          <text className={s.tick} x={props.x0 - 8} y={props.y(t)} dy="0.32em" textAnchor="end">
            {props.format(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

/** Rectangular focus ring with a surface halo, drawn around a mark's bounding box. */
export function FocusRing({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  return (
    <g aria-hidden="true">
      <rect className={s.ringHalo} x={x - 1} y={y - 1} width={width + 2} height={height + 2} rx={2} />
      <rect className={s.ring} x={x - 3} y={y - 3} width={width + 6} height={height + 6} rx={3} />
    </g>
  );
}

export { s as chartBase };
