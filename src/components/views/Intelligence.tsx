import { useMemo, useState } from "react";
import { type Props, Change, Icon, Picker, share, download, Audit } from "../Atlas";
import { type Lens, lenses, lensLabels, growth } from "@/lib/surface";
import { type Axis, axes, vary, study, breadth, subIndustries } from "@/lib/intelligence";
import { type Ledger, prior, minus, exact } from "@/lib/ledger";
import { type Filters, type Meta } from "@/lib/types";
import { monthLabel } from "@/lib/query";
import { fmtCap, fmtN, fmtMillions } from "@/lib/format";
import { filterText, rangeText, scoped } from "./util";
import { disjoint } from "@/lib/periods";
import s from "./Intelligence.module.css";

type Line = { f: Filters; lens: Lens; name: string; book: Ledger; before?: Ledger | null; meta: Meta };
type Metric = "cap" | "n" | "average" | "concentration" | "growth";
const metrics = {
  cap: "Capital",
  growth: "Capital Growth",
  n: "Deals",
  average: "Average Size",
  concentration: "Top 10 Share",
};
function value(z: { cap: number; n: number }, m: Metric) {
  return m === "average" ? (z.n ? z.cap / z.n : null) : m === "n" ? z.n : z.cap;
}
function format(v: number | null, m: Metric) {
  return v === null
    ? "—"
    : m === "growth"
      ? (v > 0 ? "+" : "") + (v * 100).toFixed(1) + "%"
      : m === "n"
        ? fmtN(v)
        : m === "concentration"
          ? share(v, 1)
          : fmtCap(v);
}
function label(line: Line, i: number) {
  const x = line.book.series[i].p;
  return monthLabel(line.meta.months[x.months[0]]) + (x.preliminary ? "*" : "");
}
function Trend({ a, b, title, metric, p }: { p: Props; a: Line; b: Line; title: string; metric: Metric }) {
  const [at, seek] = useState<number | null>(null);
  const n = a.book.series.length,
    index = Math.min(at ?? n - 1, n - 1);
  const shareMode = metric === "concentration";
  const lines = shareMode ? [{ ...a, name: "Global Top 10 in Selection" }] : [a, b];
  const sets = lines.map((l) =>
    l.book.series.map(({ v }, i) =>
      metric === "growth"
        ? growth(v.cap, l.before?.series[i].v.cap ?? 0)
        : shareMode
          ? v.cap
            ? minus(v, b.book.series[i].v).cap / v.cap
            : null
          : value(v, metric),
    ),
  );
  const max = shareMode ? 1 : Math.max(...sets.flatMap((z) => z.map((x) => Math.abs(x ?? 0))), 0) || 1;
  const min = metric === "growth" ? -max : 0;
  const x = (i: number) => (n === 1 ? 50 : (100 * i) / (n - 1)),
    y = (v: number) => 100 - (100 * (v - min)) / (max - min);
  const distinct = label(a, 0) !== label(b, 0);
  const dates = (i: number) =>
    metric === "growth" && a.before
      ? label(a, i) + " / " + label({ ...a, book: a.before }, i)
      : label(a, i) + (distinct ? " / " + label(b, i) : "");
  const columns = lines.map(
    (l, i) =>
      (shareMode ? "" : i ? "B · " : "A · ") +
      l.name +
      " · " +
      (shareMode ? "Share" : metrics[metric]) +
      (metric === "n" ? "" : metric === "growth" || shareMode ? " (%)" : " ($M)"),
  );
  const rows = a.book.series.map((_, i) => [dates(i), ...sets.map((z) => z[i])]);
  const description = (line: Line) =>
    [filterText(line.meta, line.f), rangeText(line.meta, line.f), lensLabels[line.lens]].join(" · ");
  function exportSeries() {
    const headers = [
      "Month",
      ...columns,
      "A Market",
      "B Market",
      "A Month",
      "B Month",
      "A Preliminary",
      "B Preliminary",
      "Growth Base Month",
    ];
    const month = (l: Line, i: number) => l.meta.months[l.book.series[i].p.months[0]];
    const values = rows.map(([date, ...rest], i) => [
      date,
      ...rest.map((v) => (v != null && (metric === "growth" || shareMode) ? +v * 100 : v)),
      description(a),
      description(b),
      month(a, i),
      month(b, i),
      a.book.series[i].p.preliminary ? "Yes" : "No",
      b.book.series[i].p.preliminary ? "Yes" : "No",
      metric === "growth" && a.before ? month({ ...a, book: a.before }, i) : null,
    ]);
    download(scoped([headers, ...values], p), "atlas-monthly");
  }
  const ticks = Array.from(new Set([0, Math.floor((n - 1) / 2), n - 1]));
  return (
    <>
      <div data-chart={title} data-scope={"B · " + description(b)} className={s.figure}>
        <div className={s.top}>
          <h3>{title}</h3>
          <strong>{dates(index)}</strong>
        </div>
        <div className={s.legend} aria-live="polite">
          {lines.map((l, j) => (
            <div key={j}>
              <i />
              {distinct ? label(l, index) : l.name} <b>{format(sets[j][index], metric)}</b>
            </div>
          ))}
        </div>
        {sets.every((z) => z.every((v) => v === null)) && (
          <p role="status">No monthly values with a valid denominator.</p>
        )}
        <div className={s.frame}>
          {[0, 0.5, 1].map((v) => (
            <small key={v} style={{ top: 100 - 100 * v + "%" }}>
              {format(min + v * (max - min), metric)}
            </small>
          ))}
          <div className={s.plot}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              {sets.map((z, j) => (
                <path
                  key={j}
                  d={z
                    .map((v, i) => (v === null ? "" : (z[i - 1] == null ? "M" : "L") + x(i) + " " + y(v)))
                    .join(" ")}
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                  stroke={j ? "#c94b2e" : "#005846"}
                  strokeWidth="2.6"
                  strokeDasharray={j ? "6 4" : undefined}
                />
              ))}
            </svg>
            <span className={s.rule} style={{ left: x(index) + "%" }} />
            {sets.map((z, j) =>
              z.map((v, i) =>
                v !== null && (index === i || (z[i - 1] == null && z[i + 1] == null)) ? (
                  <i
                    key={j + "-" + i}
                    style={{ top: y(v) + "%", left: x(i) + "%", background: j ? "#c94b2e" : "#005846" }}
                  />
                ) : null,
              ),
            )}
            <input
              aria-label="Inspect Monthly Values"
              aria-valuetext={
                dates(index) +
                " · " +
                sets.map((z, j) => lines[j].name + " " + format(z[index], metric)).join(", ")
              }
              type="range"
              min={0}
              max={n - 1}
              value={index}
              onChange={(e) => seek(+e.target.value)}
              onPointerMove={(e) => {
                if (e.pointerType === "mouse") {
                  const r = e.currentTarget.getBoundingClientRect();
                  seek(Math.max(0, Math.min(n - 1, Math.round(((n - 1) * (e.clientX - r.left)) / r.width))));
                }
              }}
            />
          </div>
        </div>
        <div className={s.dates}>
          {ticks.map((i) => (
            <span key={i}>{dates(i)}</span>
          ))}
        </div>
        {(a.book.series.some((z) => z.p.preliminary) || b.book.series.some((z) => z.p.preliminary)) && (
          <small>* Preliminary</small>
        )}
      </div>
      <details className="source">
        <summary>Monthly Values</summary>
        <button className="txt" onClick={exportSeries}>
          <Icon name="export" />
          Export Monthly Values
        </button>
        <div tabIndex={0} className="wrap" role="region" aria-label="Monthly Values">
          <table>
            <thead>
              <tr>
                <th>Month</th>
                {columns.map((v, i) => (
                  <th key={i}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([date, ...rest], i) => (
                <tr key={i}>
                  <th scope="row">{date}</th>
                  {rest.map((v, j) => (
                    <td key={j}>
                      {v === null
                        ? "—"
                        : shareMode || metric === "growth"
                          ? format(+v, metric)
                          : fmtMillions(+v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
const names = { ...lensLabels, all: "All Rounds", m100: "Under $100M" };
const avg = (l: Ledger) => value(l.cur.total, "average");
function MetricCard({ title, now, old, m }: { title: string; now: Ledger; old: Ledger | null; m: Metric }) {
  const current = value(now.cur.total, m);
  return (
    <div>
      <small>{title}</small>
      <strong>{format(current, m)}</strong>
      <Change value={current} old={old ? value(old.cur.total, m) : null} />
    </div>
  );
}
export function Breadth(p: Props) {
  const {
      st: { f, lens },
      data,
      gaps,
      set,
    } = p,
    { meta } = data;
  const studies = useMemo(() => breadth(data, f, lens, gaps), [data, f, lens, gaps]);
  const cut = p.st.benchmark ?? (lens === "all" ? "top10" : lens);
  const choose = (id: Lens) => set({ benchmark: id }, true);
  const metric: Metric = p.st.trend;
  const select = (m: Metric) => set({ trend: m }, true);
  const all = studies.get("all")!;
  if (!all.current) return <p role="alert">{all.error}</p>;
  const { current, previous } = all;
  const industry = previous ? subIndustries(all.data, all.f, current, previous) : null;
  const eligible = industry?.filter((d) => d.y !== null);
  const advancing = eligible?.filter((d) => d.y! > 0);
  const second = metric === "concentration" ? "top10" : studies.has(cut) ? cut : "top10",
    other = studies.get(second)!;
  return (
    <section className={s.body}>
      <div className={s.top}>
        <h2>All Rounds</h2>
        <button className="txt" onClick={() => set({ chart: "momentum", detail: "leaves" })}>
          Momentum Matrix <Icon name="arrow" />
        </button>
      </div>
      <div className={s.stats}>
        <MetricCard title="Capital Invested" now={current} old={previous} m="cap" />
        <MetricCard title="Deal Count" now={current} old={previous} m="n" />
        <MetricCard title="Average Size" now={current} old={previous} m="average" />
        <div>
          <small>Sub-Industries Growing</small>
          <strong>{eligible?.length ? share(advancing!.length, eligible.length) : "—"}</strong>
          <small>
            {eligible?.length
              ? advancing!.length + " of " + eligible.length + " with prior capital"
              : !previous
                ? "No prior period"
                : f.leaf
                  ? "Single industry"
                  : "No comparable split"}
          </small>
        </div>
      </div>
      <div className={s.top}>
        <div className="tabs">
          {Object.entries(metrics).map(([key, name]) => (
            <button key={key} aria-pressed={metric === key} onClick={() => select(key as Metric)}>
              {name}
            </button>
          ))}
        </div>
        {metric !== "concentration" && (
          <Picker
            label="Compare All Rounds With"
            choices={Object.fromEntries(
              [...studies.keys()].filter((k) => k !== "all").map((k) => [k, names[k]]),
            )}
            value={second}
            onChange={(id) => choose(id as Lens)}
          />
        )}
      </div>
      {metric === "growth" && !previous ? (
        <p role="status">Select a shorter or later period to compare growth.</p>
      ) : other.current ? (
        <Trend
          title={metric === "concentration" ? "Share of Monthly Capital" : metrics[metric] + " by Month"}
          metric={metric}
          p={p}
          a={{ f, lens: "all", name: "All Rounds", book: current, before: previous, meta }}
          b={{ f, lens: second, name: names[second], book: other.current, before: other.previous, meta }}
        />
      ) : (
        <p role="status">{other.error}</p>
      )}
      {metric === "growth" && previous && (
        <p>
          Capital change against each corresponding month of the comparison period. A missing point indicates
          zero prior capital.
        </p>
      )}
      <div className="wrap" role="region" tabIndex={0} aria-label="Breadth Breakdown">
        <table>
          <thead>
            <tr>
              {[
                "Round Selection",
                "Capital",
                "Growth",
                "Deals",
                "Growth",
                "Average Size",
                "Removed Here",
              ].map((t, i) => (
                <th key={i}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...studies].map(([id, { current: l, previous: old, error }]) => (
              <tr key={id} className={id === second ? "selected-total" : ""}>
                <th scope="row">
                  {id === "all" || !l ? (
                    names[id]
                  ) : (
                    <button
                      className="txt"
                      onClick={() => {
                        set({ benchmark: id, trend: metric === "concentration" ? "cap" : metric }, true);
                      }}
                    >
                      {names[id]}
                    </button>
                  )}
                </th>
                {l ? (
                  <>
                    <td>{fmtCap(l.cur.total.cap)}</td>
                    <td>
                      <Change value={l.cur.total.cap} old={old?.cur.total.cap} />
                    </td>
                    <td>{fmtN(l.cur.total.n)}</td>
                    <td>
                      <Change value={l.cur.total.n} old={old?.cur.total.n} />
                    </td>
                    <td>{format(avg(l), "average")}</td>
                    <td>{fmtCap(l.removedHere.cap)}</td>
                  </>
                ) : (
                  <td colSpan={6}>{error}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Each row starts from all rounds. Top 10 and Top 50 include only recorded $100M+ rounds. Growth uses
        the comparison period. Industry breadth counts sub-industries with positive prior capital.
      </p>
      {other.current && (
        <details className="source">
          <summary>Reconcile · {names[second]}</summary>
          <Audit data={other.data} l={other.current} />
        </details>
      )}
    </section>
  );
}

function options(meta: Meta, f: Filters, lens: Lens, axis: Axis) {
  const list: Record<string, string> = {};
  let a = "*",
    fallback = "";
  if (axis === "industry") {
    list["*"] = "All Industries";
    for (const branch of meta.branches) {
      list["b/" + branch.id] = branch.name;
      for (const leaf of meta.leaves.filter((x) => x.branch === branch.id)) list["l/" + leaf.id] = leaf.name;
    }
    a = f.leaf ? "l/" + f.leaf : f.branch ? "b/" + f.branch : "*";
  } else if (axis === "period") {
    for (let i = 0; i < meta.months.length - (f.to - f.from); i++) {
      list[meta.months[i]] = rangeText(meta, { ...f, from: i, to: i + f.to - f.from });
    }
    a = meta.months[f.from];
    const earlier = prior(f);
    fallback = earlier ? meta.months[earlier.from] : "";
  } else if (axis === "lens") {
    Object.assign(list, lens === "custom" ? lensLabels : lenses);
    a = lens;
  } else {
    list["*"] = axis === "geo" ? "All Regions" : axis === "stage" ? "All Stages" : "All Sizes";
    const labels = meta[axis === "geo" ? "geos" : axis === "stage" ? "stages" : "bands"];
    for (const d of labels) list[d.id] = d.name;
    if (f[axis] !== null) a = labels[f[axis]].id;
  }
  return { list, a, fallback: axis === "period" ? fallback : Object.keys(list).find((id) => id !== a) };
}
export function SideBySide(p: Props) {
  const {
      data,
      st: { f, lens, axis, against },
      gaps,
      set,
    } = p,
    { meta } = data;
  const { a, list, fallback } = options(meta, f, lens, axis);
  const b = against ?? fallback;
  const metric: Metric = p.st.trend === "average" || p.st.trend === "n" ? p.st.trend : "cap";
  const select = (m: Metric) => set({ trend: m }, true);
  const query = (key: string) => {
    const variant = vary(meta, f, lens, axis, key);
    return variant ? study(data, variant.f, variant.lens, gaps) : null;
  };
  const datesOverlap = (id: string, other: string | undefined) => {
    if (axis !== "period" || !other) return false;
    const x = vary(meta, f, lens, axis, id),
      y = vary(meta, f, lens, axis, other);
    return !!x && !!y && !disjoint(x.f, y.f);
  };
  const overlaps = datesOverlap(a, b);
  const first = query(a),
    other = b && !overlaps ? query(b) : null;
  const changeA = (id: string, swap = false) => {
    const v = vary(meta, f, lens, axis, id);
    if (!v) return;
    const x = v.f;
    const patch =
      axis === "period"
        ? { from: meta.months[x.from], to: meta.months[x.to] }
        : axis === "industry"
          ? { b: x.branch, l: x.leaf }
          : { [axis === "stage" ? "st" : axis === "lens" ? "ex" : axis]: id === "*" ? null : id };
    set({
      ...patch,
      ...(axis === "band" && id !== "*" && id !== "ge100" ? { theme: null } : {}),
      vs: swap || (id === b && !overlaps) ? a : datesOverlap(id, b) ? null : b,
    });
  };
  const control = (side: "A" | "B", key: string | undefined) => (
    <label className={s.side}>
      <b>{side}</b>
      <select
        aria-label={"Market " + side}
        value={key && Object.hasOwn(list, key) ? key : ""}
        onChange={(e) => (side === "A" ? changeA(e.target.value) : set({ vs: e.target.value }))}
      >
        <option disabled value="">
          Choose a Market
        </option>
        {Object.entries(list).map(([id, label]) => (
          <option
            key={id}
            value={id}
            disabled={!vary(meta, f, lens, axis, id) || (side === "B" && (id === a || datesOverlap(id, a)))}
          >
            {label}
          </option>
        ))}
      </select>
    </label>
  );
  function body() {
    if (overlaps)
      return <p role="status">These periods overlap. Choose a separate period of the same length for B.</p>;
    if (!b) return <p>Choose a separate period of the same length for B, or shorten the selection.</p>;
    if (!other || !first)
      return (
        <p role="status">
          This comparison requires a different filter. Choose a supported market or clear a dimension above.
        </p>
      );
    if (!first.current || !other.current) return <p role="status">{first.error ?? other.error}</p>;
    if (a === b) return <p>Choose a different second market.</p>;
    const left = first.current,
      right = other.current;
    const rows: [string, number | null, number | null, Metric | "share"][] = [
      ["Capital", left.cur.total.cap, right.cur.total.cap, "cap"],
      ["Deals", left.cur.total.n, right.cur.total.n, "n"],
      ["Average Size", avg(left), avg(right), "average"],
      [
        "Share of Global Capital",
        left.global.cap ? left.cur.total.cap / left.global.cap : null,
        right.global.cap ? right.cur.total.cap / right.global.cap : null,
        "share",
      ],
      ["Under $100M", left.low?.cap ?? null, right.low?.cap ?? null, "cap"],
      ["$100M+ Capital", left.eligible?.cap ?? null, right.eligible?.cap ?? null, "cap"],
    ];
    return (
      <>
        <div className={s.top}>
          <div className="tabs">
            {(["cap", "n", "average"] as const).map((m) => (
              <button key={m} aria-pressed={m === metric} onClick={() => select(m)}>
                {metrics[m]}
              </button>
            ))}
          </div>
          <button className="txt" onClick={() => changeA(b, true)}>
            Swap Markets ⇄
          </button>
        </div>
        <Trend
          key={axis}
          metric={metric}
          title={metrics[metric] + " by Month · Market Comparison"}
          p={p}
          a={{ f: first.f, lens: first.lens, name: list[a], book: left, meta }}
          b={{ f: other.f, lens: other.lens, name: list[b], book: right, meta }}
        />
        <div className="wrap" tabIndex={0} role="region" aria-label="Market Comparison">
          <table>
            <thead>
              <tr>
                <th>Measure</th>
                <th>A · {list[a]}</th>
                <th>B · {list[b]}</th>
                <th>A − B</th>
                <th>vs B</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([title, u, v, m]) => {
                const show = (z: number | null) =>
                  z === null ? "—" : m === "share" ? share(z, 1) : format(z, m);
                const diff = u === null || v === null ? null : u - v;
                return (
                  <tr key={title}>
                    <th scope="row">{title}</th>
                    <td>{show(u)}</td>
                    <td>{show(v)}</td>
                    <td>
                      {diff === null ? "—" : m === "share" ? (diff * 100).toFixed(1) + " pp" : show(diff)}
                    </td>
                    <td>
                      <Change value={u} old={v} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p>
          {axis === "period" ? "Periods have equal lengths and no months in common." : "Markets can overlap."}{" "}
          Each global share uses its own worldwide total after exclusions. A dash indicates an unavailable
          split or comparison.
        </p>
        {[first, other].map(
          ({ data, current, f: cut, lens: ex }, i) =>
            data &&
            current && (
              <details key={i} className="source">
                <summary>
                  Reconcile {i ? "B" : "A"} · {filterText(meta, cut)} · {rangeText(meta, cut)} ·{" "}
                  {lensLabels[ex]}
                </summary>
                {current.stageGap.n > 0 && <p>Unmapped Stage · {exact(current.stageGap)}</p>}
                <Audit l={current} data={data} />
              </details>
            ),
        )}
      </>
    );
  }
  return (
    <section className={s.body}>
      <div className={s.top}>
        <h2>Market A vs. Market B</h2>
        <Picker label="Compare By" value={axis} choices={axes} onChange={(axis) => set({ axis, vs: null })} />
      </div>
      <div className={s.sides}>
        {control("A", a)}
        {control("B", b)}
      </div>
      {body()}
    </section>
  );
}
