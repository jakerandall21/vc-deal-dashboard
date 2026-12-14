/**
 * Pure layout helpers shared by the chart primitives: tick generation, axis label thinning,
 * annotation lane placement, label dodging and truncation. No DOM access here; text widths
 * are passed in so these stay testable.
 */
import { scaleLinear } from "d3-scale";

export interface Interval {
  x0: number;
  x1: number;
}

/** Nice linear domain and ticks for a zero-based value axis. */
export function valueAxis(max: number, plotHeight: number, minTickGap = 36) {
  const target = Math.max(2, Math.min(6, Math.floor(plotHeight / minTickGap)));
  const scale = scaleLinear()
    .domain([0, max > 0 ? max : 1])
    .nice(target);
  const ticks = scale.ticks(target);
  const top = scale.domain()[1];
  return { top, ticks };
}

function overlaps(a: Interval, b: Interval, gap: number): boolean {
  return a.x0 < b.x1 + gap && b.x0 < a.x1 + gap;
}

/** Horizontal extent of a centred label, shifted so it stays inside [lo, hi]. */
export function clampedExtent(center: number, width: number, lo: number, hi: number): Interval {
  let x0 = center - width / 2;
  if (x0 < lo) x0 = lo;
  if (x0 + width > hi) x0 = Math.max(lo, hi - width);
  return { x0, x1: x0 + width };
}

/**
 * Choose which axis labels to show so none collide. Labels are kept at a regular stride
 * anchored on the latest period; `required` indices (for example the latest or a partial
 * period) are always shown and regular labels that would touch them are dropped.
 * Returns a visibility flag per label.
 */
export function thinLabels(
  centers: number[],
  widths: number[],
  bounds: [number, number],
  gap: number,
  required: number[] = [],
): boolean[] {
  const n = centers.length;
  if (n === 0) return [];
  const ext = centers.map((c, i) => clampedExtent(c, widths[i], bounds[0], bounds[1]));
  const req = new Set(required.filter((i) => i >= 0 && i < n));
  for (let stride = 1; stride <= n; stride++) {
    const show = centers.map((_, i) => req.has(i) || (n - 1 - i) % stride === 0);
    // Drop regular labels that collide with required ones.
    for (let i = 0; i < n; i++) {
      if (!show[i] || req.has(i)) continue;
      for (const r of req) {
        if (overlaps(ext[i], ext[r], gap)) {
          show[i] = false;
          break;
        }
      }
    }
    let ok = true;
    let prev = -1;
    for (let i = 0; i < n && ok; i++) {
      if (!show[i]) continue;
      if (prev >= 0 && overlaps(ext[prev], ext[i], gap)) ok = false;
      prev = i;
    }
    if (ok) return show;
  }
  // Even one label per stride collides (required labels overlap each other): show the last only.
  return centers.map((_, i) => i === n - 1);
}

export interface AnnotationInput {
  /** x of the mark the annotation points at */
  anchor: number;
  /** rendered text width */
  width: number;
}
export interface AnnotationPlacement {
  lane: number;
  x0: number;
  x1: number;
}

/**
 * Place annotation labels in horizontal lanes above the plot. Lane 0 is nearest the plot.
 * A label in lane k has a vertical leader at its anchor that passes through lanes 0..k-1, so
 * a placement is valid when: it does not overlap labels in its own lane; its leader does not
 * cross any label in a lower lane; and no leader from a higher lane crosses it.
 * Inputs are processed in priority order; labels that cannot be placed return null.
 */
export function placeAnnotations(
  items: AnnotationInput[],
  bounds: [number, number],
  maxLanes: number,
  gap: number,
): (AnnotationPlacement | null)[] {
  const placed: (AnnotationPlacement & { anchor: number })[] = [];
  return items.map((it, idx) => {
    // Alignment preference: a label with a close neighbour to its right ends at its anchor
    // (extends left); with one to its left it starts at its anchor; otherwise it is centred.
    let nearest: number | null = null;
    for (let j = 0; j < items.length; j++) {
      const d = Math.abs(items[j].anchor - it.anchor);
      if (j !== idx && d < it.width + gap && (nearest === null || d < Math.abs(nearest - it.anchor))) nearest = items[j].anchor;
    }
    const centred = it.anchor - it.width / 2;
    const starts = it.anchor - 4;
    const ends = it.anchor + 4 - it.width;
    const lefts = nearest === null ? [centred, starts, ends] : nearest > it.anchor ? [ends, centred, starts] : [starts, centred, ends];
    const options = lefts.map((x0) => clampedExtent(x0 + it.width / 2, it.width, bounds[0], bounds[1]));
    // Keep the preferred alignment even if it costs a higher lane: fitting more labels
    // matters more than keeping them low.
    for (const ext of options) {
      for (let lane = 0; lane < maxLanes; lane++) {
        let ok = true;
        for (const p of placed) {
          if (p.lane === lane && overlaps(p, ext, gap)) ok = false;
          else if (p.lane < lane && it.anchor >= p.x0 - gap && it.anchor <= p.x1 + gap) ok = false;
          else if (p.lane > lane && p.anchor >= ext.x0 - gap && p.anchor <= ext.x1 + gap) ok = false;
          if (!ok) break;
        }
        if (ok) {
          const out = { lane, ...ext };
          placed.push({ ...out, anchor: it.anchor });
          return out;
        }
      }
    }
    return null;
  });
}

/**
 * Spread label positions along one axis so neighbours are at least `minGap` apart while
 * staying inside [lo, hi] and as close as possible to where they want to be.
 * Returns positions in the input order.
 */
export function dodge(desired: number[], minGap: number, lo: number, hi: number): number[] {
  const order = desired.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const pos = order.map((o) => Math.min(Math.max(o.v, lo), hi));
  for (let k = 1; k < pos.length; k++) pos[k] = Math.max(pos[k], pos[k - 1] + minGap);
  if (pos.length && pos[pos.length - 1] > hi) {
    pos[pos.length - 1] = hi;
    for (let k = pos.length - 2; k >= 0; k--) pos[k] = Math.min(pos[k], pos[k + 1] - minGap);
  }
  // If the run no longer fits at the top, let it overflow downward rather than overlap.
  if (pos.length && pos[0] < lo) {
    pos[0] = lo;
    for (let k = 1; k < pos.length; k++) pos[k] = Math.max(pos[k], pos[k - 1] + minGap);
  }
  const out = new Array<number>(desired.length);
  order.forEach((o, k) => (out[o.i] = pos[k]));
  return out;
}

/** Shorten text with an ellipsis until `measure(text) <= maxWidth`. */
export function truncate(text: string, maxWidth: number, measure: (t: string) => number): string {
  if (measure(text) <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(text.slice(0, mid).trimEnd() + "…") <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo === 0 ? "" : text.slice(0, lo).trimEnd() + "…";
}

/** Column path with a rounded data end and a square baseline. */
export function columnPath(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0 || w <= 0) return "";
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}
