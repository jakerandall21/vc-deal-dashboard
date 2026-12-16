import { useState } from "react";
import { companies } from "@/lib/research";
import { fmtCap, fmtMeasure } from "@/lib/format";
import { Rolling } from "./Rolling";
import { balanced, globalCut, partition, ledger, exact, equal, sum } from "@/lib/ledger";
import { Icon, Picker, RowStatus, share, type Props } from "../Atlas";
import s from "./Research.module.css";

export function IndustryReport(p: Props) {
  const {
      st: { f },
      l,
      data,
      set,
      blocked,
    } = p,
    m = f.measure;
  const [mode, choose] = useState("share");
  const [dim, change] = useState("stage");
  const [index, pick] = useState<number | null>(null);
  if (blocked) return <p>Check Methods before viewing the research breakdown.</p>;
  const global = ledger(data, globalCut(f));
  if (!equal(sum(global.series.map((x) => x.v)), l.global))
    return <p role="alert">Global periods do not reconcile.</p>;
  const points = l.series.map(({ p, v }, i) => ({
    label: p.label + (p.partial ? " *" : "") + (p.preliminary ? " †" : ""),
    v,
    total: global.series[i].v[m],
  }));
  const value = (x: (typeof points)[number]) =>
    mode === "share" ? (x.total ? x.v[m] / x.total : null) : x.v[m];
  const max = Math.max(...points.map((x) => value(x) ?? 0)) || 1;
  const active = points[index ?? -1] ?? points[points.length - 1];
  const selected = f.stage !== null ? "stage" : f.geo !== null ? "geo" : f.band !== null ? "band" : null;
  const cut = selected ?? dim;
  const parts = partition(data, f, cut as "stage" | "geo" | "band");
  const leaders = companies(l.rows.filter((d) => d.companyId)).slice(0, 5);
  return (
    <>
      <section className={s.section} data-chart="Industry Trend">
        <div className={s.flex}>
          <h2>
            {mode === "share"
              ? "Share of Global " + (m === "cap" ? "Capital" : "Deals")
              : m === "cap"
                ? "Capital by Period"
                : "Deals by Period"}
          </h2>
          <div className={s.tools}>
            <Picker
              label="Industry Trend"
              value={mode}
              choices={{ share: "Global Share", total: "Total" }}
              onChange={choose}
            />
            <Picker
              label="Time Grouping"
              value={f.gran[0]}
              choices={{ m: "Monthly", q: "Quarterly", y: "Yearly" }}
              onChange={(g) => set({ g })}
            />
          </div>
        </div>
        <div className={s.trend} onMouseLeave={() => pick(null)}>
          {points.map((x, i) => (
            <button
              key={x.label}
              tabIndex={active === x ? 0 : -1}
              onKeyDown={(event) => {
                const next = (
                  { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: points.length - 1 } as Record<
                    string,
                    number
                  >
                )[event.key];
                if (next !== undefined) {
                  event.preventDefault();
                  event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
                }
              }}
              onFocus={() => pick(i)}
              onMouseEnter={() => pick(i)}
              onClick={() => pick(i)}
              aria-pressed={active === x}
              aria-label={x.label + " · " + exact(x.v) + " · " + share(x.v[m], x.total)}
            >
              <i style={{ height: (100 * (value(x) ?? 0)) / max + "%" }} />
            </button>
          ))}
        </div>
        <div className={s.flex}>
          <small>{points[0].label}</small>
          <b>
            {active.label} · {fmtMeasure(active.v[m], m)} · {share(active.v[m], active.total)} of Global
          </b>
          <small>{points.at(-1)?.label}</small>
        </div>
        <small>
          {l.series.some((x) => x.p.partial) && "* Partial Period  "}
          {l.series.some((x) => x.p.preliminary) && "† Preliminary"}
        </small>
        <details className={s.fold}>
          <summary>Global Share Data</summary>
          <div className="wrap" role="region" aria-label="Global Share Data" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Selected</th>
                  <th>Global</th>
                  <th>Share</th>
                </tr>
              </thead>
              <tbody>
                {points.map((x) => (
                  <tr key={x.label}>
                    <th scope="row">{x.label}</th>
                    <td>{fmtMeasure(x.v[m], m)}</td>
                    <td>{fmtMeasure(x.total, m)}</td>
                    <td>{share(x.v[m], x.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <div className={s.twins}>
        <section data-chart="Industry Composition">
          <div className={s.flex}>
            <h2>Composition</h2>
            <Picker
              label="Industry Composition"
              value={cut}
              choices={{ stage: "Stage", geo: "Geography", band: "Deal Size" }}
              onChange={(v) => {
                change(v);
                if (selected) set({ st: null, geo: null, band: null });
              }}
            />
          </div>
          {selected && (
            <small>
              Switching breakdowns clears the current{" "}
              {selected === "geo" ? "geography" : selected === "stage" ? "stage" : "size"} filter.
            </small>
          )}
          {parts && balanced(parts, l) ? (
            parts.map((r) => (
              <button
                className={s.mini}
                key={r.id}
                onClick={() =>
                  set({
                    [cut === "stage" ? "st" : cut]: selected ? null : r.id,
                    theme: cut === "band" && r.id !== "ge100" ? null : p.st.theme,
                  })
                }
              >
                <span>{r.name}</span>
                <i>
                  <b style={{ width: (100 * r.total[m]) / (l.cur.total[m] || 1) + "%" }} />
                </i>
                <strong>{fmtMeasure(r.total[m], m)}</strong>
                <span>{share(r.total[m], l.cur.total[m])}</span>
              </button>
            ))
          ) : (
            <p>Stage coverage is incomplete. Choose a different breakdown.</p>
          )}
        </section>
        <section data-chart="Largest Companies">
          <div className={s.flex}>
            <h2>Largest Companies</h2>
            <button
              className="txt"
              disabled={leaders.length < 2}
              onClick={() =>
                set({
                  v: "deals",
                  desk: "compare",
                  theme: null,
                  peers: JSON.stringify(leaders.slice(0, 2).map((x) => x.id)),
                })
              }
            >
              Compare <Icon name="arrow" />
            </button>
          </div>
          {leaders.length ? (
            <>
              <small>
                Top {leaders.length} · {share(sum(leaders.map((d) => d.total)).cap, l.cur.total.cap)} of
                selected capital · $100M+ records with company IDs{p.st.theme ? " · All Themes" : ""}
              </small>
              {leaders.map((c) => (
                <button
                  key={c.id}
                  className={s.line}
                  onClick={() => set({ v: "deals", deal: c.latest.id, origin: "industries", theme: null })}
                >
                  <span>{c.latest.company}</span>
                  <small>
                    {c.total.n} {c.total.n === 1 ? "round" : "rounds"}
                  </small>
                  <b>{fmtCap(c.total.cap)}</b>
                  <Icon name="right" />
                </button>
              ))}
            </>
          ) : !data.deals || l.below ? (
            <RowStatus data={data} l={l} />
          ) : (
            <p>No $100M+ records with company IDs in this selection.</p>
          )}
        </section>
      </div>
      <Rolling p={p} />
    </>
  );
}
