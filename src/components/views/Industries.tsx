import { IndustryReport } from "./Research";
import { Fragment, useState } from "react";
import { software, themes } from "@/lib/classification";
import { fmtMillions, fmtCap, fmtN } from "@/lib/format";
import s from "./Signals.module.css";
import interior from "./Interior.module.css";
import { balanced, rowScope, totalRows, partition, prior, splitLeaf, type Slice } from "@/lib/ledger";
import { Icon, Change, Dialog, RowStatus, share, colors, Audit, type Props } from "../Atlas";
import { useHighlight } from "../useHighlight";
import { DealPreview } from "./Deals";
import { Review } from "./Review";
import { rangeText } from "./util";

function Spark({ values }: { values: number[] }) {
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const x = (i: number) => 3 + (values.length === 1 ? 0.5 : i / (values.length - 1)) * 119;
  const y = (v: number) => (lo === hi ? 17 : 29 - ((v - lo) * 24) / (hi - lo));
  return (
    <svg className="spark" viewBox="0 0 125 34" aria-hidden>
      <path
        d={values.map((v, i) => (i ? "L" : "M") + x(i) + " " + y(v)).join(" ")}
        fill="none"
        stroke="#005846"
        strokeWidth="1.6"
      />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={2.5} fill="#005846" />
    </svg>
  );
}

export function Industries(props: Props) {
  const { data, st, set, l, previous } = props,
    { meta } = data,
    { f } = st,
    m = f.measure;
  const [dialog, open] = useState<"residual" | "trend" | null>(null);
  const branch = meta.branches.find((b) => b.id === f.branch),
    leaf = meta.leaves.find((x) => x.id === f.leaf);
  const before = prior(f);
  const parts = leaf ? splitLeaf(data, f, l) : partition(data, f, "leaf");
  const old =
    before && previous ? (leaf ? splitLeaf(data, before, previous) : partition(data, before, "leaf")) : null;
  const z = l.cur.total;
  const taxonomy = software(meta, f.leaf);
  const overlay = themes.find((t) => t.id === st.theme);
  function choose(row: Slice, subset = false) {
    if (row.residual) return open("residual");
    if (leaf)
      return set({
        v: "deals",
        theme: subset ? st.theme : null,
        backTheme: st.theme,
        seg: row.id === "all" ? null : row.id,
      });
    if (branch) set({ l: row.id });
    else set({ b: row.id });
  }
  const highlight = useHighlight();
  function body() {
    if (!parts) {
      if (!leaf)
        return (
          <p>
            Industry breakdowns support one of geography, stage or deal size at a time.{" "}
            <button className="txt" onClick={props.editFilters}>
              Edit Market Filters
            </button>
          </p>
        );
      if (l.issues.length || !data.deals)
        return (
          <>
            {l.issues.length > 0 && <p>Segment totals withheld until row coverage reconciles.</p>}
            <RowStatus data={data} l={l} />
            <Audit l={l} data={data} />
          </>
        );
      return null;
    }
    if (!balanced(parts, l))
      return <p role="alert">Industry totals differ from this selection. Check Methods.</p>;
    if (!z.n) return <p>No deals in this selection.</p>;
    const list = parts
      .map((r, i) => ({ ...r, color: colors[r.residual || r.id === "U" ? 7 : i % 7] }))
      .sort((a, b) => Number(!!a.residual) - Number(!!b.residual) || b.total[m] - a.total[m]);
    const visible = list.filter((r) => r.total[m] > 0);
    return (
      <>
        {software(meta, f.leaf) && <Review {...props} />}
        <div
          data-chart="Industry Breakdown"
          data-scope={leaf ? "All Segments · Before Theme Filters" : undefined}
        >
          {leaf && overlay && (
            <p className="small">Full segment totals · {overlay.name} subsets are shown separately.</p>
          )}
          {!taxonomy && visible.length > 1 && (
            <div className={`stack ${interior.stack}`} aria-hidden>
              {visible.map((r) => (
                <div
                  key={r.id}
                  {...highlight(r.id)}
                  className={r.residual ? "hatch" : ""}
                  style={{ backgroundColor: r.color, flex: r.total[m] }}
                  title={r.name + " · " + share(r.total[m], z[m])}
                  onClick={() => choose(r)}
                >
                  {r.total[m] / z[m] > 0.135 && (
                    <span className={r.color === colors[0] ? "light" : ""}>{share(r.total[m], z[m])}</span>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className={(taxonomy ? s.segments + " " : "") + "ranks " + (m === "n" ? "count" : "cap")}>
            <div className="irank captions">
              <span>
                {leaf
                  ? software(meta, leaf.id)
                    ? "Segment"
                    : "Coverage"
                  : branch
                    ? "Sub-Industry"
                    : "Industry"}
              </span>
              <span className="tr">
                {f.gran === "year" ? "Annual" : f.gran === "quarter" ? "Quarterly" : "Monthly"} Trend
              </span>
              <span>Capital</span>
              <span>Deals</span>
              <span>{m === "cap" ? "Capital" : "Deal"} Share</span>
              <span>Change</span>
              <span />
            </div>
            {list
              .filter((r) => !leaf || r.total.n || r.residual || old?.some((x) => x.id === r.id && x.total.n))
              .map((r) => {
                const subset =
                  leaf && overlay && !r.residual
                    ? totalRows(rowScope(l.rows, overlay.id, r.id === "all" ? null : r.id))
                    : null;
                return (
                  <Fragment key={r.id}>
                    <button
                      {...highlight(r.id)}
                      className={"irank " + (r.residual ? "resid" : "")}
                      onClick={() => choose(r)}
                    >
                      <span>
                        {taxonomy ? (
                          <em aria-hidden className={s.weight}>
                            <b
                              className={r.residual ? "hatch" : ""}
                              style={{ width: (100 * r.total[m]) / Math.max(z[m], 1) + "%" }}
                            />
                          </em>
                        ) : (
                          <i className={r.residual ? "hatch" : ""} style={{ backgroundColor: r.color }} />
                        )}
                        {r.name}
                        {r.residual && <small>{l.low ? "Aggregate Only" : "Size Split Unavailable"}</small>}
                      </span>
                      <span className="tr">
                        <Spark values={r.trend.map((x) => x[m])} />
                      </span>
                      <span className={m === "cap" ? "emph" : ""}>{fmtCap(r.total.cap)}</span>
                      <span className={m === "n" ? "emph" : ""}>{fmtN(r.total.n)}</span>
                      <span className={interior.portion}>
                        {share(r.total[m], z[m])}
                        {!taxonomy && z[m] > 0 && (
                          <em aria-hidden>
                            <b style={{ width: (100 * r.total[m]) / z[m] + "%" }} />
                          </em>
                        )}
                      </span>
                      <Change value={r.total[m]} old={old?.find((x) => x.id === r.id)?.total[m]} />
                      <Icon name={r.residual ? "info" : "right"} />
                    </button>
                    {subset && subset.n > 0 && (
                      <button
                        className={"txt " + s.subset}
                        onClick={() => choose(r, true)}
                        aria-label={
                          r.name + " · " + overlay!.name + " Subset · " + fmtN(subset.n) + " Rounds"
                        }
                      >
                        {overlay!.name} Subset · {fmtN(subset.n)} Rounds · {fmtCap(subset.cap)}{" "}
                        <Icon name="right" />
                      </button>
                    )}
                  </Fragment>
                );
              })}
          </div>
        </div>
        <div className="explain">
          <span>
            Share of selected {m === "cap" ? "capital" : "deals"}
            {before ? " · Change vs " + rangeText(meta, before) : " · No prior period"} · Trends scaled
            separately
          </span>
          <button className="txt" onClick={() => open("trend")}>
            View Trend Data
          </button>
        </div>
        {dialog && (
          <Dialog
            title={dialog === "trend" ? "Trend Data" : l.low ? "Aggregate Remainder" : "Unverified Remainder"}
            close={() => open(null)}
          >
            {dialog === "trend" ? (
              <div className="wrap" role="region" tabIndex={0} aria-label="Period Values">
                <table>
                  <thead>
                    <tr>
                      <th>Period</th>
                      <th>Category</th>
                      <th>Capital ($M)</th>
                      <th>Deals</th>
                    </tr>
                  </thead>
                  <tbody>
                    {l.series.map(({ p }, i) =>
                      list.map((r) => (
                        <tr key={p.key + r.id}>
                          <th>
                            {p.label}
                            {p.partial ? " · Partial" : ""}
                            {p.preliminary ? " · Preliminary" : ""}
                          </th>
                          <td>{r.name}</td>
                          <td>{fmtMillions(r.trend[i].cap)}</td>
                          <td>{fmtN(r.trend[i].n)}</td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <>
                <Audit data={data} l={l} />
                <p>
                  {l.low
                    ? `No individual records are available below ${fmtCap(meta.dealFloor)}.`
                    : "Selected totals less recorded rounds. This industry cut has no independent size split."}
                </p>
              </>
            )}
          </Dialog>
        )}
      </>
    );
  }
  return (
    <>
      {branch && (
        <div className="trail">
          <button onClick={() => set({ b: null, l: null })}>All Industries</button>
          {leaf && (
            <>
              <Icon name="right" />
              <button onClick={() => set({ b: branch.id, l: null })}>{branch.name}</button>
            </>
          )}
        </div>
      )}
      <div className={interior.heading}>
        <h1>{leaf?.name ?? branch?.name ?? "Industries"}</h1>
        <div className="tabs miniTabs" role="group" aria-label="Rank Industries By">
          {["cap", "n"].map((k) => (
            <button key={k} aria-pressed={m === k} onClick={() => set({ ms: k })}>
              {k === "cap" ? "Capital" : "Deals"}
            </button>
          ))}
        </div>
      </div>
      <div className={interior.context}>
        <div className={interior.coverage}>
          <b>
            <button className="metricTap" title="Explain Capital" onClick={() => props.explain("cap")}>
              {fmtCap(z.cap)}
            </button>
          </b>{" "}
          ·{" "}
          <b>
            <button className="metricTap" title="Explain Deals" onClick={() => props.explain("n")}>
              {fmtN(z.n)} {z.n === 1 ? "deal" : "deals"}
            </button>
          </b>
          {branch &&
            l.global[m] > 0 &&
            " · " +
              share(z[m], l.global[m]) +
              (st.lens === "all" ? " of global " : " of adjusted global ") +
              (m === "cap" ? "capital" : "deals")}
        </div>
        {!branch &&
          meta.leaves
            .filter((x) => software(meta, x.id))
            .map((x) => (
              <button
                key={x.id}
                className="txt"
                onClick={() =>
                  set({
                    b: x.branch,
                    l: x.id,
                    theme: null,
                    ...([f.stage, f.geo, f.band].filter((x) => x !== null).length > 1
                      ? { st: null, geo: null, band: null }
                      : {}),
                  })
                }
              >
                Software Taxonomy
                {[f.stage, f.geo, f.band].filter((x) => x !== null).length > 1 ? " · Clear Filters" : ""}{" "}
                <Icon name="arrow" />
              </button>
            ))}
      </div>
      {body()}
      {branch && <IndustryReport {...props} />}
      {branch && <DealPreview {...props} />}
    </>
  );
}
