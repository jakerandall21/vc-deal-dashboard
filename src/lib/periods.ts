import type { Filters, Meta } from "./types";

export type Window = Pick<Filters, "from" | "to">;
export function disjoint(a: Window, b: Window) {
  return a.to < b.from || b.to < a.from;
}

export function comparisonLabel(now: Window, before: Window) {
  const n = now.to - now.from + 1;
  const lag = now.from - before.from;
  if (lag === 12 && n <= 12) return "Year Over Year";
  if (lag !== n) return "Custom Comparison";
  return n === 1 ? "Month Over Month" : "Previous Period";
}

// Inspecting an earlier date must not swap a year-ago base for a recent month.
// A negative start is before coverage. prior() returns null in that case.
export function windowEnding(f: Filters, end: number): Filters {
  const step = f.to - end;
  return {
    ...f,
    from: f.from - step,
    to: end,
    compareFrom: f.compareFrom == null ? undefined : f.compareFrom - step,
  };
}

export function presets(meta: Meta) {
  const to = meta.months.length - 1;
  const ytd = to - Number(meta.months[to].slice(5)) + 1;
  const choices: [string, string, number][] = [
    ["1M", "Latest Month", to],
    ["3M", "Last 3 Months", to - 2],
    ["YTD", "Year to Date", ytd],
    ["12M", "Last 12 Months", to - 11],
    ["3Y", "Last 3 Years", to - 35],
    ["All", "All Months", 0],
  ];
  return choices.map(([key, label, from]) => ({
    key,
    label,
    from,
    to,
    // Standard short presets pair the same months across years. A full
    // twelve months already has that base under the equal-window rule.
    compareFrom: from >= 12 && to - from + 1 < 12 ? from - 12 : undefined,
  }));
}
