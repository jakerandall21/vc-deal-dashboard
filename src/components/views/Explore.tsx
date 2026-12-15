import { DataCoverage, MarketContext } from "./DataQuality";
import { MarketReview, FinancingResearch } from "./MarketReview";
import { Evidence } from "./Evidence";
import { ThemeReport } from "./Signals";
import { Breadth, SideBySide } from "./Intelligence";
import { trail, quadrant, subIndustries } from "@/lib/intelligence";
import { Attribution, Monitor } from "./Changes";
import { useMemo, useState, useEffect, useRef } from "react";
import { type Props, Picker, share, Icon, Change, RowStatus, download } from "../Atlas";
import { prior, sum, equal, minus } from "@/lib/ledger";
import { concentration, movement, type Point, type Movement, lenses } from "@/lib/surface";
import { fmtMillions, fmtCap, fmtN, fmtMeasure } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import { software } from "@/lib/classification";
import { rangeText, filterText } from "./util";
import styles from "./Explore.module.css";

const charts = {
  review: "Review",
  coverage: "Coverage",
  context: "Market Context",
  research: "Financings",
  breadth: "Breadth",
  themes: "Themes",
  compare: "Compare",
  concentration: "Concentration",
  migration: "Share Change",
  momentum: "Momentum",
  attribution: "Attribution",
  monitor: "Monthly Changes",
  evidence: "Evidence",
};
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
          {rangeText(meta, f)}
        </strong>
        {ago && (
          <>
            <span>vs</span>
            <Picker
              label="Compare With"
              value={String(ago.from)}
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
          <button aria-label="Previous Month" disabled={f.from === lag} onClick={() => shift(f.to - 1)}>
            <Icon name="left" />
          </button>
          <input
            type="range"
            min={lag + len - 1}
            max={ms.length - 1}
            value={end}
            aria-label="Shift Both Periods"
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
          {drag !== null && <output>{monthLabel(ms[end])}</output>}
          <button aria-label="Next Month" disabled={f.to === ms.length - 1} onClick={() => shift(f.to + 1)}>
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
  if (!l.eligible) return <p>Rankings require $100M+ coverage. Clear stage or geography to view rankings.</p>;
  if (l.stageGap.n || previous?.stageGap.n)
    return <p>Missing stage data. Clear the stage filter to view rankings.</p>;
  if (!l.rows.length) return <p>No $100M+ rounds in this selection. Smaller deals are aggregate only.</p>;
  return null;
}
function Curve({ points, old, p }: { points: Point[]; old: Point[]; p: Props }) {
  const { st, l, previous, set, data } = p,
    companies = st.companies;
  const [rank, select] = useState(Math.min(10, points.length));
  function seek(e: React.PointerEvent<HTMLInputElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    select(Math.max(1, Math.min(points.length, Math.round(Math.expm1(Math.log1p(max) * x)))));
  }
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
  const rankLabel =
    a.rank === 1
      ? companies
        ? "Top Company"
        : "Top Round"
      : "Top " + fmtN(a.rank) + (companies ? " Companies" : " Rounds");
  const below = minus(l.cur.total, l.recorded);
  const rows = [...new Set([...marks, points.length, a.rank])].sort((a, b) => a - b);
  return (
    <>
      <div className={styles.hero} data-chart="Concentration">
        <div>
          <h2>{rankLabel}</h2>
          <div className={styles.big}>{share(cut.cap, total)}</div>
          <p>Share of Selected Capital</p>
          <div className={styles.pair}>
            <b>{fmtCap(cut.cap)}</b>
            <span>of {fmtCap(total)}</span>
          </div>
          {previous && b && (
            <div className={styles.pair}>
              <Change value={cut.cap / total} old={b.cumulative.cap / previous.cur.total.cap} points />
              <span>vs {rangeText(data.meta, prior(st.f)!)}</span>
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
              All Ranked
            </button>
          </div>
        </div>
        <div>
          <div className={styles.top}>
            <h3>Cumulative Capital Share</h3>
            <Picker
              label="Rank By"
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
              aria-label={rankLabel + " · " + share(cut.cap, total) + " of selected capital"}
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
              <path d={path} fill="none" stroke="#005846" strokeWidth="3" vectorEffect="non-scaling-stroke" />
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
              aria-label="Inspect Top Ranks"
              aria-valuetext={"Top " + a.rank + " · " + share(cut.cap, total)}
              onChange={(e) => select(+e.target.value)}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.focus({ preventScroll: true });
                e.currentTarget.setPointerCapture(e.pointerId);
                seek(e);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(e);
              }}
            />
          </div>
          <div className={styles.key}>
            Drag to Select Rank · Log Scale {old.length > 0 && <span>Dashed Line · Prior Period</span>}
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
        <button
          className="txt"
          onClick={() => set({ v: "deals", deal: a.id, theme: null, origin: "explore" })}
        >
          View Company <Icon name="arrow" />
        </button>
      </div>
      <p>
        $100M+ rounds · {fmtN(points.length)} {points.length === 1 ? (companies ? "company" : "round") : unit}{" "}
        ranked · {share(l.recorded.cap, total)} of selected capital
        {below.n > 0 && (
          <>
            <br />
            Under $100M · {fmtCap(below.cap)} · {fmtN(below.n)} {below.n === 1 ? "deal" : "deals"} · Aggregate
            Only
          </>
        )}
      </p>
      <details className="source">
        <summary>Rank Data</summary>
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
                  "Reference Deal",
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
          Export All Ranks
        </button>
        <div className="wrap" role="region" tabIndex={0} aria-label="Cumulative Capital">
          <table>
            <thead>
              <tr>
                <th>Top</th>
                <th>Capital ($M)</th>
                <th>Share</th>
                <th>Prior Share</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((k) => (
                <tr key={k}>
                  <th>{fmtN(k)}</th>
                  <td>{fmtMillions(points[k - 1].cumulative.cap)}</td>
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
  if (!before || !after) return <p>Share unavailable for periods with a zero total.</p>;
  const list = items
    .map((d) => {
      const a = d.was[m] / before,
        b = d.now[m] / after;
      return { ...d, a, b, change: st.relative ? (a ? b / a - 1 : null) : b - a };
    })
    .sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
  const max = Math.max(...list.flatMap((d) => [d.a, d.b]));
  const unit = st.relative ? "%" : " pp";
  return (
    <>
      <div className={styles.intro}>
        <div>
          <h2>{m === "cap" ? "Share of Capital" : "Share of Deals"}</h2>
          <p>○ Prior Period &nbsp; ● Selected Period</p>
        </div>
        <div className={styles.options}>
          <Picker
            label="Share Measure"
            value={m}
            choices={{ cap: "Capital", n: "Deals" }}
            onChange={(ms) => set({ ms })}
          />
          <Picker
            label="Share Change"
            value={st.relative ? "relative" : "points"}
            choices={{ points: "Percentage Points", relative: "Relative Change" }}
            onChange={(x) => set({ relative: x === "relative" ? 1 : null })}
          />
        </div>
      </div>
      <div className={styles.moves} data-chart={m === "cap" ? "Capital Share Change" : "Deal Share Change"}>
        <div className={styles.move}>
          <span>Category</span>
          <span>Share · 0% to {share(max, 1)}</span>
          <span>Prior</span>
          <span>Selected</span>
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
        {m === "n" ? "Total Deals" : "Total Capital"} · {fmtMeasure(before, m)} prior · {fmtMeasure(after, m)}{" "}
        selected
        {st.relative && " · A dash indicates zero prior share."}
      </p>
    </>
  );
}
function direction(d: Movement) {
  if (d.x === null || d.y === null) return "No prior data";
  const trend = (value: number) => (value > 0 ? "up" : value < 0 ? "down" : "flat");
  return "Capital " + trend(d.y) + " · Deals " + trend(d.x);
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
  history,
}: {
  list: Movement[];
  current: Movement;
  pick: (id: string) => void;
  mx: number;
  my: number;
  size: number;
  history: ReturnType<typeof trail>;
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
  const track = [
    ...history.map((frame) => frame.items.find((point) => point.id === current.id)),
    current,
  ].map((d) => (d ? { x: w * (0.5 + (0.39 * d.x!) / mx), y: h * (0.5 - (0.33 * d.y!) / my) } : null));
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
      if (
        x > 16 &&
        x < w - 16 &&
        y > 36 &&
        y < h - 36 &&
        labels.every((l) => Math.hypot(x - l.x, y - l.y) > 32)
      )
        break;
    }
    labels.push({ x, y });
    return { x, y, cx, cy, d, r: Math.sqrt(d.now.cap / size) * Math.min(w * 0.07, h * 0.09) };
  });
  return (
    <div className={styles.plot} ref={ref}>
      {["Concentration", "Expansion", "Contraction", "Smaller Rounds"].map((v, i) => (
        <small key={v} style={{ [i > 1 ? "bottom" : "top"]: "2%", [i % 2 ? "right" : "left"]: "3%" }}>
          {v}
        </small>
      ))}
      <span className={styles.axisY}>Capital Growth ↑</span>
      <span className={styles.axisX}>Deal Count Growth →</span>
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
        {history.length > 0 &&
          track.map((dot, i) => {
            const next = track[i + 1];
            return dot && next ? (
              <g key={i}>
                <line
                  x1={dot.x}
                  x2={next.x}
                  y1={dot.y}
                  y2={next.y}
                  stroke="#af402a"
                  strokeWidth="2.5"
                  strokeDasharray="4 3"
                />
                <circle cx={dot.x} cy={dot.y} r={4 + i} fill="white" stroke="#af402a" strokeWidth="2" />
              </g>
            ) : null;
          })}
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
          onPointerEnter={() => pick(d.id)}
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
  const trace = p.st.trail;
  const {
    data,
    gaps,
    st: { f, lens, detail },
  } = p;
  const history = useMemo(
    () => (trace ? trail(data, f, lens, gaps, detail) : []),
    [trace, data, f, lens, gaps, detail],
  );
  const list = items
    .filter((d) => d.x !== null && d.y !== null && !d.residual)
    .sort((a, b) => b.now.cap - a.now.cap);
  const current = list.find((d) => d.id === id) ?? list[0];
  if (!current)
    return (
      <p>
        No comparable categories. Select a longer period.{" "}
        {detail && !f.branch && (
          <button className="txt" onClick={() => p.set({ detail: null })}>
            View Branches
          </button>
        )}
      </p>
    );
  const max = (key: "x" | "y") =>
    Math.max(0.1, ...[...list, ...history.flatMap((x) => x.items)].map((d) => Math.abs(d[key]!)));
  const mx = max("x"),
    my = max("y");
  const size = Math.max(1, ...list.map((d) => d.now.cap));
  return (
    <>
      <div className={styles.intro}>
        <div>
          <h2>Industry Momentum Matrix</h2>
          <p>Circle area shows selected capital. Select a number to inspect an industry.</p>
        </div>
        <div className={styles.options}>
          {!f.leaf && !!prior(f)?.from && (
            <button
              className="btn"
              aria-pressed={trace}
              onClick={() => p.set({ trail: trace ? null : 1 }, true)}
            >
              {trace ? "Hide Trail" : "Show Trail"}
            </button>
          )}
          {!p.st.f.branch && (
            <Picker
              label="Industry Level"
              value={p.st.detail ? "leaves" : "branches"}
              choices={{ branches: "Branches", leaves: "Sub-Industries" }}
              onChange={(v) => p.set({ detail: v === "leaves" ? v : null })}
            />
          )}
        </div>
      </div>
      <div className={styles.scatter} data-chart="Industry Momentum Matrix">
        <div>
          <BubblePlot
            history={history}
            list={list}
            current={current}
            pick={pick}
            mx={mx}
            my={my}
            size={size}
          />
        </div>
        <div className={styles.aside}>
          <Picker
            label="Category"
            value={current.id}
            choices={Object.fromEntries(list.map((d, i) => [d.id, i + 1 + " · " + d.name]))}
            onChange={pick}
          />
          <div aria-live="polite">
            <small>{quadrant(current.x, current.y)}</small>
            <h2>{current.name}</h2>
            <div className={styles.pair}>
              <span>Capital Growth</span>
              <b>{pct(current.y)}</b>
            </div>
            <div className={styles.pair}>
              <span>Deal Count Growth</span>
              <b>{pct(current.x)}</b>
            </div>
            <p>
              Prior · {fmtCap(current.was.cap)} · {fmtN(current.was.n)} deals
              <br />
              Selected · {fmtCap(current.now.cap)} · {fmtN(current.now.n)} deals
            </p>
            {!!history.length && (
              <div className={styles.trail}>
                <small>Window End · Capital / Deals</small>
                {history.map((h) => {
                  const point = h.items.find((x) => x.id === current.id);
                  return (
                    <div key={h.end} className={styles.pair}>
                      <span>{monthLabel(data.meta.months[h.end])}</span>
                      <b>{point ? pct(point.y) + " / " + pct(point.x) : "Unavailable"}</b>
                    </div>
                  );
                })}
              </div>
            )}
            {!p.st.f.leaf && (
              <button
                className="btn"
                onClick={() =>
                  p.inspect({ kind: p.st.f.branch || p.st.detail ? "leaf" : "branch", id: current.id })
                }
              >
                Quick View <Icon name="right" />
              </button>
            )}{" "}
            <button className="txt" onClick={() => open(current)}>
              {p.st.f.leaf ? "View Deals" : "View Breakdown"} <Icon name="arrow" />
            </button>
          </div>
        </div>
      </div>
      <p>
        {list.length} of {items.length} categories shown
        {items.length > list.length &&
          " · Categories without a prior base and aggregate totals appear in the table only."}
        {p.st.f.leaf && " · $100M+ rounds only"}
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
        No equal-length prior period. Select a shorter or later period.{" "}
        <button className="txt" onClick={() => set({ from: null, to: null })}>
          Trailing 12 Months
        </button>
      </p>
    );
  if (f.leaf && !data.deals) return <RowStatus data={data} l={l} />;
  const detailed = st.chart === "momentum" && st.detail && !f.branch;
  const items = detailed ? subIndustries(data, f, l, previous) : movement(data, f, l, previous);
  if (!items)
    return (
      <p>
        Industry can be combined with one of stage, geography or size. Clear a filter to compare categories.
      </p>
    );
  if (!items.length) return <p>No deals in either period.</p>;
  const delta = sum(items.map((d) => d.delta));
  if (!equal(delta, minus(l.cur.total, previous.cur.total)))
    return <p role="alert">The change does not reconcile. See Methods.</p>;
  const open = (d: Movement) => {
    if (d.residual) return set({ v: "methods" });
    if (f.leaf) return set({ v: "deals", seg: software(data.meta, f.leaf) ? d.id : null, theme: null });
    set(f.branch || detailed ? { l: d.id, v: "industries" } : { b: d.id, v: "industries" });
  };
  const props = { items, p, open };
  return (
    <>
      {st.chart === "attribution" ? (
        <Attribution p={p} items={items} />
      ) : st.chart === "migration" ? (
        <Migration {...props} />
      ) : (
        <Momentum {...props} />
      )}
      <details className="source" open={st.chart === "momentum"}>
        <summary>
          Period Totals · {fmtCap(l.cur.total.cap)} · {fmtN(l.cur.total.n)} deals
        </summary>
        <div className="wrap" role="region" tabIndex={0} aria-label="Period Comparison">
          <table>
            <thead>
              <tr>
                {[
                  "Category",
                  "Prior ($M)",
                  "Selected ($M)",
                  "Growth",
                  "Prior Deals",
                  "Selected Deals",
                  "Growth",
                  "Direction",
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
                  <td>{fmtMillions(d.was.cap)}</td>
                  <td>{fmtMillions(d.now.cap)}</td>
                  <td>{pct(d.y)}</td>
                  <td>{fmtN(d.was.n)}</td>
                  <td>{fmtN(d.now.n)}</td>
                  <td>{pct(d.x)}</td>
                  <td>{d.residual ? "Aggregate" : direction(d)}</td>
                </tr>
              ))}
              <tr>
                <th>Total</th>
                <td>{fmtMillions(previous.cur.total.cap)}</td>
                <td>{fmtMillions(l.cur.total.cap)}</td>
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
  const primary = ["review", "research", "breadth", "themes", "momentum", "evidence", "coverage"];
  const other = Object.entries(charts).filter(([id]) => !primary.includes(id));
  function changeChart(chart: string) {
    if (chart === "more") return;
    set(
      chart === "monitor"
        ? { chart, from: data.meta.months[st.f.to], to: data.meta.months[st.f.to], compare: null }
        : { chart },
    );
  }
  function render() {
    if (st.chart === "research") return <FinancingResearch {...p} />;
    if (blocked) return <p role="alert">Analysis unavailable. Check reconciliation in Methods.</p>;
    if (st.chart === "context") return <MarketContext {...p} />;
    if (!data.deals && !data.rowError) return <p role="status">Loading records…</p>;
    if (st.chart === "coverage") return <DataCoverage {...p} />;
    if (st.chart === "review") return <MarketReview {...p} />;
    if (st.chart === "evidence")
      return !data.deals || l.below ? (
        <RowStatus data={data} l={l} />
      ) : (
        <Evidence key={JSON.stringify([st.f, st.lens, st.queue, p.reviews])} {...p} />
      );
    if (st.chart === "themes")
      return <ThemeReport key={JSON.stringify([st.f, st.topic, st.without, st.lens, p.reviews])} {...p} />;
    if (st.chart === "breadth") return <Breadth key={st.lens} {...p} />;
    if (st.chart === "compare") return <SideBySide {...p} />;
    if (st.chart === "monitor") return data.deals ? <Monitor {...p} /> : <RowStatus data={data} l={l} />;
    if (st.chart !== "concentration") return <Compare {...p} />;
    const message = unavailable(p);
    if (message) return message;
    const points = concentration(l, st.companies),
      old = previous ? concentration(previous, st.companies) : [];
    return <Curve key={String(st.companies)} points={points} old={old} p={p} />;
  }
  return (
    <div className={styles.page} data-themes={st.chart === "themes" || undefined}>
      <div className={styles.heading}>
        <div>
          <h1>
            {st.chart === "coverage"
              ? "Data Coverage"
              : st.chart === "context"
                ? "Market Context"
                : st.chart === "review"
                  ? "Market Review"
                  : st.chart === "research"
                    ? "Financing Research"
                    : st.chart === "themes"
                      ? "Theme Intelligence"
                      : st.chart === "evidence"
                        ? "Evidence"
                        : "Market Analysis"}
          </h1>
          <p>
            {st.chart === "research" ? "Public Sources · All Markets and Dates" : filterText(data.meta, st.f)}
          </p>
        </div>
        <div className={styles.analysisMenu}>
          <Picker label="Analysis View" value={st.chart} choices={charts} onChange={changeChart} />
        </div>
        <div className={"tabs " + styles.tabs}>
          {Object.entries(charts)
            .filter(([id]) => primary.includes(id))
            .map(([chart, name]) => (
              <button key={chart} aria-pressed={chart === st.chart} onClick={() => changeChart(chart)}>
                {name}
              </button>
            ))}
          <Picker
            label="More Analysis"
            value={primary.includes(st.chart) ? "more" : st.chart}
            choices={{ more: "More", ...Object.fromEntries(other) }}
            onChange={changeChart}
          />
        </div>
      </div>
      {st.chart !== "compare" && st.chart !== "research" && <Windows {...p} />}
      {st.theme && st.chart === "evidence" && (
        <p>Evidence uses all recorded rounds in the market selection before theme filters.</p>
      )}
      {st.theme && st.chart !== "research" && st.chart !== "themes" && st.chart !== "evidence" && (
        <p>Theme filters apply to deal records only. Market analysis uses the full cube selection.</p>
      )}
      {render()}
    </div>
  );
}
