"use client";
import { useMemo } from "react";
import Link from "next/link";
import { capText, dealsText, scopeHref, themesOverview } from "@/lib/v2";
import { useData } from "../DataProvider";
import { useGlobalState } from "../useGlobalState";
import { Controls } from "../Controls";
import { CoverageTag, TableScroll, UnavailableNote } from "../Annotations";
import { Pending } from "../common";
import { MEASURE_NAME, OTHER, count, measureValue, share } from "../fmt";
import p from "../page.module.css";
import t from "../table.module.css";

/** /themes: PitchBook verticals over $100M+ rows, with the overlap caveat up front. */
export function ThemesView() {
  const d = useData();
  const ds = d.status === "ready" ? d.ds : null;
  const url = useGlobalState(ds);
  const r = useMemo(() => (ds && url.state ? themesOverview(ds, url.state) : null), [ds, url.state]);

  if (!ds || !url.state || !r) return <Pending title="Themes" />;
  const state = url.state;
  const m = state.measure;
  const order = [m, OTHER[m]] as const;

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
                <TableScroll label="Themes table" tall={r.themes.length > 16}>
                  <table className={`${t.table} ${t.sticky}`}>
                    <caption>
                      Themes ranked by {MEASURE_NAME[m].toLowerCase()}. Shares are of all matching rows and overlap, so they do not add to 100%.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Theme</th>
                        {order.map((k) => [
                          <th key={k} scope="col" className={t.n}>
                            {MEASURE_NAME[k]}
                          </th>,
                          <th key={`${k}s`} scope="col" className={t.n}>
                            Share of {k === "cap" ? "capital" : "deals"}
                          </th>,
                        ])}
                        <th scope="col" className={t.n}>
                          Companies
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.themes.map((th) => (
                        <tr key={th.slug}>
                          <th scope="row" className={t.wrap}>
                            <Link href={scopeHref(ds, th.scope, state)}>{th.name}</Link>
                          </th>
                          {order.map((k) => [
                            <td key={k} className={t.n}>
                              {measureValue(th.total, k)}
                            </td>,
                            <td key={`${k}s`} className={`${t.n} ${t.muted}`}>
                              {share(th.share[k])}
                            </td>,
                          ])}
                          <td className={t.n}>{count(th.companies)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableScroll>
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
