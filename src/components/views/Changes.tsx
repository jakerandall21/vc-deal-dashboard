import { useEffect, useState } from "react";
import { bridge } from "@/lib/research";
import { equal, minus, prior, sum, totalRows, type Ledger } from "@/lib/ledger";
import { bySize, movement, type Movement } from "@/lib/surface";
import { fmtCap, fmtDate, fmtN, fmtMeasure, fmtMillions } from "@/lib/format";
import { monthLabel, query, type Agg } from "@/lib/query";
import { type Props, Icon, share, Picker } from "../Atlas";
import { rangeText } from "./util";
import { load } from "../load";
import s from "./Research.module.css";

const signed = (n: number, m: keyof Agg = "cap") =>
  (n > 0 ? "+" : n < 0 ? "−" : "") + fmtMeasure(Math.abs(n), m);
function drill(p: Props, d: Movement) {
  const {
    st: { f },
    set,
  } = p;
  if (d.residual) return set({ v: "methods" });
  if (f.leaf) return set({ v: "deals", desk: null, theme: null, seg: d.id === "all" ? null : d.id });
  set({ v: "explore", chart: "attribution", ...(f.branch ? { l: d.id } : { b: d.id }) });
}
export function Attribution({ p, items }: { p: Props; items: Movement[] }) {
  const {
      data,
      st: { f },
      l,
      previous,
      set,
    } = p,
    m = f.measure;
  const start = previous!.cur.total,
    end = l.cur.total;
  const [detail, focus] = useState(false);
  const steps = bridge(items, start, end, m);
  const max = Math.max(start[m], ...steps.map((x) => x.to)) || 1;
  const delta = minus(end, start);
  const extent = Math.max(...items.map((d) => Math.abs(d.delta[m]))) || 1;
  const path = [
    data.meta.branches.find((x) => x.id === f.branch),
    data.meta.leaves.find((x) => x.id === f.leaf),
  ];
  return (
    <section className={s.section} data-chart={m === "cap" ? "Capital Attribution" : "Deal Attribution"}>
      <div className={s.flex}>
        <div>
          <h2>{m === "cap" ? "Capital Attribution" : "Deal Attribution"}</h2>
          <p>
            {rangeText(data.meta, prior(f)!)} → {rangeText(data.meta, f)}
          </p>
        </div>
        <div className={s.tools}>
          <Picker
            label="Attribution Chart"
            choices={{ bridge: "Waterfall", delta: "Changes Only" }}
            value={detail ? "delta" : "bridge"}
            onChange={(value) => focus(value === "delta")}
          />
          <Picker
            label="Attribution Measure"
            value={m}
            choices={{ cap: "Capital", n: "Deals" }}
            onChange={(ms) => set({ ms })}
          />
        </div>
      </div>
      <div className={s.bridge}>
        <div className={s.intro}>
          <small>Net Change</small>
          <div className={s.figure}>{signed(delta[m], m)}</div>
          <div className={s.stat}>
            <span>Increases</span>
            <b>{signed(sum(items.filter((d) => d.delta[m] > 0).map((d) => d.delta))[m], m)}</b>
          </div>
          <div className={s.stat}>
            <span>Decreases</span>
            <b>{signed(sum(items.filter((d) => d.delta[m] < 0).map((d) => d.delta))[m], m)}</b>
          </div>
          <div className={s.path}>
            <button onClick={() => set({ b: null, l: null })}>All VC</button>
            {path.map(
              (x, i) =>
                x && (
                  <span key={x.id}>
                    {" "}
                    / <button onClick={() => set({ l: i ? x.id : null })}>{x.name}</button>
                  </span>
                ),
            )}
          </div>
          <small>
            {f.leaf
              ? "Select a segment for rounds or the remainder for source totals."
              : "Select a category to trace its contribution."}
          </small>
        </div>
        <div className={detail ? s.changes : s.water}>
          <div className={s.step}>
            <b>Prior Period</b>
            <span>
              <i style={{ width: (100 * start[m]) / max + "%" }} />
            </span>
            <b>{fmtMeasure(start[m], m)}</b>
          </div>
          {steps.map(({ item, from, to }) => (
            <button
              className={s.step}
              key={item.id}
              onClick={() => drill(p, item)}
              title={fmtMeasure(item.was[m], m) + " → " + fmtMeasure(item.now[m], m)}
            >
              <span>{item.name}</span>
              <span>
                <i
                  style={{
                    left:
                      (detail
                        ? 50 + (50 * Math.min(item.delta[m], 0)) / extent
                        : (100 * Math.min(from, to)) / max) + "%",
                    width: (detail ? 50 / extent : 100 / max) * Math.abs(item.delta[m]) + "%",
                    background: to < from ? "var(--coral)" : "var(--evergreen)",
                  }}
                />
                {!detail && <u style={{ left: (100 * to) / max + "%" }} />}
              </span>
              <b style={{ color: to < from ? "var(--bad)" : "var(--evergreen)" }}>
                {signed(item.delta[m], m)}
              </b>
            </button>
          ))}
          <div className={s.step}>
            <b>Selected Period</b>
            <span>
              <i style={{ width: (100 * end[m]) / max + "%" }} />
            </span>
            <b>{fmtMeasure(end[m], m)}</b>
          </div>
        </div>
      </div>
      <small>
        Prior total plus all contributions equals the selected total. Displayed amounts are rounded.
      </small>
    </section>
  );
}

type Run = { run: string; pulled: string; monthly: (Agg & { month: string })[] };
type Archive = {
  runs: Run[];
  added: string[];
  revisions?: {
    previous: number;
    current: number;
    missing: number;
    unchanged: number;
    changed: number;
    fields: Record<string, number>;
  };
};
function Revisions({ p }: { p: Props }) {
  const [archive, set] = useState<Archive | null>();
  const { meta, cubes } = p.data;
  useEffect(() => {
    let live = true;
    load<Archive>("versions.json")
      .then((a) => {
        if (live) set(a);
      })
      .catch(() => {
        if (live) set(null);
      });
    return () => {
      live = false;
    };
  }, []);
  const last = archive?.runs.at(-1),
    before = archive?.runs.at(-2);
  if (archive === undefined) return <p role="status">Checking snapshot history…</p>;
  if (!last || !before)
    return <p>Revision history requires two verified snapshots. This release has no comparison file.</p>;
  const totals = query(
    cubes,
    meta,
    { ...p.st.f, branch: null, leaf: null, geo: null, band: null, stage: null },
    "m",
    [0, meta.months.length - 1],
  )!;
  if (
    last.run !== meta.runId ||
    last.monthly.length !== meta.months.length ||
    last.monthly.some(
      (v, i) => v.month !== meta.months[i] || !equal(v, totals.byKey.get(i) ?? { n: 0, cap: 0 }),
    )
  )
    return <p role="alert">Revision history does not match the loaded snapshot.</p>;
  const revised = last.monthly.flatMap((v) => {
    const old = before.monthly.find((x) => x.month === v.month);
    return old && !equal(v, old) ? [{ month: v.month, old, v, delta: minus(v, old) }] : [];
  });
  const added = new Set(archive!.added);
  const rev = archive!.revisions;
  if (
    rev &&
    (rev.changed + rev.unchanged + rev.missing !== rev.previous ||
      rev.changed + rev.unchanged + added.size !== rev.current)
  ) {
    return <p role="alert">Deal revisions do not reconcile. Check both releases.</p>;
  }
  const newRows = (p.data.history ?? p.data.deals ?? []).filter((d) => added.has(d.id)).sort(bySize);
  return (
    <>
      <p>
        {fmtDate(before.pulled)} → {fmtDate(last.pulled)} · Worldwide before filters and exclusions ·{" "}
        {archive!.runs.length} snapshots
      </p>
      {revised.length ? (
        <div role="region" tabIndex={0} aria-label="Revised Months" className="wrap">
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th>Prior ($M)</th>
                <th>Current ($M)</th>
                <th>Net ($M)</th>
                <th>Net Deals</th>
              </tr>
            </thead>
            <tbody>
              {revised.map((x) => (
                <tr key={x.month}>
                  <th scope="row">{monthLabel(x.month)}</th>
                  <td>{fmtMillions(x.old.cap)}</td>
                  <td>{fmtMillions(x.v.cap)}</td>
                  <td>{fmtMillions(x.delta.cap)}</td>
                  <td>{fmtN(x.delta.n)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Monthly totals are unchanged across shared months.</p>
      )}
      <details className={s.fold}>
        <summary>Deal Revisions{rev ? " · " + fmtN(rev.changed) + " Changed" : ""}</summary>
        {rev ? (
          <>
            <p>
              {fmtN(rev.previous)} prior records · {fmtN(rev.current)} current records
            </p>
            <p>
              {fmtN(rev.unchanged)} unchanged · {fmtN(rev.changed)} revised · {fmtN(added.size)} newly
              recorded · {fmtN(rev.missing)} absent
            </p>
            <p>
              An absent ID can reflect a correction or a round below the floor. A revised deal can appear
              under several fields.
            </p>
            {Object.entries(rev.fields)
              .sort((a, b) => b[1] - a[1])
              .map(([field, n]) => (
                <div key={field} className={s.line}>
                  <span>{field}</span>
                  <b>{fmtN(n)}</b>
                </div>
              ))}
          </>
        ) : (
          <p>These snapshots lack a field comparison.</p>
        )}
      </details>
      <details className={s.fold}>
        <summary>Newly Recorded $100M+ Rounds · {fmtN(newRows.length)}</summary>
        <p>IDs first appearing since the preceding release, including backfilled deals.</p>
        {newRows.map((d) => (
          <div className={s.line} key={d.id}>
            <b>{d.company}</b>
            <span>{fmtDate(d.date)}</span>
            <b>{fmtCap(d.size)}</b>
          </div>
        ))}
      </details>
    </>
  );
}

export function Monitor(p: Props) {
  const {
    l,
    previous,
    st: { f },
    data,
    set,
  } = p;
  const before = prior(f);
  const month = (i: number) => data.meta.months[i];
  const latest = data.meta.months.length - 1;
  const choose = (i: number) => set({ from: month(i), to: month(i), compare: null });
  if (f.from !== f.to || !previous || !before)
    return (
      <section className={s.section}>
        <p>Choose a single month with a comparison period.</p>
        <button className="btn" onClick={() => choose(latest)}>
          View Latest Month
        </button>
      </section>
    );
  const items = movement(data, f, l, previous);
  const change = minus(l.cur.total, previous.cur.total);
  const moves = items?.sort((a, b) => Math.abs(b.delta.cap) - Math.abs(a.delta.cap));
  const leaders = (book: Ledger) => totalRows([...book.rows].sort(bySize).slice(0, 10)).cap;
  const top = (book: Ledger) => share(leaders(book), book.cur.total.cap);
  const deltas = (d: Movement) =>
    l.cur.total.cap && previous.cur.total.cap
      ? 100 * (d.now.cap / l.cur.total.cap - d.was.cap / previous.cur.total.cap)
      : null;
  const rounds = [...l.rows].sort(bySize);
  return (
    <>
      <section className={s.section} data-chart="Monthly Changes">
        <div className={s.flex}>
          <h2>
            {monthLabel(month(f.to))} vs. {monthLabel(month(before.to))}
          </h2>
          {f.to !== latest && (
            <button className="txt" onClick={() => choose(latest)}>
              Latest Month <Icon name="arrow" />
            </button>
          )}
        </div>
        <div className={s.context}>
          {(["cap", "n"] as const).map((k) => (
            <div key={k}>
              <small>{k === "cap" ? "Capital" : "Deal Count"}</small>
              <strong>{fmtMeasure(l.cur.total[k], k)}</strong>
              <small>
                {signed(change[k], k)} vs {monthLabel(month(before.to))}
              </small>
            </div>
          ))}
          <div>
            <small>Top 10 Share</small>
            <strong>{top(l)}</strong>
            <small>Prior · {top(previous)}</small>
          </div>
          <div>
            <small>Recorded $100M+ Capital</small>
            <strong>{fmtCap(l.recorded.cap)}</strong>
            <small>
              {fmtN(l.recorded.n)} rounds · {share(l.recorded.cap, l.cur.total.cap)} of selected capital
            </small>
          </div>
        </div>
        <small>
          Top 10 Share divides capital in the ten largest recorded rounds by all selected capital.
        </small>
      </section>
      <div className={s.twins}>
        <section data-chart="Monthly Allocation Changes">
          <h2>Allocation Changes</h2>
          <p>Capital change · Share change in percentage points</p>
          {moves ? (
            moves.map((d) => (
              <button className={s.line} key={d.id} onClick={() => drill(p, d)}>
                <span>{d.name}</span>
                <b>{signed(d.delta.cap)}</b>
                <small>
                  {deltas(d) === null ? "—" : (deltas(d)! > 0 ? "+" : "") + deltas(d)!.toFixed(2) + " pp"}
                </small>
              </button>
            ))
          ) : (
            <p>Clear a dimension to view industry changes.</p>
          )}
        </section>
        <section data-chart="Monthly Largest Rounds">
          <h2>Largest Rounds</h2>
          <p>Recorded in {monthLabel(month(f.to))} · $100M+</p>
          {rounds.slice(0, 8).map((d) => (
            <button
              key={d.id}
              className={s.line}
              onClick={() => set({ v: "deals", deal: d.id, origin: "explore", theme: null, desk: null })}
            >
              <span>{d.company}</span>
              <small>{fmtDate(d.date)}</small>
              <b>{fmtCap(d.size)}</b>
              <Icon name="right" />
            </button>
          ))}
          {!rounds.length && <p>No matching recorded rounds.</p>}
        </section>
      </div>
      <section className={s.section}>
        <h2>Snapshot Revisions</h2>
        <Revisions p={p} />
      </section>
    </>
  );
}
