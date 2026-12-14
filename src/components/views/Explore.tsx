import { useState, useEffect, useRef } from "react";
import { type Props, Picker, share, Icon, Change, RowStatus, download } from "../Atlas";
import { prior, sum, equal, minus } from "@/lib/ledger";
import { concentration, movement, type Point, type Movement, lenses } from "@/lib/surface";
import { fmtCap, fmtN, fmtMeasure } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import { software } from "@/lib/classification";
import { rangeText, filterText } from "./util";
import styles from "./Explore.module.css";

const charts = { concentration: "Concentration", migration: "Migration", momentum: "Momentum" };
const pct = (v: number | null, unit = "%") =>
  v === null ? "—" : (v > 0 ? "+" : "") + (100 * v).toFixed(1) + unit;
function Windows({ st, set, data }: Props) {
  const { f } = st,
    { meta } = data,
    ms = meta.months,
    len = f.to - f.from + 1;
  const ago = prior(f);
  const lag = ago ? f.from - ago.from : len;
  const [drag, slide] = useState<number | null>(null);
  const end = drag ?? f.to;
  function shift(to: number) {
    const from = to - len + 1;
    slide(null);
    set({ from: ms[from], to: ms[to], compare: f.compareFrom != null ? ms[from - lag] : null }, true);
  }
  return (
    <div className={styles.windows}>
      <div className={styles.legend}>
        <strong>
          <i />
          {rangeText(meta, { ...f, from: end - len + 1, to: end })}
        </strong>
        {ago && (
          <>
            <span>vs</span>
            <Picker
              label="Compare with"
              value={String(end - len + 1 - lag)}
              choices={Object.fromEntries(
                ms
                  .slice(0, f.from - len + 1)
                  .map((_, i) => [i, rangeText(meta, { ...f, from: i, to: i + len - 1 })]),
              )}
              onChange={(v) => set({ compare: +v === f.from - len ? null : ms[+v] })}
            />
          </>
        )}
      </div>
      {ago && ms.length > lag + len && (
        <div className={styles.slider}>
          <button aria-label="Previous month" disabled={f.from === lag} onClick={() => shift(f.to - 1)}>
            <Icon name="left" />
          </button>
          <input
            type="range"
            min={lag + len - 1}
            max={ms.length - 1}
            value={end}
            aria-label="Move both windows"
            aria-valuetext={monthLabel(ms[end])}
            onChange={(e) => {
              const v = +e.target.value;
              if (e.target.matches(":active")) slide(v);
              else shift(v);
            }}
            onPointerUp={(e) => shift(+e.currentTarget.value)}
            onPointerCancel={() => slide(null)}
            onBlur={() => {
              if (drag !== null) shift(drag);
            }}
          />
          <button aria-label="Next month" disabled={f.to === ms.length - 1} onClick={() => shift(f.to + 1)}>
            <Icon name="right" />
          </button>
        </div>
      )}
    </div>
  );
}

function unavailable(p: Props) {
  const { l, data, previous } = p;
  if (!data.deals || l.below) return <RowStatus data={data} l={l} />;
  if (!l.eligible)
    return (
      <p>
        Ranking needs a size breakdown. Keep the industry and clear stage or geography to verify $100M+ coverage.
      </p>
    );
  if (l.stageGap.n || previous?.stageGap.n)
    return (
      <p>
        An unmapped stage leaves a gap in these rankings. Clear the stage filter to include all recorded deals.
      </p>
    );
  if (!l.rows.length) return <p>No $100M+ rounds remain here. Smaller rounds are available in aggregate only.</p>;
  return null;
}
function Curve({ points, old, p }: { points: Point[]; old: Point[]; p: Props }) {
  const { st, l, previous, set, data } = p,
    companies = st.companies;
  const [rank, select] = useState(Math.min(10, points.length));
  const i = Math.min(rank, points.length) - 1,
    a = points[i],
    b = old[i];
  const unit = companies ? "companies" : "rounds";
  const total = l.cur.total.cap;
  const max = Math.max(points.length, old.length);
  const x = (k: number) => (Math.log1p(k) / Math.log1p(max)) * 100;
  const y = (v: number, t: number) => 100 - (v / t) * 100;
  const line = (ps: Point[], t: number) =>
    "M0 100 " + ps.map((v) => "L" + x(v.rank) + " " + y(v.cumulative.cap, t)).join(" ");
  const path = line(points, total);
  const marks = [1, 5, 10, 50, 100].filter((k) => k <= points.length);
  const ticks = [0, ...[1, 10, 100, 1000].filter((k) => k < max && x(k) < 88), max];
  const cut = a.cumulative;
  const rows = [...new Set([...marks, points.length, a.rank])].sort((a, b) => a - b);
  return (
    <>
      <div className={styles.hero}>
        <div>
          <h2>{companies ? "Company concentration" : "Round concentration"}</h2>
          <div className={styles.big}>{share(cut.cap, total)}</div>
          <p>
            of selected capital went to the{" "}
            {a.rank === 1 ? "largest " + (companies ? "company" : "round") : "top " + fmtN(a.rank) + " " + unit}.
          </p>
          <div className={styles.pair}>
            <b>{fmtCap(cut.cap)}</b>
            <span>of {fmtCap(total)}</span>
          </div>
          {previous && b && (
            <div className={styles.pair}>
              <Change value={cut.cap / total} old={b.cumulative.cap / previous.cur.total.cap} points />
              <span>vs comparison</span>
            </div>
          )}
          <div className={styles.ranks}>
            {marks.map((k) => (
              <button key={k} aria-pressed={a.rank === k} onClick={() => select(k)}>
                {k}
              </button>
            ))}
            <button
              onClick={() => select(points.length)}
              aria-pressed={a.rank === points.length && !marks.includes(points.length)}
            >
              All known
            </button>
          </div>
        </div>
        <div>
          <div className={styles.top}>
            <h3>Cumulative capital share</h3>
            <Picker
              label="Rank by"
              value={companies ? "companies" : "rounds"}
              choices={{ rounds: "Rounds", companies: "Companies" }}
              onChange={(unit) => set({ unit })}
            />
          </div>
          <div className={styles.curve}>
            {[0, 25, 50, 75, 100].map((t) => (
              <div key={t} style={{ bottom: t + "%" }} className={styles.grid}>
                <small>{t}%</small>
              </div>
            ))}
            <svg
              role="img"
              aria-label={
                "Largest " + a.rank + " " + unit + " account for " + share(cut.cap, total) + " of selected capital"
              }
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient id="wash" x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="#459e81" stopOpacity=".26" />
                  <stop offset="1" stopColor="#459e81" stopOpacity=".015" />
                </linearGradient>
              </defs>
              <path d={path + " L" + x(points.length) + " 100Z"} fill="url(#wash)" />
              {old.length > 0 && previous && (
                <path
                  d={line(old, previous.cur.total.cap)}
                  fill="none"
                  stroke="#65786e"
                  strokeWidth="2"
                  strokeDasharray="5 5"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <path
                d={path}
                fill="none"
                stroke="var(--evergreen)"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <i className={styles.pin} style={{ left: x(a.rank) + "%", top: y(cut.cap, total) + "%" }} />
            {ticks.map((t) => (
              <small className={styles.tick} key={t} style={{ left: x(t) + "%" }}>
                {fmtN(t)}
              </small>
            ))}
            <input
              className={styles.seek}
              type="range"
              min={1}
              max={points.length}
              value={a.rank}
              aria-label="Inspect top ranks"
              aria-valuetext={"Top " + a.rank + " · " + share(cut.cap, total)}
              onKeyDown={(e) => {
                if (["ArrowRight", "ArrowUp", "ArrowLeft", "ArrowDown", "Home", "End"].includes(e.key)) {
                  e.preventDefault();
                  select(
                    e.key === "Home"
                      ? 1
                      : e.key === "End"
                        ? points.length
                        : Math.max(1, Math.min(points.length, a.rank + (/Right|Up/.test(e.key) ? 1 : -1))),
                  );
                }
              }}
              onChange={() => {}}
              onPointerMove={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                select(
                  Math.min(
                    points.length,
                    Math.max(1, Math.round(Math.expm1((Math.log1p(max) * (e.clientX - box.left)) / box.width))),
                  ),
                );
              }}
              onPointerDown={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                select(
                  Math.min(
                    points.length,
                    Math.max(1, Math.round(Math.expm1((Math.log1p(max) * (e.clientX - box.left)) / box.width))),
                  ),
                );
              }}
            />
          </div>
          <div className={styles.key}>
            Rank · log scale {old.length > 0 && <span>Dashed line · comparison</span>}
          </div>
        </div>
      </div>
      <div className={styles.detail} aria-live="polite">
        <strong>
          #{fmtN(a.rank)} · {a.name}
        </strong>
        <span>
          {fmtCap(a.cap)} · {a.n} {a.n === 1 ? "round" : "rounds"}
        </span>
        <button className="txt" onClick={() => set({ v: "deals", deal: a.id, theme: null, origin: "explore" })}>
          Company <Icon name="arrow" />
        </button>
      </div>
      <p>
        Coverage ends at {fmtN(points.length)} {unit} · {share(l.recorded.cap, total)} of all selected capital.{" "}
        {companies ? "Company totals include recorded rounds only. " : ""}
        {fmtCap(minus(l.cur.total, l.recorded).cap)} · {fmtN(l.cur.total.n - l.recorded.n)} deals below $100M.
      </p>
      <details className="source">
        <summary>Rank data and calculations</summary>
        <button
          className="txt"
          onClick={() =>
            download(
              [
                [
                  "Period",
                  "Selection",
                  "Run",
                  "Exclusion",
                  "Unit",
                  "Rank",
                  "Company",
                  "Capital ($M)",
                  "Cumulative ($M)",
                  "Denominator ($M)",
                  "Reference deal",
                ],
                ...[points, old].flatMap((ps, i) =>
                  ps.map((row) => [
                    rangeText(data.meta, i ? prior(st.f)! : st.f),
                    filterText(data.meta, st.f),
                    data.meta.runId,
                    lenses[st.lens],
                    unit,
                    row.rank,
                    row.name,
                    row.cap,
                    row.cumulative.cap,
                    i ? previous!.cur.total.cap : total,
                    row.id,
                  ]),
                ),
              ],
              "concentration",
            )
          }
        >
          Export all ranks
        </button>
        <div className="wrap" role="region" tabIndex={0} aria-label="Cumulative capital">
          <table>
            <thead>
              <tr>
                <th>Top</th>
                <th>Capital ($M)</th>
                <th>Share</th>
                <th>Prior share</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((k) => (
                <tr key={k}>
                  <th>{fmtN(k)}</th>
                  <td>{points[k - 1].cumulative.cap}</td>
                  <td>{share(points[k - 1].cumulative.cap, total)}</td>
                  <td>
                    {old[k - 1] && previous ? share(old[k - 1].cumulative.cap, previous.cur.total.cap) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

type ChartProps = { p: Props; items: Movement[]; open: (d: Movement) => void };
function Migration({ p, items, open }: ChartProps) {
  const { st, set, l, previous } = p,
    { measure: m } = st.f;
  const before = previous!.cur.total[m],
    after = l.cur.total[m];
  if (!before || !after) return <p>Market share needs a nonzero total in each period.</p>;
  const list = items
    .map((d) => {
      const a = d.was[m] / before,
        b = d.now[m] / after;
      return { ...d, a, b, change: st.relative ? (a ? b / a - 1 : null) : b - a };
    })
    .sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
  const leader = list.find((d) => d.change !== null && !d.residual);
  const max = Math.max(...list.flatMap((d) => [d.a, d.b]));
  const unit = st.relative ? "%" : " pp";
  return (
    <>
      <div className={styles.intro}>
        <div>
          <h2>
            {leader && leader.change! > 0 ? leader.name + " gained the most share" : "Share of the selection"}
          </h2>
          <p>
            {leader && leader.change! > 0 && (
              <>
                <b>{pct(leader.change, unit)}</b> ·{" "}
              </>
            )}
            Open circles mark the comparison. Filled circles mark the current period.
          </p>
        </div>
        <div className={styles.options}>
          <Picker
            label="Share measure"
            value={m}
            choices={{ cap: "Capital", n: "Deals" }}
            onChange={(ms) => set({ ms })}
          />
          <Picker
            label="Share change"
            value={st.relative ? "relative" : "points"}
            choices={{ points: "Percentage points", relative: "Relative change" }}
            onChange={(x) => set({ relative: x === "relative" ? 1 : null })}
          />
        </div>
      </div>
      <div className={styles.moves}>
        <div className={styles.move}>
          <span>Category</span>
          <span>Share · 0 to {share(max, 1)}</span>
          <span>Prior</span>
          <span>Now</span>
          <span>Change</span>
        </div>
        {list.map((d) => (
          <button key={d.id} className={styles.move} onClick={() => open(d)}>
            <strong>{d.name}</strong>
            <span className={styles.track} aria-hidden>
              <i
                style={{
                  left: (100 * Math.min(d.a, d.b)) / max + "%",
                  width: (100 * Math.abs(d.b - d.a)) / max + "%",
                  background: d.b < d.a ? "var(--coral)" : "var(--evergreen)",
                }}
              />
              <b style={{ left: (100 * d.a) / max + "%" }} />
              <b style={{ left: (100 * d.b) / max + "%" }} />
            </span>
            <span>{share(d.a, 1)}</span>
            <strong>{share(d.b, 1)}</strong>
            <strong style={{ color: (d.change ?? 0) < 0 ? "var(--bad)" : "var(--evergreen)" }}>
              {pct(d.change, unit)}
            </strong>
          </button>
        ))}
      </div>
      <p>
        {fmtMeasure(before, m)} → {fmtMeasure(after, m)} {m === "n" ? "deals" : "invested"} · Shares use unrounded
        totals. A dash means the prior share was zero.
      </p>
    </>
  );
}
function direction(d: Movement) {
  if (d.x === null || d.y === null) return "No comparable base";
  if (!d.x || !d.y) return "On the axis";
  return d.y > 0 ? (d.x > 0 ? "Accelerating" : "Concentrating") : d.x > 0 ? "Broadening" : "Contracting";
}
// Keep data centers fixed. Only move the numbered hit targets, leaving
// leader lines when nearby categories would otherwise cover each other.
function BubblePlot({
  list,
  current,
  pick,
  mx,
  my,
  size,
}: {
  list: Movement[];
  current: Movement;
  pick: (id: string) => void;
  mx: number;
  my: number;
  size: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [bounds, resize] = useState({ width: 300, height: 360 });
  useEffect(() => {
    const observer = new ResizeObserver(([e]) =>
      resize({ width: e.contentRect.width, height: e.contentRect.height }),
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const { width: w, height: h } = bounds;
  const labels: { x: number; y: number }[] = [];
  const nodes = list.map((d) => {
    const cx = w * (0.5 + (0.39 * d.x!) / mx),
      cy = h * (0.5 - (0.33 * d.y!) / my);
    let x = cx,
      y = cy;
    for (let step = 0; step < 600; step++) {
      const radius = step ? 26 + Math.floor((step - 1) / 16) * 8 : 0;
      const angle = (step * Math.PI) / 8;
      x = cx + Math.cos(angle) * radius;
      y = cy + Math.sin(angle) * radius;
      if (x > 16 && x < w - 16 && y > 36 && y < h - 36 && labels.every((l) => Math.hypot(x - l.x, y - l.y) > 32))
        break;
    }
    labels.push({ x, y });
    return { x, y, cx, cy, d, r: Math.sqrt(d.now.cap / size) * Math.min(w * 0.07, h * 0.09) };
  });
  return (
    <div className={styles.plot} ref={ref}>
      {["Concentrating", "Accelerating", "Contracting", "Broadening"].map((v, i) => (
        <small key={v} style={{ [i > 1 ? "bottom" : "top"]: "2%", [i % 2 ? "right" : "left"]: "3%" }}>
          {v}
        </small>
      ))}
      <span className={styles.axisY}>Capital growth ↑</span>
      <span className={styles.axisX}>Deal growth →</span>
      <small style={{ top: "8%", left: "50%" }}>{pct(my)}</small>
      <small style={{ bottom: "8%", left: "50%" }}>{pct(-my)}</small>
      <small style={{ top: "50%", left: "1%" }}>{pct(-mx)}</small>
      <small style={{ top: "50%", right: "1%" }}>{pct(mx)}</small>
      <svg className={styles.dots} aria-hidden>
        {nodes.map(({ cx, cy, r, d }) => (
          <circle
            key={d.id}
            cx={cx}
            cy={cy}
            r={r}
            fill={d.id === current.id ? "var(--coral)" : "var(--evergreen)"}
            opacity=".42"
          />
        ))}
        {nodes.map(({ x, y, cx, cy, d }) => (
          <g key={d.id}>
            <line x1={x} y1={y} x2={cx} y2={cy} stroke="var(--muted)" />
            <circle cx={cx} cy={cy} r={3} fill="var(--ink)" />
          </g>
        ))}
      </svg>
      {nodes.map(({ d, x, y }, i) => (
        <button
          key={d.id}
          aria-pressed={current.id === d.id}
          onFocus={() => pick(d.id)}
          onClick={() => pick(d.id)}
          aria-label={d.name + " · deals " + pct(d.x) + " · capital " + pct(d.y)}
          title={d.name}
          className={styles.bubble}
          style={{ left: x, top: y }}
        >
          {i + 1}
        </button>
      ))}
    </div>
  );
}
function Momentum({ items, p, open }: ChartProps) {
  const [id, pick] = useState("");
  const list = items
    .filter((d) => d.x !== null && d.y !== null && !d.residual)
    .sort((a, b) => b.now.cap - a.now.cap);
  const current = list.find((d) => d.id === id) ?? list[0];
  if (!current) return <p>No categories with a nonzero comparison base. Try a longer period.</p>;
  const max = (key: "x" | "y") => Math.max(0.1, ...list.map((d) => Math.abs(d[key]!)));
  const mx = max("x"),
    my = max("y");
  const size = Math.max(1, ...list.map((d) => d.now.cap));
  return (
    <>
      <div className={styles.intro}>
        <div>
          <h2>Capital growth vs deal growth</h2>
          <p>Shaded area shows current capital. Select a category to inspect it.</p>
        </div>
      </div>
      <div className={styles.scatter}>
        <div>
          <BubblePlot list={list} current={current} pick={pick} mx={mx} my={my} size={size} />
        </div>
        <div className={styles.aside}>
          <Picker
            label="Inspect category"
            value={current.id}
            choices={Object.fromEntries(list.map((d, i) => [d.id, i + 1 + " · " + d.name]))}
            onChange={pick}
          />
          <div aria-live="polite">
            <h2>{direction(current)}</h2>
            <div className={styles.pair}>
              <span>Capital growth</span>
              <b>{pct(current.y)}</b>
            </div>
            <div className={styles.pair}>
              <span>Deal growth</span>
              <b>{pct(current.x)}</b>
            </div>
            <p>
              {fmtCap(current.was.cap)} · {fmtN(current.was.n)} deals
              <br />→ {fmtCap(current.now.cap)} · {fmtN(current.now.n)} deals
            </p>
            <button className="txt" onClick={() => open(current)}>
              Explore category <Icon name="arrow" />
            </button>
          </div>
        </div>
      </div>
      <p>
        {list.length} of {items.length} categories plotted. New categories and aggregate remainders appear in the
        data table. Lines connect displaced labels to their data points.
        {p.st.f.leaf ? " Segments use recorded rounds only." : ""}
      </p>
    </>
  );
}
function Compare(p: Props) {
  const { st, data, l, previous, set } = p,
    { f } = st;
  if (!previous)
    return (
      <p>
        Select a shorter or later period to compare two complete windows.{" "}
        <button className="txt" onClick={() => set({ from: null, to: null })}>
          Trailing 12 months
        </button>
      </p>
    );
  if (f.leaf && !data.deals) return <RowStatus data={data} l={l} />;
  const items = movement(data, f, l, previous);
  if (!items)
    return (
      <p>Industry can be combined with one of stage, geography or size. Clear a filter to compare categories.</p>
    );
  if (!items.length) return <p>No activity in either window.</p>;
  const delta = sum(items.map((d) => d.delta));
  if (!equal(delta, minus(l.cur.total, previous.cur.total)))
    return <p role="alert">The change does not reconcile. See Methods.</p>;
  const open = (d: Movement) => {
    if (d.residual) return set({ v: "methods" });
    if (f.leaf) return set({ v: "deals", seg: software(data.meta, f.leaf) ? d.id : null, theme: null });
    set(f.branch ? { l: d.id, v: "industries" } : { b: d.id, v: "industries" });
  };
  const props = { items, p, open };
  return (
    <>
      {st.chart === "migration" ? <Migration {...props} /> : <Momentum {...props} />}
      <details className="source" open={st.chart === "momentum"}>
        <summary>
          Period data · {fmtCap(l.cur.total.cap)} across {fmtN(l.cur.total.n)} deals
        </summary>
        <div className="wrap" role="region" tabIndex={0} aria-label="Period comparison">
          <table>
            <thead>
              <tr>
                {[
                  "Category",
                  "Prior ($M)",
                  "Now ($M)",
                  "Growth",
                  "Prior deals",
                  "Now deals",
                  "Growth",
                  "Pattern",
                ].map((v, i) => (
                  <th key={i}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((d) => (
                <tr key={d.id}>
                  <th scope="row">
                    <button onClick={() => open(d)}>{d.name}</button>
                  </th>
                  <td>{d.was.cap}</td>
                  <td>{d.now.cap}</td>
                  <td>{pct(d.y)}</td>
                  <td>{fmtN(d.was.n)}</td>
                  <td>{fmtN(d.now.n)}</td>
                  <td>{pct(d.x)}</td>
                  <td>{d.residual ? "Aggregate" : direction(d)}</td>
                </tr>
              ))}
              <tr>
                <th>Total</th>
                <td>{previous.cur.total.cap}</td>
                <td>{l.cur.total.cap}</td>
                <td>
                  <Change old={previous.cur.total.cap} value={l.cur.total.cap} />
                </td>
                <td>{fmtN(previous.cur.total.n)}</td>
                <td>{fmtN(l.cur.total.n)}</td>
                <td>
                  <Change old={previous.cur.total.n} value={l.cur.total.n} />
                </td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

export function Explore(p: Props) {
  const { st, set, data, l, previous, blocked } = p;
  function render() {
    if (blocked) return <p role="alert">Resolve the reconciliation warnings before exploring.</p>;
    if (st.chart !== "concentration") return <Compare {...p} />;
    const message = unavailable(p);
    if (message) return message;
    const points = concentration(l, st.companies),
      old = previous ? concentration(previous, st.companies) : [];
    return <Curve points={points} old={old} p={p} />;
  }
  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <div>
          <h1>Beneath the Surface</h1>
          <p>{filterText(data.meta, st.f)}</p>
        </div>
        <div className={"tabs " + styles.tabs}>
          {Object.entries(charts).map(([chart, name]) => (
            <button key={chart} aria-pressed={chart === st.chart} onClick={() => set({ chart })}>
              {name}
            </button>
          ))}
        </div>
      </div>
      <Windows {...p} />
      {render()}
    </div>
  );
}
