import { Spotlight } from "./Structure";
import { AnalysisNav } from "../AnalysisNav";
import { Rolling } from "./Rolling";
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
import { supported } from "@/lib/query";
import { mixKeys } from "../state";
import { Icon, RowStatus, Picker, Change, ratio, share, colors, type Props } from "../Atlas";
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
    { mix: requested, f } = st,
    m = f.measure;
  const before = prior(f);
  const controls = ["Industry", "Stage", "Geography", "Size", "Theme"];
  const available = (k: typeof requested) => (k === "theme" ? !l.below : supported(f, k));
  const mix = available(requested)
    ? requested
    : (mixKeys.find((k) => available(k) && k !== "theme" && (k === "leaf" ? !f.leaf : f[k] === null)) ??
      "stage");
  const effective = mix === requested ? props : { ...props, st: { ...st, mix } };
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
    if (!parts)
      return (
        <p>
          Choose one of geography, stage or size to see industries.{" "}
          <button className="txt" onClick={props.editFilters}>
            Edit Market Filters
          </button>
        </p>
      );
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
              effective,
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
                  <i style={{ background: colors[paletteIndex(effective, r.id)] }} />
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
      data-scope={mix === "theme" ? "All $100M+ Records · Themes May Overlap" : "Selected Market"}
      data-chart={controls[mixKeys.indexOf(mix)] + (m === "cap" ? " · Capital Allocation" : " · Deal Mix")}
    >
      <div className="row">
        <h2>{m === "cap" ? "Capital Allocation" : "Deal Mix"}</h2>
        <div className="tabs">
          {mixKeys.map((key, i) => (
            <button
              aria-pressed={mix === key}
              disabled={!available(key)}
              title={!available(key) ? "Unavailable with this market selection" : undefined}
              key={key}
              onClick={() => set({ mix: key })}
            >
              {controls[i]}
            </button>
          ))}
        </div>
      </div>
      {mixKeys.some((k) => !available(k)) && (
        <p className="small">
          {l.below ? "Themes require $100M+ records. " : ""}
          {mixKeys.some((k) => k !== "theme" && !available(k))
            ? "Industry supports one additional filter. "
            : ""}
          <button className="txt" onClick={props.editFilters}>
            Edit Market Filters
          </button>
        </p>
      )}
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
          <div className="amount">
            <button className="metricTap" title="Explain This Number" onClick={() => props.explain(m)}>
              {fmtMeasure(cur[m], m)}
            </button>
          </div>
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
                <strong>
                  <button className="metricTap" onClick={() => props.explain("n")}>
                    {fmtN(cur.n)}
                  </button>
                </strong>
                <Change value={cur.n} old={old?.n} />
              </div>
            ) : (
              <div>
                <span>Capital Invested</span>
                <strong>
                  <button className="metricTap" onClick={() => props.explain("cap")}>
                    {fmtCap(cur.cap)}
                  </button>
                </strong>
                <Change value={cur.cap} old={old?.cap} />
              </div>
            )}
            <div>
              <span>Average Deal Size</span>
              <strong>
                <button className="metricTap" onClick={() => props.explain("avg")}>
                  {avg === null ? "—" : fmtCap(avg)}
                </button>
              </strong>
              <Change value={avg} old={old ? ratio(old.cap, old.n) : null} />
            </div>
            <div>
              <span>{fmtCap(data.meta.dealFloor)}+ Capital Share</span>
              <strong>
                <button className="metricTap" onClick={() => props.explain("share")}>
                  {portion === null ? "—" : share(portion, 1)}
                </button>
              </strong>
              <Change value={portion} old={big(previous)} points />
            </div>
            {!l.eligible && <small>Size split unavailable with these filters.</small>}
          </div>
          <div className="modelActions" data-no-export>
            <button
              className="btn primary"
              disabled={props.blocked || !data.deals}
              onClick={() => props.model()}
            >
              <Icon name="filters" />
              {st.lens === "custom" ? "Edit Scenario" : "Model Scenario"}
            </button>
            <button className="txt" onClick={() => props.explain(m)}>
              Calculation <Icon name="right" />
            </button>
          </div>
        </div>
        <Funding key={[f.from, f.to, f.gran].join("-")} {...props} />
      </section>
      <Spotlight p={props} key={JSON.stringify([st.lens, f])} />
      <AnalysisNav p={props} overview />
      <Rolling p={props} />
      <Allocation {...props} />
      <DealPreview {...props} />
    </>
  );
}
