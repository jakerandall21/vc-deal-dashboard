import { useMemo, useState } from "react";
import { benchmark, historyWindows, companies } from "@/lib/research";
import { fmtCap, fmtN, fmtMeasure, fmtMillions } from "@/lib/format";
import { balanced, globalCut, partition, ledger, exact, equal, sum } from "@/lib/ledger";
import { monthLabel } from "@/lib/query";
import { Icon, Picker, share, type Props } from "../Atlas";
import { rangeText } from "./util";
import s from "./Research.module.css";

export function History({ data, st, l, blocked }: Props) {
  const f = st.f,
    m = f.measure,
    length = f.to - f.from + 1;
  const series = useMemo(() => (blocked ? [] : historyWindows(data, f, st.lens)), [data, f, st.lens, blocked]);
  const [inspect, show] = useState<number | null>(null);
  if (blocked) return null;
  const value = l.cur.total[m];
  const stats = benchmark(
    value,
    series.map((d) => d.v[m]),
  );
  if (!stats) return <p className="small">No earlier {length}-month window with comparable coverage.</p>;
  const peak = series.find((d) => d.v[m] === stats.high)!;
  const format = (v: number) => fmtMeasure(v, m);
  const points = [
    ...series,
    { from: f.from, to: f.to, v: l.cur.total, preliminary: data.meta.months[f.to] >= data.meta.preliminaryFrom },
  ];
  const index = inspect !== null && points[inspect] ? inspect : points.length - 1;
  const max = Math.max(stats.high, value) || 1;
  const caption = (i: number) => rangeText(data.meta, { ...f, ...points[i] });
  return (
    <section className={s.history} data-chart="Historical Context">
      <div className={s.flex}>
        <h2>Historical Context</h2>
        <small>
          {length}-Month {m === "cap" ? "Capital" : "Deal Count"} · {series.length} Earlier Windows
        </small>
      </div>
      <div className={s.context}>
        <div>
          <small>Percentile</small>
          <strong>
            {+stats.percentile.toFixed(1)}
            <em> / 100</em>
          </strong>
        </div>
        <div>
          <small>Historical Median</small>
          <strong>{format(stats.median)}</strong>
        </div>
        <div>
          <small>Previous Peak</small>
          <strong>{format(stats.high)}</strong>
          <small>Ended {monthLabel(data.meta.months[peak.to])}</small>
        </div>
        <div>
          <div
            className={s.hist}
            onPointerLeave={() => show(null)}
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              show(
                Math.min(
                  points.length - 1,
                  Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * points.length)),
                ),
              );
            }}
          >
            {points.map((p, i) => (
              <i
                key={p.to}
                style={{
                  height: (100 * p.v[m]) / max + "%",
                  background:
                    i === points.length - 1 ? "var(--coral)" : i === index ? "var(--ink)" : "var(--evergreen)",
                }}
              />
            ))}
            <b style={{ bottom: (100 * stats.median) / max + "%" }} />
            <input
              type="range"
              min={0}
              max={points.length - 1}
              aria-label="Inspect Historical Windows"
              aria-valuetext={caption(index) + " · " + format(points[index].v[m])}
              value={index}
              onChange={(e) => show(+e.target.value)}
              onBlur={() => show(null)}
            />
          </div>
          <small>
            {caption(index)} · {format(points[index].v[m])}
            {points[index].preliminary ? " · Preliminary" : ""}
          </small>
        </div>
      </div>
      <details className={s.fold}>
        <summary>Window Data and Method</summary>
        <p>
          Earlier windows roll monthly and end before the selection starts. They may overlap each other. Each uses
          the same filters and its own global exclusions. Windows with unmapped exclusions for a selected stage are
          omitted. Percentile counts lower values plus half the ties. The line marks the median. Coral marks the
          selection.
        </p>
        <div className="wrap" role="region" aria-label="Historical Windows" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th>Capital ($M)</th>
                <th>Deals</th>
              </tr>
            </thead>
            <tbody>
              {points.map((d, i) => (
                <tr key={d.to}>
                  <th scope="row">
                    {caption(i)}
                    {d.preliminary ? " · Preliminary" : ""}
                  </th>
                  <td>{fmtMillions(d.v.cap)}</td>
                  <td>{fmtN(d.v.n)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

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
  const value = (x: (typeof points)[number]) => (mode === "share" ? (x.total ? x.v[m] / x.total : null) : x.v[m]);
  const max = Math.max(...points.map((x) => value(x) ?? 0)) || 1;
  const active = points[index ?? -1] ?? points[points.length - 1];
  const selected = f.stage !== null ? "stage" : f.geo !== null ? "geo" : f.band !== null ? "band" : null;
  const cut = selected ?? dim;
  const parts = partition(data, f, cut as "stage" | "geo" | "band");
  const group = companies(l.rows),
    leaders = group.slice(0, 5);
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
                Top {leaders.length} · {share(sum(leaders.map((d) => d.total)).cap, l.cur.total.cap)} of selected
                capital · $100M+ records{p.st.theme ? " · All Themes" : ""}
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
          ) : (
            <p>No $100M+ company records available.</p>
          )}
        </section>
      </div>
      <History {...p} />
    </>
  );
}
