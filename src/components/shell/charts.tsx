"use client";
/**
 * Explore panel charts: the viz primitives fed from resolve() results. Every number shown
 * comes from the result; titles and summaries are generated from the same numbers.
 */
import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  ChartFrame,
  Legend,
  RankedBars,
  StackedColumns,
  TimeColumns,
  type LegendSwatch,
  type RankedItem,
  type StackPoint,
  type StackSeries,
  type TableSpec,
  type TimeAnnotation,
  type TimePoint,
} from "@/components/viz";
import type { Measure } from "@/lib/types";
import type { By, Gran, Group, Resolved } from "@/lib/v2";
import { CoverageTag } from "./Annotations";
import { MEASURE_NAME, OTHER, cap, count, measureValue, share } from "./fmt";
import p from "./page.module.css";

const GRAN_NAME: Record<Gran, string> = { month: "month", quarter: "quarter", year: "year" };
const MEASURE_WORD: Record<Measure, string> = { cap: "capital", n: "deals" };
const SOURCE_SHORT: Record<Group["source"], string> = { pivot: "Pivot tables", rows: "Deal rows", residual: "Pivot minus rows" };

const oneDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** Value and axis formats for a measure, with the axis unit chosen from the largest value. */
export function measureFormats(m: Measure, max: number) {
  if (m === "n") return { value: count, axis: (v: number) => count(v), unit: "Deals", name: MEASURE_NAME.n };
  const inB = max >= 1000;
  return {
    value: cap,
    axis: (v: number) => (v === 0 ? "0" : oneDecimal.format(inB ? v / 1000 : v)),
    unit: inB ? "$B" : "$M",
    name: MEASURE_NAME.cap,
  };
}

const pick = (a: { cap: number; n: number }, m: Measure) => (m === "cap" ? a.cap : a.n);

function flagText(x: { preliminary?: boolean; partial?: boolean }, extra: string[] = []): string {
  return [x.preliminary ? "Preliminary" : "", x.partial ? "Partial period" : "", ...extra].filter(Boolean).join("; ");
}

// ---- Trend -----------------------------------------------------------------------------

/** Generated title and one-sentence summary of a series. */
export function trendText(points: { label: string; value: number; preliminary?: boolean }[], measureName: string, fmt: (v: number) => string, granName: string) {
  if (!points.length) return { title: `${measureName} by ${granName}`, summary: "No periods in range." };
  let hi = 0;
  let lo = 0;
  points.forEach((d, i) => {
    if (d.value > points[hi].value) hi = i;
    if (d.value < points[lo].value) lo = i;
  });
  const last = points.length - 1;
  const title =
    hi === last
      ? `${measureName} reached its high of ${fmt(points[hi].value)} in ${points[hi].label}`
      : `${measureName} peaked at ${fmt(points[hi].value)} in ${points[hi].label}`;
  const summary =
    `${measureName} by ${granName} from ${points[0].label} to ${points[last].label}: highest ${fmt(points[hi].value)} in ${points[hi].label}, ` +
    `lowest ${fmt(points[lo].value)} in ${points[lo].label}, latest ${fmt(points[last].value)} in ${points[last].label}` +
    `${points[last].preliminary ? ", which is preliminary" : ""}.`;
  return { title, summary };
}

export function TrendChart({ r, m, name, gran, footnote }: { r: Resolved; m: Measure; name: string; gran: Gran; footnote?: ReactNode }) {
  const data: TimePoint[] = useMemo(
    () => r.series.map((x) => ({ key: x.key, label: x.label, value: pick(x, m), preliminary: x.preliminary, partial: x.partial })),
    [r.series, m],
  );
  const annotations: TimeAnnotation[] = useMemo(
    () => r.annotations.map((a) => ({ key: a.periodKey, label: `${a.deal.company}, ${cap(a.deal.size)}` })),
    [r.annotations],
  );
  const f = measureFormats(m, Math.max(0, ...data.map((d) => d.value)));
  const g = GRAN_NAME[gran];
  const { title, summary } = trendText(data, f.name, f.value, g);
  const lens = r.lens ? `, excluding the ${count(r.lens.excluded)} largest deals` : "";
  const order: Measure[] = [m, OTHER[m]];
  const annBy = new Map<string, string[]>();
  for (const a of annotations) annBy.set(a.key, [...(annBy.get(a.key) ?? []), a.label]);
  const table: TableSpec = {
    caption: `${name}: capital and deal count by ${g}, ${r.range}`,
    columns: [
      { key: "p", label: "Period" },
      ...order.map((k) => ({ key: k, label: MEASURE_NAME[k], numeric: true })),
      { key: "note", label: "Note" },
    ],
    rows: r.series.map((x) => ({ key: x.key, cells: [x.label, ...order.map((k) => measureValue(x, k)), flagText(x, annBy.get(x.key))] })),
  };
  return (
    <ChartFrame
      headingLevel={3}
      title={`${title}${lens}`}
      subtitle={`${name}, by ${g}, ${r.range}, ${f.name === "Deals" ? "number of deals" : "USD"}`}
      coverage={<CoverageTag coverage={r.coverage} mixed={r.mixedSources} inline />}
      summary={summary}
      table={table}
      footnote={footnote}
    >
      <TimeColumns
        data={data}
        label={`${f.name} by ${g}`}
        valueName={f.name}
        formatValue={f.value}
        formatAxis={f.axis}
        axisUnit={f.unit}
        annotations={annotations}
        valueLabels="max-and-last"
        markNoun={`${g}s`}
      />
    </ChartFrame>
  );
}

// ---- Split by --------------------------------------------------------------------------

const BAND_BUCKETS: { ids: string[]; name: string }[] = [
  { ids: ["u1", "s1_5"], name: "Under $5M" },
  { ids: ["s5_25"], name: "$5M to $25M" },
  { ids: ["b25_50", "b50_100"], name: "$25M to $100M" },
  { ids: ["ge100"], name: "$100M and above" },
];

/** At most four ordered parts for the stack. Deal size bands fold into four ordered buckets; anything else keeps the first three and folds the rest. */
export function stackParts(groups: Group[], by: By): { key: string; name: string; members: Group[] }[] {
  if (groups.length <= 4) return groups.map((g) => ({ key: g.key, name: g.name, members: [g] }));
  if (by === "band") {
    const byKey = new Map(groups.map((g) => [g.key, g]));
    const known = BAND_BUCKETS.map((b) => ({ key: b.ids.join("+"), name: b.name, members: b.ids.flatMap((id) => (byKey.has(id) ? [byKey.get(id)!] : [])) }));
    const used = new Set(known.flatMap((b) => b.members.map((g) => g.key)));
    if (used.size === groups.length) return known.filter((b) => b.members.length > 0);
  }
  const rest = groups.slice(3);
  return [
    ...groups.slice(0, 3).map((g) => ({ key: g.key, name: g.name, members: [g] })),
    { key: "rest", name: rest.length === 2 ? `${rest[0].name} and ${rest[1].name.toLowerCase()}` : "All other", members: rest },
  ];
}

export function SplitChart({ r, m, name, gran, splitName, hrefOf }: { r: Resolved; m: Measure; name: string; gran: Gran; splitName: string; hrefOf: (g: Group) => string | null }) {
  const [mode, setMode] = useState<"absolute" | "percent">("absolute");
  const groups = useMemo(() => r.groups ?? [], [r.groups]);
  const parts = useMemo(() => stackParts(groups, r.by ?? "stage"), [groups, r.by]);
  const series: StackSeries[] = parts.map((x) => ({ key: x.key, label: x.name }));
  const data: StackPoint[] = useMemo(
    () =>
      r.series.map((x, i) => ({
        key: x.key,
        label: x.label,
        values: parts.map((part) => part.members.reduce((a, g) => a + pick(g.series[i] ?? { cap: 0, n: 0 }, m), 0)),
        preliminary: x.preliminary,
        partial: x.partial,
      })),
    [r.series, parts, m],
  );
  const maxTotal = Math.max(0, ...data.map((d) => d.values.reduce((a, v) => a + Math.max(0, v), 0)));
  const f = measureFormats(m, maxTotal);
  const ramp = r.by === "geo" ? "categorical" : "ordinal";
  const swatch = (j: number): LegendSwatch => (ramp === "ordinal" ? (`ordinal-${j + 1}` as LegendSwatch) : (`series-${j + 1}` as LegendSwatch));
  const totals = parts.map((part) => part.members.reduce((a, g) => a + pick(g.total, m), 0));
  const whole = totals.reduce((a, v) => a + v, 0);
  const top = totals.indexOf(Math.max(...totals));
  const shareOf = (v: number) => (whole > 0 ? share(v / whole) : "No total");
  const g = GRAN_NAME[gran];
  const title = parts.length && whole > 0 ? `${parts[top].name} took ${shareOf(totals[top])} of ${MEASURE_WORD[m]}` : `${name} by ${splitName}`;
  const summary =
    whole > 0
      ? `${f.name} by ${splitName} and ${g}, ${r.range}: ${parts.map((part, j) => `${part.name} ${shareOf(totals[j])}`).join(", ")}.`
      : `No ${MEASURE_WORD[m]} in this period.`;
  const order: Measure[] = [m, OTHER[m]];
  const folded = parts.some((x) => x.members.length > 1);
  const table: TableSpec = {
    caption: `${name} by ${splitName}, ${r.range}`,
    columns: [
      { key: "n", label: splitName[0].toUpperCase() + splitName.slice(1) },
      ...order.flatMap((k) => [
        { key: k, label: MEASURE_NAME[k], numeric: true },
        { key: `${k}s`, label: `Share of ${MEASURE_WORD[k]}`, numeric: true },
      ]),
    ],
    actionHeader: "Filter",
    rows: groups.map((x) => {
      const href = hrefOf(x);
      return {
        key: x.key,
        cells: [x.name, ...order.flatMap((k) => [measureValue(x.total, k), share(x.share[k])])],
        action: href ? { label: `Show only ${x.name}`, href } : undefined,
      };
    }),
  };
  return (
    <ChartFrame
      headingLevel={3}
      title={title}
      subtitle={`${name}, by ${splitName} and ${g}, ${r.range}, ${mode === "percent" ? "share of each period" : f.name === "Deals" ? "number of deals" : "USD"}`}
      coverage={<CoverageTag coverage={r.coverage} mixed={r.mixedSources} inline />}
      summary={summary}
      table={table}
      actions={
        <div className={p.segmented} role="group" aria-label="Scale">
          <button type="button" className={p.segButton} aria-pressed={mode === "absolute"} onClick={() => setMode("absolute")}>
            Amount
          </button>
          <button type="button" className={p.segButton} aria-pressed={mode === "percent"} onClick={() => setMode("percent")}>
            Share
          </button>
        </div>
      }
      footnote={folded ? <p>The chart folds the {count(groups.length)} groups into four ordered parts. The table lists every group.</p> : undefined}
    >
      <StackedColumns
        data={data}
        series={series}
        mode={mode}
        ramp={ramp}
        label={`${f.name} by ${splitName} and ${g}`}
        formatValue={f.value}
        formatAxis={f.axis}
        formatShare={(v) => share(v)}
        axisUnit={mode === "percent" ? undefined : f.unit}
        markNoun={`${g}s`}
      />
      <Legend label={`Parts, bottom to top`} items={series.map((x, j) => ({ key: x.key, label: x.label, swatch: swatch(j) }))} />
    </ChartFrame>
  );
}

// ---- Composition -----------------------------------------------------------------------

const BAR_LIMIT = 12;

/** Ranked bars of a breakdown. Drillable groups navigate on Enter or click; the residual group is outlined and inert. */
export function CompositionChart({
  r,
  m,
  name,
  title: titleOverride,
  childTitle,
  childHeader,
  hrefOf,
  showSource,
}: {
  r: Resolved;
  m: Measure;
  name: string;
  title?: string;
  childTitle: string;
  childHeader: string;
  hrefOf: (g: Group) => string | null;
  showSource?: boolean;
}) {
  const router = useRouter();
  const groups = useMemo(() => r.groups ?? [], [r.groups]);
  const hrefs = useMemo(() => new Map(groups.map((g) => [g.key, hrefOf(g)])), [groups, hrefOf]);
  const shown = groups.slice(0, BAR_LIMIT);
  const items: RankedItem[] = shown.map((g) => ({
    id: g.key,
    label: g.name,
    value: pick(g.total, m),
    share: g.share[m] ?? undefined,
    variant: g.source === "residual" ? "residual" : "normal",
    drillable: !!hrefs.get(g.key),
    note: g.source === "residual" ? "Pivot total minus deal rows" : undefined,
  }));
  const f = measureFormats(m, 0);
  const top = groups[0];
  const topShare = top ? top.share[m] : null;
  const title =
    titleOverride ??
    (top
      ? r.ranked
        ? `${top.name} is the largest with ${topShare === null ? f.value(pick(top.total, m)) : `${share(topShare)} of ${MEASURE_WORD[m]}`}`
        : `${childTitle} of ${name}`
      : `${childTitle} of ${name}`);
  const summary = groups.length
    ? `${count(groups.length)} ${childTitle.toLowerCase()}${r.ranked ? `, ranked by ${MEASURE_WORD[m]}` : ""}: ${groups
        .slice(0, 3)
        .map((g) => `${g.name} ${f.value(pick(g.total, m))}${g.share[m] !== null ? ` (${share(g.share[m])})` : ""}`)
        .join(", ")}${groups.length > 3 ? ", and more" : ""}.`
    : `No ${childTitle.toLowerCase()} in this period.`;
  const order: Measure[] = [m, OTHER[m]];
  const table: TableSpec = {
    caption: `${childTitle} of ${name}, ${r.range}${r.ranked ? `, ranked by ${MEASURE_NAME[m].toLowerCase()}` : ""}`,
    columns: [
      { key: "n", label: childHeader },
      ...order.flatMap((k) => [
        { key: k, label: MEASURE_NAME[k], numeric: true },
        { key: `${k}s`, label: `Share of ${MEASURE_WORD[k]}`, numeric: true },
      ]),
      ...(showSource ? [{ key: "src", label: "Source" }] : []),
    ],
    rows: groups.map((g) => {
      const href = hrefs.get(g.key);
      return {
        key: g.key,
        cells: [
          g.source === "residual" ? `${g.name} (not drillable)` : g.name,
          ...order.flatMap((k) => [measureValue(g.total, k), share(g.share[k])]),
          ...(showSource ? [SOURCE_SHORT[g.source]] : []),
        ],
        action: href ? { label: `Open ${g.name}`, href } : undefined,
      };
    }),
  };
  return (
    <ChartFrame
      headingLevel={3}
      title={title}
      subtitle={`${name}, ${r.range}, ${f.name === "Deals" ? "number of deals" : "USD"} and share`}
      coverage={<CoverageTag coverage={r.coverage} mixed={r.mixedSources} inline />}
      summary={summary}
      table={table}
      footnote={
        groups.length > BAR_LIMIT ? (
          <p>
            The chart shows the first {BAR_LIMIT} of {count(groups.length)}. The table view lists all of them.
          </p>
        ) : undefined
      }
    >
      <RankedBars
        items={items}
        label={`${childTitle} of ${name} by ${MEASURE_WORD[m]}`}
        formatValue={f.value}
        formatShare={(v) => share(v)}
        markNoun={childTitle.toLowerCase()}
        residualNote="Not available for drill-down"
        onSelect={(id) => {
          const href = hrefs.get(id);
          if (href) router.push(href);
        }}
      />
    </ChartFrame>
  );
}

// ---- Inline bar for list tables --------------------------------------------------------

/** Number with a bar behind it scaled to the column maximum. The bar is decorative; the text carries the value. */
export function InlineBar({ value, max, text }: { value: number; max: number; text: string }) {
  const frac = max > 0 ? Math.max(0, value) / max : 0;
  return (
    <span className={p.inlineBar}>
      <span className={p.inlineBarTrack} aria-hidden="true">
        <span className={p.inlineBarFill} style={{ inlineSize: `${(frac * 100).toFixed(2)}%` }} />
      </span>
      <span className={p.inlineBarValue}>{text}</span>
    </span>
  );
}
