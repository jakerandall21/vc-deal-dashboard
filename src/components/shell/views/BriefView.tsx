"use client";
import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { briefTakeaways, dataThrough, legacyRedirect, pointsText, scopeName, type Dataset, type Takeaway, type TakeawayChart } from "@/lib/v2";
import { ChartFrame, RankedBars, SlopeChart, TimeColumns, type RankedItem, type TableSpec } from "@/components/viz";
import { trendText } from "../charts";
import { useData } from "../DataProvider";
import { useGlobalState } from "../useGlobalState";
import { Controls } from "../Controls";
import { CoverageTag } from "../Annotations";
import { Pending } from "../common";
import { cap, share } from "../fmt";
import p from "../page.module.css";

/** Visible title for a takeaway's chart data, from the chart's own labels. */
function chartTitle(c: TakeawayChart): string {
  switch (c.kind) {
    case "pair":
      return "Capital in the prior and latest 12 months";
    case "bars":
      return c.unit === "cap" ? "Size of each deal" : "Share of capital by group";
    case "slope":
      return `Share of capital, ${c.fromLabel} and ${c.toLabel}`;
    case "columns":
      return "Share of capital by period";
  }
}

const val = (unit: "cap" | "share", v: number) => (unit === "cap" ? cap(v) : share(v));
const shareAxis = (v: number) => `${Math.round(v * 100)}%`;

/** The takeaway's chart data as a table, for the frame's "View as table" toggle. */
function chartTable(chart: TakeawayChart): TableSpec {
  const mark = (h: boolean) => (h ? "Yes" : "");
  switch (chart.kind) {
    case "pair":
      return {
        columns: [{ key: "w", label: "Window" }, { key: "v", label: "Capital", numeric: true }, { key: "n", label: "Note" }],
        rows: chart.items.map((x) => ({ key: x.label, cells: [x.label, val(chart.unit, x.value), x.preliminary ? "Includes preliminary months" : ""] })),
      };
    case "bars":
      return {
        columns: [{ key: "i", label: "Item" }, { key: "v", label: chart.unit === "cap" ? "Size" : "Share of capital", numeric: true }, { key: "f", label: "In focus" }],
        rows: chart.items.map((x) => ({ key: x.key, cells: [x.label, val(chart.unit, x.value), mark(x.highlight)] })),
      };
    case "slope":
      return {
        columns: [
          { key: "i", label: "Item" },
          { key: "a", label: chart.fromLabel, numeric: true },
          { key: "b", label: chart.toLabel, numeric: true },
          { key: "c", label: "Change" },
          { key: "f", label: "In focus" },
        ],
        rows: chart.items.map((x) => ({ key: x.key, cells: [x.label, val(chart.unit, x.from), val(chart.unit, x.to), pointsText(x.to - x.from), mark(x.highlight)] })),
      };
    case "columns":
      return {
        columns: [{ key: "p", label: "Period" }, { key: "v", label: "Share of capital", numeric: true }, { key: "n", label: "Note" }],
        rows: chart.points.map((x) => ({
          key: x.key,
          cells: [x.label, x.value === null ? "No deals" : val(chart.unit, x.value), [x.preliminary ? "Preliminary" : "", x.partial ? "Partial period" : ""].filter(Boolean).join(", ")],
        })),
      };
  }
}

/** One generated sentence describing the small chart. */
function chartSummary(chart: TakeawayChart): string {
  switch (chart.kind) {
    case "pair":
    case "bars": {
      const items = chart.kind === "bars" ? firstFive(chart.items) : chart.items;
      return `${items.map((x) => `${x.label} ${val(chart.unit, x.value)}`).join("; ")}.`;
    }
    case "slope":
      return `${chart.items.map((x) => `${x.label} from ${val(chart.unit, x.from)} to ${val(chart.unit, x.to)}`).join("; ")}.`;
    case "columns": {
      const pts = chart.points.map((x) => ({ label: x.label, value: x.value ?? 0, preliminary: x.preliminary }));
      return trendText(pts, "Share of capital", (v) => share(v), "period").summary;
    }
  }
}

/** Small chart per takeaway kind: two bars, up to five ranked bars, a slope chart or compact columns. */
function TakeawayChartView({ chart, title }: { chart: TakeawayChart; title: string }) {
  const fmt = (v: number) => val(chart.unit, v);
  switch (chart.kind) {
    case "pair":
    case "bars": {
      const src = chart.kind === "bars" ? firstFive(chart.items) : chart.items.map((x) => ({ ...x, key: x.label }));
      const anyFocus = src.some((x) => x.highlight);
      const items: RankedItem[] = src.map((x) => ({
        id: x.key,
        label: x.label,
        value: x.value,
        variant: !anyFocus ? "normal" : x.highlight ? "focus" : "context",
        note: [x.highlight ? "In focus" : "", "preliminary" in x && x.preliminary ? "Includes preliminary months" : ""].filter(Boolean).join(", ") || undefined,
      }));
      return <RankedBars items={items} label={title} formatValue={fmt} markNoun="items" />;
    }
    case "slope":
      return (
        <SlopeChart
          items={chart.items.map((x) => ({ id: x.key, label: x.label, from: x.from, to: x.to, variant: x.highlight ? "focus" : "context" }))}
          periods={[chart.fromLabel, chart.toLabel]}
          label={title}
          formatValue={fmt}
          formatChange={pointsText}
          height={180}
          markNoun="items"
        />
      );
    case "columns":
      return (
        <TimeColumns
          data={chart.points.map((x) => ({ key: x.key, label: x.label, value: x.value ?? 0, preliminary: x.preliminary, partial: x.partial }))}
          label={title}
          valueName="Share of capital"
          formatValue={fmt}
          formatAxis={shareAxis}
          valueLabels="max-and-last"
          height={170}
        />
      );
  }
}

/** The first five items, keeping the item in focus: it replaces the fifth when it ranks lower. */
function firstFive<T extends { highlight: boolean }>(items: T[]): T[] {
  const head = items.slice(0, 5);
  const focus = items.findIndex((x) => x.highlight);
  return focus >= 5 ? [...items.slice(0, 4), items[focus]] : head;
}

/** Visible note for anything the chart marks besides its values. */
function chartFootnote(chart: TakeawayChart): string | null {
  const out: string[] = [];
  if (chart.kind === "pair" && chart.items.some((x) => x.preliminary)) out.push(`${chart.items.filter((x) => x.preliminary).map((x) => x.label).join(" and ")} includes preliminary months.`);
  if ((chart.kind === "bars" || chart.kind === "slope") && chart.items.some((x) => x.highlight)) out.push("The item in focus is drawn in colour with a bold label; the others are gray.");
  if (chart.kind === "bars" && chart.items.length > 5) out.push(`The chart shows 5 of ${chart.items.length}; the table view lists all of them.`);
  return out.length ? out.join(" ") : null;
}

function linkLabel(ds: Dataset, k: Takeaway): string {
  if (k.link.href.startsWith("/companies")) return "See these deals in Companies and deals";
  return `Explore ${scopeName(ds, k.link.scope)}`;
}

function TakeawayCard({ ds, k }: { ds: Dataset; k: Takeaway }) {
  const hid = `takeaway-${k.id}`;
  const title = chartTitle(k.chart);
  return (
    <article className={p.card} aria-labelledby={hid} data-takeaway={k.id}>
      <h2 id={hid}>{k.sentence}</h2>
      <p className={p.detail}>{k.detail}</p>
      <CoverageTag coverage={k.coverage} mixed={k.mixedSources} />
      <div className={p.miniChart} data-chart-slot="takeaway" data-takeaway-chart={k.chart.kind}>
        <ChartFrame
          headingLevel={3}
          title={title}
          summary={chartSummary(k.chart)}
          table={chartTable(k.chart)}
          footnote={chartFootnote(k.chart) ? <p>{chartFootnote(k.chart)}</p> : undefined}
        >
          <TakeawayChartView chart={k.chart} title={title} />
        </ChartFrame>
      </div>
      <p>
        <Link href={k.link.href}>{linkLabel(ds, k)}</Link>
      </p>
    </article>
  );
}

/** / (Brief): generated takeaways for the period with their chart data and links into Explore. */
export function BriefView() {
  const d = useData();
  const ds = d.status === "ready" ? d.ds : null;
  const url = useGlobalState(ds);
  const router = useRouter();
  const redirect = useMemo(() => (ds ? legacyRedirect(ds, url.params) : null), [ds, url.params]);
  useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);
  const takeaways = useMemo(() => (ds && url.state && !redirect ? briefTakeaways(ds, url.state) : []), [ds, url.state, redirect]);

  if (!ds || !url.state) return <Pending title="Brief" />;
  if (redirect)
    return (
      <div className={p.pageHead}>
        <h1>Brief</h1>
        <p className={p.status}>
          This is a link from the previous version. Opening <Link href={redirect}>its new address</Link>.
        </p>
      </div>
    );
  const rowsLoading = d.status === "ready" && d.rows === "loading";
  return (
    <div className={p.grid}>
      <div className={p.pageHead}>
        <h1>Brief</h1>
        <p className={p.kicker}>{dataThrough(ds).text}</p>
      </div>
      <Controls ds={ds} url={url} show={{ period: true, filters: true }} />
      {url.state.exclude !== null && (
        <p className={p.status}>The Brief always counts every deal, so the &ldquo;excluding the largest deals&rdquo; lens set elsewhere does not apply here.</p>
      )}
      {rowsLoading && <p className={p.status}>Takeaways that need deal rows appear when the rows finish loading.</p>}
      {takeaways.length ? (
        <ol className={p.cards} aria-label="Takeaways">
          {takeaways.map((k) => (
            <li key={k.id}>
              <TakeawayCard ds={ds} k={k} />
            </li>
          ))}
        </ol>
      ) : (
        <p className={p.status}>No takeaway can be computed for this period and these filters. Takeaways that compare 12-month windows need 24 months of data before the end of the period.</p>
      )}
    </div>
  );
}
