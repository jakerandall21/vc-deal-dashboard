import { useMemo, useState, type CSSProperties } from "react";
import { type Props, Icon, Dialog, Change, download, share } from "../Atlas";
import { comparisonLabel, windowEnding } from "@/lib/periods";
import { equal, minus, prior } from "@/lib/ledger";
import { fmtCap, fmtN, fmtMeasure, fmtMillions } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import { type Measure, type Meta } from "@/lib/types";
import { rollingSeries, position, type Series, type WindowPoint } from "@/lib/rolling";
import { scoped } from "./util";
import { capitalIndex } from "@/lib/capital";
import { Drivers } from "./RollingDrivers";
import s from "./Rolling.module.css";

const keys = ["lower", "middle", "mega", "gap"] as const;
type Band = (typeof keys)[number];
const name = (k: Band, series: Series) =>
  ({
    lower: series.verified ? "Under $100M" : "Unverified Remainder",
    middle: "$100M to <$1B",
    mega: "$1B+",
    gap: "Unmapped Stage",
  })[k];
const bands = (series: Series) =>
  keys.filter((k) => (k === "gap" ? series.hasGap : !series.below || k === "lower"));
const signed = (v: number, m: Measure) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmtMeasure(Math.abs(v), m);
const period = (meta: Meta, p: Pick<WindowPoint, "from" | "to">) =>
  p.from === p.to
    ? monthLabel(meta.months[p.to])
    : monthLabel(meta.months[p.from]) + " – " + monthLabel(meta.months[p.to]);
const title = (length: number) =>
  length === 12 ? "Trailing 12 Months" : length === 1 ? "Monthly Trend" : "Rolling " + length + " Months";

type ChartProps = { p: Props; series: Series; index: number; select: (index: number) => void };
function ScaleChart({ p, series, index, select }: ChartProps) {
  const { points, length } = series,
    m = p.st.f.measure,
    { months } = p.data.meta,
    curr = points[index];
  const oldIndex = prior(windowEnding(p.st.f, index + length - 1))?.from;
  const max = Math.max(1, ...points.map((x) => x?.total[m] ?? 0));
  const base = 10 ** Math.floor(Math.log10(max));
  const scale = ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * base >= max) ?? 10) * base;
  // Reserve room for month + year at both ends, even on short custom ranges.
  const major = points.length > 42 ? 12 : points.length > 18 ? 6 : points.length > 7 ? 3 : 1;
  const margin = major === 12 ? 0.14 : 0.19;
  const labels = points.flatMap((_, i) => {
    const date = months[i + length - 1];
    if (
      i === 0 ||
      i === points.length - 1 ||
      ((Number(date.slice(-2)) - 1) % major === 0 &&
        (i + 0.5) / points.length > margin &&
        (points.length - 0.5 - i) / points.length > margin)
    )
      return [{ i, date }];
    return [];
  });
  const swatches = bands(series);
  const [hover, peek] = useState<number | null>(null);
  const cursor = hover ?? index;
  const reading = curr,
    preview = points[cursor];
  const preliminary = points.findIndex((_, i) => months[i + length - 1] >= p.data.meta.preliminaryFrom);
  const stats = position(series, index, m);
  const count = points.length;
  return (
    <div className={s.timeline}>
      <div className={s.reading} aria-live="polite">
        <div>
          <span>
            {reading ? period(p.data.meta, reading) : monthLabel(months[index + length - 1])}
            {reading?.preliminary && <em>Preliminary</em>}
          </span>
          <strong>
            {reading ? (
              <button
                className="metricTap"
                onClick={() => p.explain("rolling")}
                title="Explain Rolling Total"
              >
                {fmtMeasure(reading.total[m], m)}
              </button>
            ) : (
              "Unavailable"
            )}
          </strong>
        </div>
        <div>
          <span title="One observation per window ending month, including overlapping months">
            Rank to Date
          </span>
          <b>{stats ? fmtN(stats.rank) + " / " + fmtN(stats.count) : "—"}</b>
        </div>
        <div>
          <span>Earlier Median</span>
          <b>{stats?.stats ? fmtMeasure(stats.stats.median, m) : "—"}</b>
        </div>
        <div>
          <span>Earlier Peak{stats?.peak ? " · " + monthLabel(months[stats.peak.to]) : ""}</span>
          <b>{stats?.stats ? fmtMeasure(stats.stats.high, m) : "—"}</b>
        </div>
      </div>
      {stats && curr && p.st.lens !== "all" && (
        <p className={s.note}>
          Before Exclusions · {fmtMeasure(curr.gross[m], m)} · Rank {stats.reportedRank} of {stats.count}{" "}
          comparable windows
        </p>
      )}
      <div className={s.frame}>
        <div className={s.axis} aria-hidden>
          {[scale, scale / 2, 0].map((v) => (
            <span key={v}>
              {m === "cap" ? (v ? fmtCap(v).replace(/\.00B$/, "B") : "$0") : v % 1 ? "" : fmtN(v)}
            </span>
          ))}
        </div>
        <div className={s.plot} style={{ "--cell": 100 / count + "%" } as CSSProperties}>
          {preliminary >= 0 && (
            <div aria-hidden className={s.preliminary} style={{ left: (100 * preliminary) / count + "%" }} />
          )}
          <div className={s.columns} aria-hidden>
            {points.map((x, i) => (
              <div
                key={i}
                className={s.column}
                data-current={i === index || undefined}
                data-before={(i === oldIndex && !!x) || undefined}
                data-hover={i === hover || undefined}
              >
                {x ? (
                  swatches.map((k) => (
                    <i key={k} data-tier={k} style={{ height: (100 * x[k][m]) / scale + "%" }} />
                  ))
                ) : (
                  <i className={s.gap} />
                )}
              </div>
            ))}
          </div>
          {hover !== null && hover !== index && (
            <div
              className={s.tooltip}
              aria-hidden
              data-no-export
              style={{
                left: (100 * (cursor + 0.5)) / count + "%",
                transform: cursor < count / 2 ? "translateX(9px)" : "translateX(calc(-100% - 9px))",
              }}
            >
              <b>
                {preview ? period(p.data.meta, preview) : monthLabel(months[cursor + length - 1])}
                {preview?.preliminary ? " · Preliminary" : ""}
              </b>
              <strong>{preview ? fmtMeasure(preview.total[m], m) : "Unavailable"}</strong>
              {preview &&
                swatches.map((k) => (
                  <span key={k}>
                    {name(k, series)} <b>{fmtMeasure(preview[k][m], m)}</b>
                  </span>
                ))}
            </div>
          )}
          <input
            type="range"
            min={0}
            max={count - 1}
            step={1}
            value={index}
            disabled={count === 1}
            aria-label="Inspect Rolling Windows"
            aria-valuetext={
              (curr ? period(p.data.meta, curr) : monthLabel(months[index + length - 1])) +
              " · " +
              (curr ? fmtMeasure(curr.total[m], m) : "Unavailable")
            }
            onChange={(e) => {
              peek(null);
              select(+e.target.value);
            }}
            onKeyDown={() => peek(null)}
            onPointerLeave={() => peek(null)}
            onPointerDown={() => peek(null)}
            onPointerMove={(e) => {
              if (e.pointerType !== "mouse" || e.buttons || count === 1) return;
              const box = e.currentTarget.getBoundingClientRect();
              peek(
                Math.min(count - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * count))),
              );
            }}
          />
          <div className={s.years} aria-hidden>
            {labels.map(({ i, date }) => (
              <span
                key={i}
                data-inner={(i > 0 && i < count - 1) || undefined}
                style={{ left: (100 * (i + 0.5)) / count + "%" }}
              >
                {i === 0 || i === count - 1 || major !== 12 ? monthLabel(date) : date.slice(0, 4)}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className={s.legend}>
        {swatches.map((k) => (
          <span key={k}>
            <i data-tier={k} />
            {name(k, series)} <b>{reading ? fmtMeasure(reading[k][m], m) : "—"}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

function Movement({ p, index, series, select, inspect }: ChartProps & { inspect: (key: string) => void }) {
  const { months } = p.data.meta,
    m = p.st.f.measure;
  const point = series.points[index],
    a = series.moves[index],
    end = index + series.length - 1;
  const old = series.points[prior(windowEnding(p.st.f, end))?.from ?? -1];
  return (
    <div className={s.move}>
      <div className={s.stepper}>
        <button aria-label="Earlier Rolling Window" disabled={!index} onClick={() => select(index - 1)}>
          <Icon name="left" />
        </button>
        <label>
          Ending {monthLabel(months[end])} <Icon name="down" />
          <select aria-label="Window Ending" value={index} onChange={(e) => select(+e.target.value)}>
            {series.points.map((x, i) => (
              <option key={i} value={i}>
                {monthLabel(months[i + series.length - 1])}
                {!x ? " · Unavailable" : ""}
              </option>
            ))}
          </select>
        </label>
        <button
          aria-label="Later Rolling Window"
          disabled={index === series.points.length - 1}
          onClick={() => select(index + 1)}
        >
          <Icon name="right" />
        </button>
      </div>
      {point && old ? (
        <div className={s.baseline} role="region" aria-label="Period Change" aria-live="polite">
          <h3>{comparisonLabel(point, old)}</h3>
          <dl>
            <div>
              <dt>{period(p.data.meta, point)}</dt>
              <dd>{fmtMeasure(point.total[m], m)}</dd>
            </div>
            <div>
              <dt>{period(p.data.meta, old)}</dt>
              <dd>{fmtMeasure(old.total[m], m)}</dd>
            </div>
            <div className={s.net}>
              <dt>
                Change <Change value={point.total[m]} old={old.total[m]} />
              </dt>
              <dd>{signed(minus(point.total, old.total)[m], m)}</dd>
            </div>
          </dl>
          {!old.total[m] && <p>Growth is undefined on a zero base.</p>}
        </div>
      ) : (
        <p role="status">
          {!point || old === null
            ? "An excluded round has no mapped stage. Clear Stage to compare these periods."
            : !index
              ? "This is the first complete window. No earlier period is available."
              : "The comparison starts before coverage. Growth is unavailable."}
        </p>
      )}
      {point && a && (series.length > 1 || old !== a.before) && (
        <details
          className={s.bridge}
          data-no-export
          key={index}
          open={["in", "out", "restored", "removed"].includes(p.st.flow) || undefined}
        >
          <summary>Monthly Roll-Forward</summary>
          <p>
            {series.length === 1
              ? "Change from the preceding month."
              : "The two totals share " +
                (series.length - 1) +
                (series.length === 2 ? " month." : " months.")}
          </p>
          <dl>
            <div>
              <dt>{period(p.data.meta, a.before)}</dt>
              <dd>{fmtMeasure(a.before.total[m], m)}</dd>
            </div>
            <div>
              <dt>
                <button className={s.jump} title="Inspect Outgoing Rounds" onClick={() => inspect("out")}>
                  Rolling Out <small>{monthLabel(months[a.before.from])}</small>
                  <Icon name="right" />
                </button>
              </dt>
              <dd>{signed(-a.outgoing.total[m], m)}</dd>
            </div>
            <div>
              <dt>
                <button className={s.jump} title="Inspect Incoming Rounds" onClick={() => inspect("in")}>
                  Rolling In <small>{monthLabel(months[end])}</small>
                  <Icon name="right" />
                </button>
              </dt>
              <dd>{signed(a.incoming.total[m], m)}</dd>
            </div>
            {!!(a.removed.length || a.restored.length) && (
              <div>
                <dt>Exclusion Changes</dt>
                <dd>{signed(a.reranked[m], m)}</dd>
              </div>
            )}
            <div>
              <dt>One-Month Change</dt>
              <dd>{signed(a.delta[m], m)}</dd>
            </div>
            <div>
              <dt>{period(p.data.meta, point)}</dt>
              <dd>{fmtMeasure(point.total[m], m)}</dd>
            </div>
          </dl>
        </details>
      )}
      {index < series.points.length - 1 ? (
        <button className={s.restore} onClick={() => select(series.points.length - 1)}>
          Return to Selection <Icon name="arrow" />
        </button>
      ) : (
        <small>{series.length > 1 ? 'Historical ranks use overlapping windows.' : 'Rank includes the selected month.'}</small>
      )}
    </div>
  );
}

function Mix({
  series,
  now,
  old,
  p,
}: {
  series: Series;
  now: WindowPoint;
  old?: WindowPoint | null;
  p: Props;
}) {
  const m = p.st.f.measure,
    { meta } = p.data;
  const rows = [...bands(series), "total" as const];
  return (
    <section className={s.mix} aria-label="Deal Size Breakdown">
      <h2>{m === "cap" ? "Capital" : "Deals"} by Round Size</h2>
      <p>
        {period(meta, now)}
        {old ? " vs. " + period(meta, old) : " · No comparable period available"}
      </p>
      <div className={s.columnsHead} aria-hidden>
        <span>Round Size</span>
        <span>Share</span>
        <span>Selected</span>
        {old && (
          <>
            <span>Comparison</span>
            <span>Change</span>
            <span>Growth</span>
          </>
        )}
      </div>
      {rows.map((k) => (
        <div key={k} className={s.tr} data-total={k === "total" || undefined}>
          <span>
            {k !== "total" && <i data-tier={k} />}
            {k === "total" ? "Total" : name(k, series)}
          </span>
          <span data-label="Share">
            <small className={s.mobileLabel}>Share</small>
            {share(now[k][m], now.total[m])}
          </span>
          <b data-label="Window">
            <small className={s.mobileLabel}>Selected</small>
            {fmtMeasure(now[k][m], m)}
          </b>
          {old && (
            <>
              <span data-label="Comparison">
                <small className={s.mobileLabel}>Comparison</small>
                {fmtMeasure(old[k][m], m)}
              </span>
              <span data-label="Change">
                <small className={s.mobileLabel}>Change</small>
                {signed(minus(now[k], old[k])[m], m)}
              </span>
              <span data-label="Growth">
                <small className={s.mobileLabel}>Growth</small>
                <Change value={now[k][m]} old={old[k][m]} />
              </span>
            </>
          )}
        </div>
      ))}
    </section>
  );
}

function Table({ p, series, index, select, close }: ChartProps & { close: () => void }) {
  const { months, runId } = p.data.meta;
  const groups = bands(series);
  const m = p.st.f.measure;
  const unit = m === "cap" ? "($M)" : "(Deals)";
  const format = m === "cap" ? fmtMillions : fmtN;
  const stats = position(series, index, m)?.stats;
  function csv() {
    const labels = [
      "Window Start",
      "Window End",
      "Status",
      "Capital ($M)",
      "Deals",
      "Before Exclusions ($M)",
      "Before Exclusions (deals)",
      "Comparison Start",
      "Comparison End",
      "Comparison Capital ($M)",
      "Comparison Deals",
      "Period Change ($M)",
      "Period Change (deals)",
      ...[
        ...groups.map((k) => name(k, series)),
        "Rolling In",
        "Rolling Out (positive)",
        "Exclusion Changes",
        "One-Month Change",
      ].flatMap((label) => [label + " ($M)", label + " (deals)"]),
    ];
    const rows = series.points.map((x, i) => {
      const a = series.moves[i];
      const base = prior(windowEnding(p.st.f, i + series.length - 1));
      const old = base && series.points[base.from];
      const diff = x && old ? minus(x.total, old.total) : null;
      return [
        months[i],
        months[i + series.length - 1],
        x ? (x.preliminary ? "Preliminary" : "Complete") : "Unmapped stage",
        x?.total.cap ?? null,
        x?.total.n ?? null,
        x?.gross.cap ?? null,
        x?.gross.n ?? null,
        base ? months[base.from] : null,
        base ? months[base.to] : null,
        old?.total.cap ?? null,
        old?.total.n ?? null,
        diff?.cap ?? null,
        diff?.n ?? null,
        ...[
          ...groups.map((k) => x?.[k]),
          a?.incoming.total,
          a?.outgoing.total,
          a?.reranked,
          a?.delta,
        ].flatMap((y) => [y?.cap ?? null, y?.n ?? null]),
      ];
    });
    download(scoped([labels, ...rows], p), "rolling-" + series.length + "m-" + runId);
  }
  return (
    <Dialog title="Rolling Window Data" close={close}>
      <div className={s.data}>
        <p>
          Period change uses the selected comparison. One-month change replaces one month in the rolling
          total. Adjacent windows can overlap. Rank includes the inspected window. Prior peak, median and
          percentile use earlier endpoints. Exclusions are ranked worldwide in each window.
          {stats && (
            <>
              {" "}
              Percentile at {monthLabel(months[index + series.length - 1])} · {stats.percentile.toFixed(1)} /
              100, with half weight for ties.
            </>
          )}
        </p>
        <button className="txt" onClick={csv}>
          <Icon name="export" /> Export Rolling Data
        </button>
        <div className="wrap" role="region" aria-label="Rolling Windows" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Window Ending</th>
                <th>Capital ($M)</th>
                <th>Deals</th>
                {groups.map((k) => (
                  <th key={k}>
                    {name(k, series)} {unit}
                  </th>
                ))}
                <th>Comparison Ending</th>
                <th>Period Change {unit}</th>
                <th>In {unit}</th>
                <th>Out {unit}</th>
                <th>Exclusion Changes {unit}</th>
                <th>One-Month Change {unit}</th>
              </tr>
            </thead>
            <tbody>
              {series.points
                .map((x, i) => {
                  const move = series.moves[i];
                  const base = prior(windowEnding(p.st.f, i + series.length - 1));
                  const old = base && series.points[base.from];
                  return (
                    <tr key={i} className={index === i ? "selected-total" : undefined}>
                      <th scope="row">
                        <button
                          className="txt"
                          onClick={() => {
                            select(i);
                            close();
                          }}
                        >
                          {monthLabel(months[i + series.length - 1])}
                          {x?.preliminary ? " · Preliminary" : ""}
                        </button>
                      </th>
                      {x ? (
                        <>
                          <td>{fmtMillions(x.total.cap)}</td>
                          <td>{fmtN(x.total.n)}</td>
                          {groups.map((k) => (
                            <td key={k}>{format(x[k][m])}</td>
                          ))}
                          <td>{old ? monthLabel(months[old.to]) : "—"}</td>
                          <td>{old ? signed(minus(x.total, old.total)[m], m) : "—"}</td>
                          {[move?.incoming.total, move?.outgoing.total, move?.reranked, move?.delta].map(
                            (v, j) => (
                              <td key={j}>{v ? format(v[m]) : "—"}</td>
                            ),
                          )}
                        </>
                      ) : (
                        <td colSpan={8 + groups.length}>Unmapped exclusion</td>
                      )}
                    </tr>
                  );
                })
                .reverse()}
            </tbody>
          </table>
        </div>
      </div>
    </Dialog>
  );
}

function Board({ p, series, report }: { p: Props; series: Series; report: boolean }) {
  const {
      st,
      set,
      data: { meta },
    } = p,
    { f } = st;
  const index = st.inspected - series.length + 1;
  const select = (i: number) => set({ end: i === f.from ? null : meta.months[i + series.length - 1] }, true);
  const [show, open] = useState(false);
  const point = series.points[index];
  const params = { p, series, index, select };
  const cut = windowEnding(f, st.inspected);
  const before = prior(cut);
  const old = series.points[before?.from ?? -1];
  const canApply = !!point && old !== null && !(cut.compareFrom != null && cut.compareFrom < 0);
  const inspecting = index !== f.from;
  const history = p.data.history ?? p.data.deals!;
  const signals = useMemo(() => (report ? capitalIndex(history) : null), [report, history]);
  const apply = (flow: string | null = null) => {
    if (canApply)
      set({
        v: "explore",
        chart: "rolling",
        flow,
        from: meta.months[index],
        to: meta.months[point.to],
        compare: cut.compareFrom != null ? meta.months[cut.compareFrom] : null,
      });
  };
  const fields = {
    "data-rolling": "true",
    "data-scope":
      (point ? period(meta, point) : "Unavailable") +
      " · " +
      title(series.length) +
      " · " +
      (point?.preliminary ? "Preliminary · " : "") +
      (old ? comparisonLabel(cut, old) + " vs " + period(meta, old) : "No Comparison") +
      " · Market Filters Only",
  };
  return (
    <section className={s.root} aria-label="Rolling Trends" data-report={report || undefined}>
      <div data-chart={title(series.length) + (f.measure === "cap" ? " · Capital" : " · Deals")} {...fields}>
        <div className={s.toolbar}>
          <h2>{title(series.length)}</h2>
          <div className={s.tools} data-no-export>
            {series.length !== 12 && f.to >= 11 && (
              <button
                className="txt"
                onClick={() => set({ from: meta.months[f.to - 11], to: meta.months[f.to], compare: null })}
              >
                Use 12 Months
              </button>
            )}
            {report && (
              <div className="tabs" aria-label="Rolling Measure" role="group">
                <button aria-pressed={f.measure === "cap"} onClick={() => set({ ms: null })}>
                  Capital
                </button>
                <button
                  aria-label="Deals · Rolling Deal Count"
                  aria-pressed={f.measure === "n"}
                  onClick={() => set({ ms: "n" })}
                >
                  Deals
                </button>
              </div>
            )}
            <button className="txt" onClick={() => open(true)} aria-haspopup="dialog">
              <Icon name="table" /> Window Data
            </button>
            {(!report || inspecting) && (
              <button className={s.open} onClick={() => apply(report ? st.flow : null)} disabled={!canApply}>
                {report ? "Use This Window" : "View Drivers"}
                <Icon name="arrow" />
              </button>
            )}
          </div>
        </div>
        {inspecting && (
          <p className={s.note}>
            Inspecting {period(meta, cut)}. Dashboard dates stay unchanged.
            {!canApply && " This selection cannot be applied with the current comparison and filters."}
          </p>
        )}
        <div className={s.chart}>
          <ScaleChart {...params} />
          <Movement
            {...params}
            inspect={(key) => {
              if (!report) return apply(key);
              set({ flow: key });
              const target = document.getElementById("round-attribution");
              target?.focus({ preventScroll: true });
              target?.scrollIntoView({ block: "start" });
            }}
          />
        </div>
        {!series.verified && (
          <p className={s.note}>
            Industry with geography or stage has no size control. The remainder includes everything outside
            the mapped $100M+ records.{" "}
            <button className="txt" onClick={p.editFilters}>
              Edit Filters
            </button>
          </p>
        )}
        {series.hasGap && (
          <p className={s.note}>
            Unmapped Stage includes $100M+ capital without a matching stage on individual records.
          </p>
        )}
        {series.points.some((x) => !x) && (
          <p className={s.note}>
            Hatched gaps mark windows with an unmapped exclusion. They are left out of rankings.
          </p>
        )}
        {st.theme && (
          <p className={s.note}>Rolling totals and drivers cover all themes in the selected market.</p>
        )}
      </div>
      {report && signals && point && (
        <>
          <Mix now={point} old={old} p={p} series={series} />
          <Drivers
            index={signals}
            key={index}
            p={p}
            point={point}
            move={series.moves[index]}
            old={old}
            verified={series.verified}
          />
        </>
      )}
      {show && <Table {...params} close={() => open(false)} />}
    </section>
  );
}

export function Rolling({ p, report = false }: { p: Props; report?: boolean }) {
  const {
    st: { f, lens },
    data,
    gaps,
    blocked,
    l,
    previous,
  } = p;
  const series = useMemo(() => {
    if (blocked || !data.deals) return null;
    try {
      const run = rollingSeries(data, f, lens, gaps);
      const latest = run.points.at(-1);
      const before = prior(f);
      const old = before && run.points[before.from];
      if (
        !latest ||
        !equal(latest.total, l.cur.total) ||
        (previous && (!old || !equal(old.total, previous.cur.total)))
      )
        return null;
      return run;
    } catch {
      return null;
    }
  }, [data, f, lens, gaps, blocked, l, previous]);
  if (!data.deals) return <p role="status">{data.rowError || "Loading rolling windows…"}</p>;
  if (!series) return <p role="alert">Rolling trends withheld. Review source reconciliation in Methods.</p>;
  return (
    <Board
      p={p}
      series={series}
      report={report}
      key={JSON.stringify([f.from, f.to, f.compareFrom, f.branch, f.leaf, f.geo, f.band, f.stage, lens])}
    />
  );
}
