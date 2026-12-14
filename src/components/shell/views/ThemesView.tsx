"use client";
import { useMemo } from "react";
import { capText, dealsText, scopeHref, themesOverview } from "@/lib/v2";
import { useData } from "../DataProvider";
import { useGlobalState } from "../useGlobalState";
import { Controls } from "../Controls";
import { CoverageTag, UnavailableNote } from "../Annotations";
import { SegmentTable } from "@/components/viz";
import { Pending } from "../common";
import { MEASURE_NAME, OTHER, count, measureValue, share } from "../fmt";
import p from "../page.module.css";

/** /themes: PitchBook verticals over $100M+ rows, with the overlap caveat up front. */
const GRAN_WORD = { month: "month", quarter: "quarter", year: "year" } as const;

export function ThemesView() {
  const d = useData();
  const ds = d.status === "ready" ? d.ds : null;
  const url = useGlobalState(ds);
  const r = useMemo(() => (ds && url.state ? themesOverview(ds, url.state) : null), [ds, url.state]);

  if (!ds || !url.state || !r) return <Pending title="Themes" />;
  const state = url.state;
  const m = state.measure;
  const o = OTHER[m];
  const range = r.status === "ok" && r.series.length ? `${r.series[0].label} to ${r.series[r.series.length - 1].label}` : "";

  return (
    <div className={p.grid}>
      <div className={p.pageHead}>
        <h1>Themes</h1>
        <p className={p.kicker}>PitchBook verticals across deals of {capText(ds.meta.dealFloor)} or more. Each theme opens the Explore panels for that vertical.</p>
      </div>
      {r.status !== "ok" ? (
        <>
          <Controls ds={ds} url={url} show={{ period: true, measure: true, filters: true }} />
          <UnavailableNote reason={r.reason} />
        </>
      ) : (
        <>
          <p className={p.caveat} data-overlap="">
            <strong>Read with care.</strong> {r.overlap.text}
          </p>
          <Controls ds={ds} url={url} show={{ period: true, measure: true, filters: true }} />
          <section className={p.panel} aria-labelledby="themes-heading">
            <h2 id="themes-heading">All themes</h2>
            <CoverageTag coverage={r.coverage} />
            <ul className={p.notes}>
              <li>
                Matching deal rows, each counted once: {capText(r.rowsTotal.cap)} across {dealsText(r.rowsTotal.n)}.
              </li>
              <li>
                Sum over all themes: {capText(r.sumOfThemes.cap)} across {dealsText(r.sumOfThemes.n)}. This is larger than the rows total because deals carry several verticals.
              </li>
              <li>
                Deals with no vertical: {capText(r.untagged.cap)} across {dealsText(r.untagged.n)}.
              </li>
            </ul>
            <div data-panel="themes" className={p.slot}>
              {r.themes.length ? (
                <SegmentTable
                  rows={r.themes}
                  rowKey={(th) => th.slug}
                  rowLabel={(th) => th.name}
                  rowHref={(th) => scopeHref(ds, th.scope, state)}
                  labelHeader="Theme"
                  caption={`Themes ranked by ${MEASURE_NAME[m].toLowerCase()}, ${range}. Shares are of all matching rows and overlap, so they do not add to 100%.`}
                  initialSort={{ key: m, direction: "descending" }}
                  columns={[
                    { kind: "number", key: m, label: MEASURE_NAME[m], value: (th) => th.total[m], format: (v) => measureValue({ cap: v, n: v }, m), bar: true },
                    { kind: "number", key: `${m}s`, label: `Share of ${m === "cap" ? "capital" : "deals"}`, value: (th) => th.share[m], format: (v) => share(v) },
                    { kind: "number", key: o, label: MEASURE_NAME[o], value: (th) => th.total[o], format: (v) => measureValue({ cap: v, n: v }, o) },
                    { kind: "number", key: "companies", label: "Companies", value: (th) => th.companies, format: count },
                    {
                      kind: "spark",
                      key: "trend",
                      label: `${MEASURE_NAME[m]} by ${GRAN_WORD[state.gran]}`,
                      values: (th) => th.series.map((x) => x[m]),
                      format: (v) => measureValue({ cap: v, n: v }, m),
                      range: r.series.length ? [r.series[0].label, r.series[r.series.length - 1].label] : undefined,
                    },
                  ]}
                />
              ) : (
                <p className={p.status}>No deal of {capText(ds.meta.dealFloor)} or more carries a vertical in this period with these filters.</p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
