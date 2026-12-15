import { History } from "./Research";
import type { ReactNode } from "react";
import { fmtCap, fmtN, fmtMeasure } from "@/lib/format";
import { rangeText } from "./util";
import {
  balanced,
  unknownStage,
  partition,
  prior,
  totalRows,
  rowScope,
  type Slice,
  type Ledger,
} from "@/lib/ledger";
import { themes } from "@/lib/classification";
import { Funding } from "../charts/Funding";
import { mixKeys } from "../state";
import { RowStatus, Picker, Change, Icon, ratio, share, colors, type Props } from "../Atlas";
import { useHighlight } from "../useHighlight";
import { DealPreview } from "./Deals";

function tiles(
  parts: Slice[],
  props: Props,
  select: (id: string) => void,
  highlight: ReturnType<typeof useHighlight>,
  x = 0,
  y = 0,
  w = 100,
  h = 100,
): ReactNode {
  if (!parts.length) return null;
  const measure = props.st.f.measure;
  const value = (d: Slice) => d.total[measure];
  if (parts.length === 1) {
    const r = parts[0],
      i = paletteIndex(props, r.id),
      q = share(value(r), props.l.cur.total[measure]);
    // Tiny marks have the same action on their full-size adjacent list row.
    if (w < 10 || h < 12)
      return (
        <div
          key={r.id}
          {...highlight(r.id)}
          aria-hidden
          className="tile"
          style={{
            left: x + "%",
            top: y + "%",
            width: w + "%",
            height: h + "%",
            padding: 0,
            backgroundColor: colors[i],
          }}
        />
      );
    return (
      <button
        key={r.id}
        {...highlight(r.id)}
        style={{ left: x + "%", top: y + "%", width: w + "%", height: h + "%", backgroundColor: colors[i] }}
        className={"tile " + (i === 0 ? "deep" : "")}
        title={r.name + " · " + fmtMeasure(value(r), measure)}
        aria-label={r.name + " " + q}
        onClick={() => select(r.id)}
      >
        <span>{r.name}</span>
        <strong>{q}</strong>
      </button>
    );
  }
  const total = parts.reduce((a, b) => a + value(b), 0);
  let j = 1,
    v = value(parts[0]);
  while (j < parts.length - 1 && v + value(parts[j]) / 2 < total / 2) v += value(parts[j++]);
  const f = v / total,
    a = parts.slice(0, j),
    b = parts.slice(j);
  return w * 1.8 >= h ? (
    <>
      {tiles(a, props, select, highlight, x, y, w * f, h)}
      {tiles(b, props, select, highlight, x + w * f, y, w * (1 - f), h)}
    </>
  ) : (
    <>
      {tiles(a, props, select, highlight, x, y, w, h * f)}
      {tiles(b, props, select, highlight, x, y + h * f, w, h * (1 - f))}
    </>
  );
}
function paletteIndex({ data: { meta }, st: { f, mix } }: Props, id: string) {
  const list =
    mix === "stage"
      ? meta.stages
      : mix === "geo"
        ? meta.geos
        : mix === "band"
          ? meta.bands
          : f.branch
            ? meta.leaves.filter((l) => l.branch === f.branch)
            : meta.branches;
  return id === "U"
    ? 7
    : Math.max(
        0,
        list.findIndex((x) => x.id === id),
      ) % 7;
}
function Allocation(props: Props) {
  const { data, st, set, l } = props,
    { mix, f } = st,
    m = f.measure;
  const before = prior(f);
  const controls = ["Industry", "Stage", "Geography", "Size", "Theme"];
  function select(id: string) {
    if (mix === "leaf") {
      props.inspect({ kind: f.branch ? "leaf" : "branch", id });
    } else if (mix === "theme") set({ v: "explore", chart: "themes", topic: id, without: null, theme: null });
    else
      set({
        [mix === "stage" ? "st" : mix]: f[mix] === null ? id : null,
        theme: mix === "band" && id !== "ge100" ? null : st.theme,
      });
  }
  const highlight = useHighlight();
  function body() {
    if (mix === "theme") {
      if (l.below || !data.deals) return <RowStatus data={data} l={l} />;
      const denominator = l.recorded[m];
      if (!denominator) return <p>No eligible rounds.</p>;
      return (
        <>
          <p>
            {fmtCap(data.meta.dealFloor)}+ rounds · {fmtMeasure(denominator, m)}{" "}
            {m === "n" ? "deals" : "invested"} · Themes may overlap
          </p>
          {themes.map((t) => {
            const value = totalRows(rowScope(l.rows, t.id, null))[m],
              q = share(value, denominator);
            return (
              <button className="band" key={t.id} onClick={() => select(t.id)}>
                <span>{t.name}</span>
                <i>
                  <b style={{ width: (100 * value) / denominator + "%" }} />
                </i>
                <strong>{fmtMeasure(value, m)}</strong>
                {q}
              </button>
            );
          })}
        </>
      );
    }

    if (mix === "stage" && (unknownStage(data, f) || (before && unknownStage(data, before))))
      return <p>An excluded round has no mapped stage. Restore All Rounds to compare stages.</p>;
    const parts = partition(data, f, mix);
    if (!parts) return <p>Use industry with one filter only — stage, geography or size.</p>;
    if (!balanced(parts, l)) return <p role="alert">Breakdown differs from the cube. See Methods.</p>;
    if (!l.cur.total[m]) return <p>No disclosed deals in this selection.</p>;
    if (mix !== "band") parts.sort((a, b) => b.total[m] - a.total[m]);
    const old = before ? partition(data, before, mix) : null;
    return (
      <>
        {mix === "band" && st.theme && <p>Selecting a band under $100M clears the list theme.</p>}
        <div className="split">
          <div className="map">
            {tiles(
              parts.filter((r) => r.total[m] > 0),
              props,
              select,
              highlight,
            )}
          </div>
          <div className="list">
            <div className="item labels">
              <span>Category</span>
              <span>{m === "cap" ? "Capital" : "Deals"}</span>
              <span>Share</span>
              <span>Change</span>
            </div>
            {parts.map((r) => (
              <button className="item" key={r.id} {...highlight(r.id)} onClick={() => select(r.id)}>
                <span>
                  <i style={{ background: colors[paletteIndex(props, r.id)] }} />
                  {r.name}
                </span>
                <b>{fmtMeasure(r.total[m], m)}</b>
                <span>{share(r.total[m], l.cur.total[m])}</span>
                <Change value={r.total[m]} old={old?.find((x) => x.id === r.id)?.total[m]} />
              </button>
            ))}
          </div>
        </div>
      </>
    );
  }
  return (
    <section
      className="section"
      data-chart={controls[mixKeys.indexOf(mix)] + (m === "cap" ? " · Capital Allocation" : " · Deal Mix")}
    >
      <div className="row">
        <h2>{m === "cap" ? "Capital Allocation" : "Deal Mix"}</h2>
        <div className="tabs">
          {mixKeys.map((key, i) => (
            <button aria-pressed={mix === key} key={key} onClick={() => set({ mix: key })}>
              {controls[i]}
            </button>
          ))}
        </div>
      </div>
      {body()}
    </section>
  );
}
export function Overview(props: Props) {
  const { st, set, data, l, previous } = props,
    { f } = st,
    m = f.measure,
    cur = l.cur.total,
    old = previous?.cur.total;
  const before = prior(f);
  const avg = ratio(cur.cap, cur.n);
  const big = (scope: Ledger | null) =>
    scope?.eligible ? ratio(scope.eligible.cap, scope.cur.total.cap) : null;
  const portion = big(l);
  return (
    <>
      <section className="hero" data-chart={m === "cap" ? "Capital by Period" : "Deals by Period"}>
        <div className="fact">
          <h1>
            <Picker
              label="Primary Measure"
              value={m}
              choices={{ cap: "Capital Invested", n: "Deal Count" }}
              onChange={(ms) => set({ ms })}
            />
          </h1>
          <div className="amount">{fmtMeasure(cur[m], m)}</div>
          <div className="compare">
            {before ? (
              <>
                <Change value={cur[m]} old={old?.[m]} />
                <span>
                  vs {old && <b>{fmtMeasure(old[m], m)}</b>}
                  <small>{rangeText(data.meta, before)}</small>
                </span>
              </>
            ) : (
              "No prior period available"
            )}
          </div>
          <div className="facts">
            {m === "cap" ? (
              <div>
                <span>Deal Count</span>
                <strong>{fmtN(cur.n)}</strong>
                <Change value={cur.n} old={old?.n} />
              </div>
            ) : (
              <div>
                <span>Capital Invested</span>
                <strong>{fmtCap(cur.cap)}</strong>
                <Change value={cur.cap} old={old?.cap} />
              </div>
            )}
            <div>
              <span>Average Deal Size</span>
              <strong>{avg === null ? "—" : fmtCap(avg)}</strong>
              <Change value={avg} old={old ? ratio(old.cap, old.n) : null} />
            </div>
            <div>
              <span>{fmtCap(data.meta.dealFloor)}+ Capital Share</span>
              <strong>{portion === null ? "—" : share(portion, 1)}</strong>
              <Change value={portion} old={big(previous)} points />
            </div>
            {!l.eligible && <small>Size split unavailable with these filters.</small>}
          </div>
        </div>
        <Funding key={[f.from, f.to, f.gran].join("-")} {...props} />
      </section>
      <div className="research-links">
        <button className="txt" onClick={()=>set({v:"explore",chart:"review"})}>Market Review <Icon name="arrow"/></button>
        <button className="txt" onClick={() => set({ v: "explore", chart: "evidence",queue:null, take:null,proof:null,gapOrder:null })}>
          Evidence <Icon name="arrow" />
        </button>
        <button className="txt" onClick={() => set({ v: "explore", chart: "breadth" })}>
          Market Breadth <Icon name="arrow" />
        </button>
        <button className="txt" onClick={() => set({ v: "explore", chart: "momentum" })}>
          Momentum Matrix <Icon name="arrow" />
        </button>
        <button className="txt" onClick={() => set({ v: "explore", chart: "compare" })}>
          Compare Markets <Icon name="arrow" />
        </button>
        <button
          className="txt"
          onClick={() =>
            set({ v: "explore", chart: "themes", topic: st.theme ?? "ai", theme: null, without: null })
          }
        >
          Theme Intelligence <Icon name="arrow" />
        </button>
        <button className="txt" onClick={() => set({ v: "explore", chart: "attribution" })}>
          Attribution <Icon name="arrow" />
        </button>
        <button
          className="txt"
          onClick={() =>
            set({
              v: "explore",
              chart: "monitor",
              from: data.meta.dataEnd,
              to: data.meta.dataEnd,
              compare: null,
            })
          }
        >
          Latest Monthly Changes <Icon name="arrow" />
        </button>
      </div>
      <Allocation {...props} />
      <History {...props} />
      <DealPreview {...props} />
    </>
  );
}
