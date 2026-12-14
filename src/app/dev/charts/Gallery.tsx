"use client";
/**
 * Dev gallery for the viz primitives. Every number here is synthetic sample data written
 * inline for visual and keyboard checks (scripts/check-viz.mjs). Not real deal data.
 */
import { useEffect, useState } from "react";
import {
  ChartFrame,
  ChangeHeatmap,
  CoverageTag,
  Delta,
  Legend,
  RankedBars,
  SegmentTable,
  SlopeChart,
  StackedColumns,
  TimeColumns,
  changeHeatmapTable,
  rankedBarsTable,
  slopeChartTable,
  stackedColumnsTable,
  timeColumnsTable,
  type RankedItem,
  type SegmentColumn,
  type SlopeItem,
  type StackPoint,
  type TimePoint,
} from "@/components/viz";
import { fmtCap, fmtCapAxis, fmtDelta, fmtN, fmtPct } from "@/lib/format";
import s from "./gallery.module.css";

// ---------- synthetic sample data ----------

function wave(i: number, base: number, amp: number, trend: number) {
  return Math.max(0, base + trend * i + amp * Math.sin(i / 2.3) + (amp / 3) * Math.cos(i * 1.7));
}

const quarters: TimePoint[] = [];
for (let y = 2019; y <= 2026; y++) {
  for (let q = 1; q <= 4; q++) {
    const i = quarters.length;
    const peak = y === 2021 ? 1.7 : 1;
    quarters.push({
      key: `${y}Q${q}`,
      label: `Q${q} ${String(y).slice(2)}`,
      longLabel: `${y} Q${q}`,
      value: Math.round(wave(i, 52000, 9000, 900) * peak),
      preliminary: y === 2026 && q >= 3,
      partial: y === 2026 && q === 4,
    });
  }
}
const counts: TimePoint[] = quarters.map((p, i) => ({ ...p, value: Math.round(wave(i, 9800, 900, -40)) }));

const annotations = [
  { key: "2021Q2", label: "Northwind Labs 0421, $4.0B" },
  { key: "2021Q3", label: "Contoso Robotics 0193, $2.1B" },
  { key: "2024Q2", label: "Fabrikam AI 0077, $6.6B" },
  { key: "2025Q1", label: "Tailspin Data 0310, $10.0B" },
  { key: "2025Q2", label: "Wingtip Cloud 0058, $3.3B" },
];

const stages = [
  { key: "seed", label: "Pre-seed and seed" },
  { key: "early", label: "Early stage" },
  { key: "late", label: "Late stage" },
  { key: "growth", label: "Venture growth" },
];
const years: StackPoint[] = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].map((y, i) => ({
  key: String(y),
  label: String(y),
  values: [14000 + i * 600, 60000 + i * 3000 * (y === 2021 ? 2 : 1), 70000 + i * 5000 * (y === 2021 ? 2 : 1), 40000 + i * 9000],
  preliminary: y === 2026,
  partial: y === 2026,
}));

const branches: RankedItem[] = [
  { id: "software", label: "Software", value: 410000, share: 0.41, variant: "focus" },
  { id: "health", label: "Healthcare and life sciences", value: 160000, share: 0.16, variant: "context" },
  { id: "fin", label: "Financial services and insurance technology including payments infrastructure", value: 120000, share: 0.12, variant: "context" },
  { id: "industrial", label: "Industrial and energy", value: 95000, share: 0.095, variant: "context" },
  { id: "consumer", label: "Consumer", value: 80000, share: 0.08, variant: "context" },
  { id: "media", label: "Media and telecom", value: 40000, share: 0.04, variant: "normal" },
  { id: "other", label: "Unclassified", value: 25000, share: 0.025, variant: "context" },
  { id: "under", label: "Deals under $100M", value: 70000, share: 0.07, variant: "residual", note: "Totals only: deal rows exist for $100M+ deals" },
];

const slope: SlopeItem[] = [
  { id: "software", label: "Software", from: 0.33, to: 0.41, variant: "focus" },
  { id: "health", label: "Healthcare", from: 0.19, to: 0.16 },
  { id: "fin", label: "Financial services", from: 0.13, to: 0.12 },
  { id: "industrial", label: "Industrial and energy", from: 0.08, to: 0.095 },
  { id: "consumer", label: "Consumer", from: 0.14, to: 0.08 },
  { id: "media", label: "Media and telecom", from: 0.045, to: 0.04, variant: "context" },
  { id: "other", label: "Unclassified", from: 0.03, to: 0.025, variant: "context" },
];

interface Segment {
  id: string;
  name: string;
  capital: number;
  share: number;
  change: number | null;
  trend: number[];
}
const segNames = [
  "Business and productivity software",
  "AI and machine learning (PitchBook vertical)",
  "Other $100M+ deals",
  "Biotechnology",
  "Payments",
  "Energy storage",
  "Semiconductors",
  "Robotics",
];
const segments: Segment[] = segNames.map((name, k) => {
  const trend = Array.from({ length: 8 }, (_, i) => Math.round(wave(i + k, 20000 - k * 1800, 3000, 400 * (k % 3 === 0 ? 2 : -0.5))));
  const last = trend[7];
  const prev = trend[6];
  return {
    id: `seg-${k}`,
    name,
    capital: last,
    share: last / 160000,
    change: k === 5 ? null : prev > 0 ? last / prev - 1 : null,
    trend,
  };
});
const segColumns: SegmentColumn<Segment>[] = [
  { kind: "number", key: "capital", label: "Capital, 2026", value: (r) => r.capital, format: fmtCap, bar: true },
  { kind: "number", key: "share", label: "Share", value: (r) => r.share, format: (v) => fmtPct(v) },
  { kind: "delta", key: "change", label: "Change vs 2025", value: (r) => r.change, format: (v) => fmtPct(v) },
  { kind: "spark", key: "trend", label: "2019 to 2026", values: (r) => r.trend, format: fmtCap, range: ["2019", "2026"] },
];

const heatRows = segNames.map((label, k) => ({ key: `seg-${k}`, label }));
const heatCols = [2020, 2021, 2022, 2023, 2024, 2025].map((y) => ({ key: String(y), label: String(y) }));
const heatValues: (number | null)[][] = heatRows.map((_, r) =>
  heatCols.map((_, c) => {
    if (r === 5 && c === 0) return null;
    const v = Math.sin((r + 1) * (c + 2) * 0.7) * 0.6 + (c === 1 ? 0.5 : 0) - (c === 2 ? 0.35 : 0);
    return Math.round(v * 100) / 100;
  }),
);

const fmtPts = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(1)} pts`;
const fmtShare = (v: number) => fmtPct(v);

// ---------- gallery ----------

type Theme = "system" | "light" | "dark";

export function Gallery() {
  const [log, setLog] = useState("none yet");
  const [theme, setTheme] = useState<Theme>("system");
  const [stackMode, setStackMode] = useState<"absolute" | "percent">("absolute");
  const drill = (what: string) => setLog(what);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
  }, [theme]);
  const applyTheme = (t: Theme) => setTheme(t);

  return (
    <div className={s.page}>
      <a className={s.skip} href="#main">
        Skip to main content
      </a>
      <header className={s.header}>
        <h1 className={s.h1}>Chart primitives</h1>
        <p className={s.lede}>Development gallery with synthetic sample data. Used for visual and keyboard checks.</p>
        <div className={s.controls} role="group" aria-label="Theme">
          {(["system", "light", "dark"] as Theme[]).map((t) => (
            <button key={t} type="button" className={s.btn} aria-pressed={theme === t} onClick={() => applyTheme(t)}>
              {t === "system" ? "System theme" : t === "light" ? "Light" : "Dark"}
            </button>
          ))}
        </div>
        <p className={s.log} role="status" data-testid="drill-log">
          Last drill: {log}
        </p>
      </header>

      <main id="main" className={s.main}>
        <section className={s.section} aria-labelledby="sec-time">
          <h2 id="sec-time" className={s.h2}>
            Time columns
          </h2>
          <ChartFrame
            headingLevel={3}
            title="Capital rose 18% in the last 12 months"
            subtitle="All VC, quarterly, 2019 Q1 to 2026 Q4, USD"
            coverage={<CoverageTag variant="all" />}
            summary="Quarterly capital peaked in 2021, fell through 2023 and has risen since; the latest two quarters are preliminary."
            table={timeColumnsTable({ data: quarters, periodHeader: "Quarter", valueHeader: "Capital", formatValue: fmtCap, annotations, onSelect: (k) => drill(`period ${k}`) })}
            footnote={<p>Largest deals are labelled on the quarter they closed in. Source: synthetic sample data.</p>}
          >
            <TimeColumns
              data={quarters}
              label="Capital by quarter"
              valueName="Capital"
              formatValue={fmtCap}
              formatAxis={fmtCapAxis}
              axisUnit="$B"
              annotations={annotations}
              onSelect={(k) => drill(`period ${k}`)}
            />
          </ChartFrame>
          <ChartFrame
            headingLevel={3}
            title="Deal count drifted down 4% over the same period"
            subtitle="All VC, quarterly, number of deals"
            coverage={<CoverageTag variant="all" />}
            summary="Deal count has drifted slightly lower since 2019."
            table={timeColumnsTable({ data: counts, periodHeader: "Quarter", valueHeader: "Deals", formatValue: fmtN })}
          >
            <TimeColumns data={counts} label="Deal count by quarter" valueName="Deals" formatValue={fmtN} formatAxis={fmtN} valueLabels="max-and-last" height={200} />
          </ChartFrame>
        </section>

        <section className={s.section} aria-labelledby="sec-stack">
          <h2 id="sec-stack" className={s.h2}>
            Stacked columns
          </h2>
          <ChartFrame
            headingLevel={3}
            title="Venture growth took the largest share of the increase"
            subtitle="All VC by stage, yearly, USD"
            coverage={<CoverageTag variant="all" />}
            summary="All four stages grew from 2019 to 2025, venture growth fastest."
            actions={
              <div className={s.segmented} role="group" aria-label="Scale">
                <button type="button" className={s.btn} aria-pressed={stackMode === "absolute"} onClick={() => setStackMode("absolute")}>
                  Amount
                </button>
                <button type="button" className={s.btn} aria-pressed={stackMode === "percent"} onClick={() => setStackMode("percent")}>
                  Share
                </button>
              </div>
            }
            table={stackedColumnsTable({ data: years, series: stages, periodHeader: "Year", formatValue: fmtCap, formatShare: fmtShare, onSelect: (k) => drill(`year ${k}`) })}
          >
            <StackedColumns
              data={years}
              series={stages}
              mode={stackMode}
              label="Capital by stage and year"
              formatValue={fmtCap}
              formatAxis={fmtCapAxis}
              formatShare={fmtShare}
              axisUnit="$B"
              onSelect={(k) => drill(`year ${k}`)}
            />
          </ChartFrame>
        </section>

        <section className={s.section} aria-labelledby="sec-ranked">
          <h2 id="sec-ranked" className={s.h2}>
            Ranked bars
          </h2>
          <ChartFrame
            headingLevel={3}
            title="Software holds 41% of capital"
            subtitle="Branches, 2026 year to date, USD"
            coverage={<CoverageTag variant="all" />}
            summary="Software is the largest branch with 41% of capital, more than twice healthcare."
            table={rankedBarsTable({ items: branches, nameHeader: "Branch", valueHeader: "Capital", formatValue: fmtCap, formatShare: fmtShare, onSelect: (id) => drill(`branch ${id}`) })}
          >
            <RankedBars items={branches} label="Capital by branch" formatValue={fmtCap} formatShare={fmtShare} onSelect={(id) => drill(`branch ${id}`)} markNoun="branches" />
          </ChartFrame>
        </section>

        <section className={s.section} aria-labelledby="sec-slope">
          <h2 id="sec-slope" className={s.h2}>
            Slope chart
          </h2>
          <ChartFrame
            headingLevel={3}
            title="Software gained 8 points of share since 2019"
            subtitle="Share of capital by branch, 2019 and 2025"
            coverage={<CoverageTag variant="all" />}
            summary="Software rose from 33% to 41% of capital; consumer fell from 14% to 8%."
            table={slopeChartTable({ items: slope, periods: ["2019", "2025"], nameHeader: "Branch", formatValue: fmtShare, formatChange: fmtPts })}
          >
            <SlopeChart items={slope} periods={["2019", "2025"]} label="Share of capital by branch, 2019 and 2025" formatValue={fmtShare} formatChange={fmtPts} onSelect={(id) => drill(`slope ${id}`)} markNoun="branches" />
          </ChartFrame>
        </section>

        <section className={s.section} aria-labelledby="sec-seg">
          <h2 id="sec-seg" className={s.h2}>
            Segment table
          </h2>
          <SegmentTable
            rows={segments}
            rowKey={(r) => r.id}
            rowLabel={(r) => r.name}
            rowHref={(r) => (r.id === "seg-2" ? undefined : `/dev/charts#${r.id}`)}
            labelHeader="Segment"
            columns={segColumns}
            caption="Segments by capital, 2026 year to date, $100M+ deals"
          />
        </section>

        <section className={s.section} aria-labelledby="sec-heat">
          <h2 id="sec-heat" className={s.h2}>
            Change heatmap
          </h2>
          <ChartFrame
            headingLevel={3}
            title="2021 was the only year most segments grew"
            subtitle="Year-on-year change in capital, $100M+ deals"
            coverage={<CoverageTag variant="large" detail="55% of capital" />}
            summary="Most segments grew in 2021 and shrank in 2022."
            table={changeHeatmapTable({ rows: heatRows, columns: heatCols, values: heatValues, rowHeader: "Segment", formatValue: fmtDelta })}
          >
            <ChangeHeatmap
              rows={heatRows}
              columns={heatCols}
              values={heatValues}
              label="Year-on-year change by segment"
              rowHeader="Segment"
              formatValue={fmtDelta}
              onSelect={(r, c) => drill(`cell ${r} ${c}`)}
            />
          </ChartFrame>
        </section>

        <section className={s.section} aria-labelledby="sec-small">
          <h2 id="sec-small" className={s.h2}>
            Delta, coverage tag and legend
          </h2>
          <ul className={s.inlineList}>
            <li>
              Capital <Delta value={0.12} format={(v) => fmtPct(v)} context="vs prior 12 months" />
            </li>
            <li>
              Deals <Delta value={-0.043} format={(v) => fmtPct(v, 1)} context="vs prior 12 months" />
            </li>
            <li>
              Share <Delta value={0} format={(v) => fmtPct(v)} />
            </li>
            <li>
              Median <Delta value={null} format={(v) => fmtPct(v)} />
            </li>
          </ul>
          <div className={s.inlineList}>
            <CoverageTag variant="all" />
            <CoverageTag variant="large" detail="55% of capital in scope" />
          </div>
          <Legend
            items={[
              { key: "a", label: "Software", swatch: "accent" },
              { key: "b", label: "Other branches", swatch: "context" },
              { key: "c", label: "Preliminary", swatch: "preliminary" },
              { key: "d", label: "Deals under $100M", swatch: "residual" },
              { key: "e", label: "Partial period", swatch: { glyph: "*" } },
              { key: "f", label: "Series 2", swatch: "series-2" },
              { key: "g", label: "Trend line", swatch: "line" },
            ]}
          />
        </section>
      </main>
    </div>
  );
}
