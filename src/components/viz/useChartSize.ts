"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * Observes a chart root's content width with a ResizeObserver and provides a text measurer
 * that uses the root's resolved font tokens, so layout code can place labels without
 * collisions. Width is 0 until the first measurement: charts render a sized placeholder
 * until then, which also keeps server and first client render identical.
 */
export type TextSize = "label" | "value";

export interface ChartMetrics {
  /** px size of the label text token (--fs-12) */
  labelPx: number;
  /** px size of the value text token (--fs-13) */
  valuePx: number;
  family: string;
  /** px corner radius of columns (--bar-radius) */
  barRadius: number;
  /** px gap between stacked parts (--bar-gap) */
  barGap: number;
}

const FALLBACK: ChartMetrics = { labelPx: 12, valuePx: 13, family: "system-ui, sans-serif", barRadius: 4, barGap: 2 };

let canvas: HTMLCanvasElement | null = null;
function ctx(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  canvas ??= document.createElement("canvas");
  return canvas.getContext("2d");
}

function resolveLength(raw: string, el: Element): number | null {
  const v = raw.trim();
  const n = parseFloat(v);
  if (!isFinite(n)) return null;
  if (v.endsWith("rem")) return n * parseFloat(getComputedStyle(document.documentElement).fontSize);
  if (v.endsWith("em")) return n * parseFloat(getComputedStyle(el).fontSize);
  return n;
}

function readMetrics(el: HTMLElement): ChartMetrics {
  const cs = getComputedStyle(el);
  const labelPx = resolveLength(cs.getPropertyValue("--fs-12"), el) ?? FALLBACK.labelPx;
  const valuePx = resolveLength(cs.getPropertyValue("--fs-13"), el) ?? FALLBACK.valuePx;
  const barRadius = resolveLength(cs.getPropertyValue("--bar-radius"), el) ?? FALLBACK.barRadius;
  const barGap = resolveLength(cs.getPropertyValue("--bar-gap"), el) ?? FALLBACK.barGap;
  return { labelPx, valuePx, family: cs.fontFamily || FALLBACK.family, barRadius, barGap };
}

export function useChartSize<T extends HTMLElement = HTMLDivElement>() {
  // Callback ref stored in state: the root element is needed by effects and event handlers.
  const [element, attach] = useState<T | null>(null);
  const [width, setWidth] = useState(0);
  const [metrics, setMetrics] = useState<ChartMetrics>(FALLBACK);
  const [fontEpoch, setFontEpoch] = useState(0);

  useEffect(() => {
    const el = element;
    if (!el) return;
    const update = (w: number) => {
      setWidth(Math.max(0, Math.floor(w)));
      setMetrics((m) => {
        const next = readMetrics(el);
        return next.labelPx === m.labelPx && next.valuePx === m.valuePx && next.family === m.family && next.barRadius === m.barRadius && next.barGap === m.barGap ? m : next;
      });
    };
    const ro = new ResizeObserver((entries) => update(entries[0].contentRect.width));
    ro.observe(el);
    let alive = true;
    // Web fonts swap in after first paint; re-measure once they are ready.
    document.fonts?.ready.then(() => alive && setFontEpoch((e) => e + 1));
    return () => {
      alive = false;
      ro.disconnect();
    };
  }, [element]);

  const measure = useCallback(
    (text: string, size: TextSize = "label", weight = 400): number => {
      const px = size === "value" ? metrics.valuePx : metrics.labelPx;
      const c = ctx();
      if (!c) return text.length * px * 0.6;
      c.font = `${weight} ${px}px ${metrics.family}`;
      // Small allowance for hinting differences between canvas and SVG/HTML text.
      return Math.ceil(c.measureText(text).width) + 1;
    },
    // fontEpoch invalidates cached layouts after web fonts load
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [metrics, fontEpoch],
  );

  return useMemo(() => ({ attach, element, width, metrics, measure }), [element, width, metrics, measure]);
}
