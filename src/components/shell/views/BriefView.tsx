"use client";
import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { briefTakeaways, dataThrough, legacyRedirect, scopeName, type Dataset, type Takeaway, type TakeawayChart } from "@/lib/v2";
import { useData } from "../DataProvider";
import { useGlobalState } from "../useGlobalState";
import { Controls } from "../Controls";
import { CoverageTag, TableScroll } from "../Annotations";
import { Pending } from "../common";
import { cap, share } from "../fmt";
import p from "../page.module.css";
import t from "../table.module.css";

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

/** The takeaway's chart data as a compact table, until the small chart is slotted in. */
function ChartTable({ chart, caption }: { chart: TakeawayChart; caption: string }) {
  let head: string[];
  let numeric: boolean[];
  let rows: { key: string; cells: string[]; mark: boolean }[];
  switch (chart.kind) {
    case "pair":
      head = ["Window", "Capital", "Note"];
      numeric = [false, true, false];
      rows = chart.items.map((x) => ({ key: x.label, cells: [x.label, val(chart.unit, x.value), x.preliminary ? "Includes preliminary months" : ""], mark: x.highlight }));
      break;
    case "bars":
      head = ["Item", chart.unit === "cap" ? "Size" : "Share of capital"];
      numeric = [false, true];
      rows = chart.items.map((x) => ({ key: x.key, cells: [x.label, val(chart.unit, x.value)], mark: x.highlight }));
      break;
    case "slope":
      head = ["Item", chart.fromLabel, chart.toLabel];
      numeric = [false, true, true];
      rows = chart.items.map((x) => ({ key: x.key, cells: [x.label, val(chart.unit, x.from), val(chart.unit, x.to)], mark: x.highlight }));
      break;
    case "columns":
      head = ["Period", "Share of capital", "Note"];
      numeric = [false, true, false];
      rows = chart.points.map((x) => ({
        key: x.key,
        cells: [x.label, x.value === null ? "No deals" : val(chart.unit, x.value), [x.preliminary ? "Preliminary" : "", x.partial ? "Partial period" : ""].filter(Boolean).join(", ")],
        mark: false,
      }));
      break;
  }
  const marked = rows.some((r) => r.mark);
  return (
    <TableScroll label={caption} tall={rows.length > 12}>
      <table className={`${t.table} ${t.sticky}`}>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={numeric[i] ? t.n : undefined}>
                {h}
              </th>
            ))}
            {marked && <th scope="col">In focus</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" className={t.wrap}>
                {r.cells[0]}
              </th>
              {r.cells.slice(1).map((c, i) => (
                <td key={i} className={numeric[i + 1] ? t.n : undefined}>
                  {c}
                </td>
              ))}
              {marked && <td>{r.mark ? "Yes" : ""}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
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
      <figure className={p.slot} aria-label={`Small chart: ${title}`} data-chart-slot="takeaway" data-takeaway-chart={k.chart.kind}>
        <ChartTable chart={k.chart} caption={title} />
      </figure>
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
