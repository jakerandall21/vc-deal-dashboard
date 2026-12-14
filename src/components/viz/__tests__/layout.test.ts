import { describe, expect, it } from "vitest";
import { clampedExtent, dodge, placeAnnotations, thinLabels, truncate, valueAxis } from "../layout";

const overlap = (a: { x0: number; x1: number }, b: { x0: number; x1: number }, gap: number) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap;

describe("thinLabels", () => {
  it("keeps every label when there is room", () => {
    const show = thinLabels([10, 60, 110], [30, 30, 30], [0, 200], 8);
    expect(show).toEqual([true, true, true]);
  });

  it("thins to a stride anchored on the last label, with no collisions", () => {
    const n = 32;
    const centers = Array.from({ length: n }, (_, i) => 20 + i * 9);
    const widths = centers.map(() => 36);
    const show = thinLabels(centers, widths, [0, 320], 8, [n - 1]);
    expect(show[n - 1]).toBe(true);
    const ext = centers.map((c, i) => clampedExtent(c, widths[i], 0, 320));
    const shown = ext.filter((_, i) => show[i]);
    for (let i = 1; i < shown.length; i++) expect(overlap(shown[i - 1], shown[i], 8)).toBe(false);
    expect(shown.length).toBeGreaterThan(3);
  });

  it("always shows required labels", () => {
    const centers = Array.from({ length: 12 }, (_, i) => i * 10);
    const show = thinLabels(centers, centers.map(() => 30), [0, 120], 4, [5, 11]);
    expect(show[5]).toBe(true);
    expect(show[11]).toBe(true);
  });
});

describe("placeAnnotations", () => {
  it("never overlaps labels in a lane and never runs a leader through a lower label", () => {
    const items = [300, 330, 600, 705, 740].map((anchor) => ({ anchor, width: 150 }));
    const placed = placeAnnotations(items, [0, 1000], 3, 8);
    const ok = placed.map((p, i) => (p ? { ...p, anchor: items[i].anchor } : null)).filter((p) => p !== null);
    expect(ok.length).toBe(5);
    for (const a of ok)
      for (const b of ok) {
        if (a === b) continue;
        if (a.lane === b.lane) expect(overlap(a, b, 8)).toBe(false);
        // b sits above a: b's leader passes through a's lane and must miss a's box.
        if (b.lane > a.lane) expect(b.anchor >= a.x0 - 8 && b.anchor <= a.x1 + 8).toBe(false);
      }
  });

  it("drops labels that cannot be placed", () => {
    const items = [50, 52, 54, 56].map((anchor) => ({ anchor, width: 100 }));
    const placed = placeAnnotations(items, [0, 120], 2, 8);
    expect(placed.filter((p) => p === null).length).toBeGreaterThan(0);
  });
});

describe("dodge", () => {
  it("spreads positions to the minimum gap and keeps order", () => {
    const out = dodge([10, 11, 12, 50], 14, 0, 100);
    expect(out[1] - out[0]).toBeGreaterThanOrEqual(14);
    expect(out[2] - out[1]).toBeGreaterThanOrEqual(14);
    expect(out[3]).toBeGreaterThanOrEqual(out[2] + 14);
  });

  it("stays inside the upper bound when there is room", () => {
    const out = dodge([95, 96, 97], 10, 0, 100);
    expect(Math.max(...out)).toBeLessThanOrEqual(100);
    expect(out[1] - out[0]).toBeGreaterThanOrEqual(10);
  });
});

describe("truncate and valueAxis", () => {
  const m = (t: string) => t.length * 7;
  it("truncates with an ellipsis to fit", () => {
    const t = truncate("Financial services and insurance", 100, m);
    expect(m(t)).toBeLessThanOrEqual(100);
    expect(t.endsWith("…")).toBe(true);
    expect(truncate("Short", 100, m)).toBe("Short");
  });
  it("produces a nice zero-based axis covering the max", () => {
    const a = valueAxis(97.3, 200);
    expect(a.ticks[0]).toBe(0);
    expect(a.top).toBeGreaterThanOrEqual(97.3);
  });
});
