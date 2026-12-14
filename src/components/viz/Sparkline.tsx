"use client";
import { useId } from "react";
import { line } from "d3-shape";
import { scaleLinear } from "d3-scale";
import s from "./Sparkline.module.css";
import { svgId } from "./svgParts";

export interface SparklineProps {
  values: number[];
  /** CSS px. Default 80 by 24. */
  width?: number;
  height?: number;
  /** Mark the last point with a dot in the accent colour. Default true. */
  showLast?: boolean;
  /** Start the scale at zero. Default true, so small series do not look volatile. */
  zeroBased?: boolean;
  className?: string;
}

/**
 * Tiny inline line for table cells. Decorative: aria-hidden, so the surrounding cell must
 * carry the values in text (SegmentTable adds a visually hidden description).
 */
export function Sparkline({ values, width = 80, height = 24, showLast = true, zeroBased = true, className }: SparklineProps) {
  const clip = svgId(useId());
  const pad = 3;
  const ok = values.filter((v) => isFinite(v));
  if (ok.length < 2) return <svg className={`${s.spark} ${className ?? ""}`} width={width} height={height} aria-hidden="true" />;
  const lo = zeroBased ? Math.min(0, ...ok) : Math.min(...ok);
  const hi = Math.max(...ok);
  const x = scaleLinear().domain([0, values.length - 1]).range([pad, width - pad]);
  const y = scaleLinear()
    .domain(lo === hi ? [lo - 1, hi + 1] : [lo, hi])
    .range([height - pad, pad]);
  const d = line<number>()
    .defined((v) => isFinite(v))
    .x((_, i) => x(i))
    .y((v) => y(v))(values);
  const li = values.length - 1;
  return (
    <svg className={`${s.spark} ${className ?? ""}`} width={width} height={height} aria-hidden="true" focusable="false">
      <clipPath id={clip}>
        <rect x={0} y={0} width={width} height={height} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <path className={s.line} d={d ?? ""} />
        {showLast && isFinite(values[li]) && <circle className={s.dot} cx={x(li)} cy={y(values[li])} r={2.5} />}
      </g>
    </svg>
  );
}
