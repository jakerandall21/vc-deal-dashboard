import { useEffect, useState } from "react";
import { bridge } from "@/lib/research";
import { equal, minus, prior, sum, type Ledger } from "@/lib/ledger";
import { sensitivity } from "@/lib/evidence";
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
type RevisionEvent = {
  id: string;
  kind: "changed" | "absent" | "added";
  fields: string[];
  deltas?: Record<string, number>;
};
type Archive = {
  timeline?: {
    from: string;
    to: string;
    preliminaryFrom: string;
    previousPreliminaryFrom: string;
    events: RevisionEvent[];
  }[];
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
  const [term, filter] = useState("");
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
  const history = p.data.history ?? p.data.deals ?? [];
  const names = new Map(history.map((d) => [d.id, d.company]));
  const log = archive!.timeline ?? [];
  const tail = log.at(-1);
  if (
    tail &&
    (!rev ||
      tail.to !== last.run ||
      tail.from !== before.run ||
      new Set(tail.events.map((e) => e.id)).size !== tail.events.length ||
      tail.events.filter((e) => e.kind === "added" && added.has(e.id)).length !== added.size ||
      tail.events.filter((e) => e.kind === "changed").length !== rev.changed ||
      tail.events.filter((e) => e.kind === "absent").length !== rev.missing)
  )
    return <p role="alert">Revision events do not match the release counts.</p>;
  const diffs = last.monthly.flatMap((cell) => {
    const first = archive!.runs.find((run) => run.monthly.some((a) => a.month === cell.month));
    const original = first?.monthly.find((a) => a.month === cell.month);
    if (!first || !original || first === last) return [];
    const flag =
      log.find((x) => x.to === first.run)?.preliminaryFrom ??
      log.find((x) => x.from === first.run)?.previousPreliminaryFrom;
    return [{ cell, original, first, flag, delta: minus(cell, original) }];
  });
  const events = log
    .slice()
    .reverse()
    .flatMap((entry) => entry.events.map((e) => ({ ...e, run: entry.to, name: names.get(e.id) ?? e.id })))
    .filter((e) =>
      [e.name, e.id, e.kind, ...e.fields].join(" ").toLowerCase().includes(term.trim().toLowerCase()),
    );
  const newRows = history.filter((d) => added.has(d.id)).sort(bySize);
  return (
    <>
      <p>
        {fmtDate(before.pulled)} → {fmtDate(last.pulled)} · Worldwide before filters and exclusions ·{" "}
        {archive!.runs.length} snapshots
      </p>
      {diffs.length > 0 && (
        <details className={s.fold}>
          <summary>First Report vs. Latest · {diffs.length} Shared Months</summary>
          <p>Original means first observed in Atlas. A preliminary month may change as the source updates.</p>
          <div className="wrap" role="region" tabIndex={0} aria-label="Revision History">
            <table>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>First Pull</th>
                  <th>Original ($M)</th>
                  <th>Latest ($M)</th>
                  <th>Change ($M)</th>
                  <th>Net Deals</th>
                </tr>
              </thead>
              <tbody>
                {diffs
                  .slice()
                  .reverse()
                  .map(({ cell, first, original, delta, flag }) => (
                    <tr key={cell.month}>
                      <th scope="row">
                        {cell.month}
                        {flag && cell.month >= flag ? " · Preliminary" : ""}
                      </th>
                      <td>{first.pulled}</td>
                      <td>{fmtMillions(original.cap)}</td>
                      <td>{fmtMillions(cell.cap)}</td>
                      <td>{fmtMillions(delta.cap)}</td>
                      <td>{delta.n}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {!!log.length && (
        <details className={s.fold}>
          <summary>Deal History · {fmtN(log.length)} Release Comparisons</summary>
          <p>
            Look up a current company, deal ID or changed field. Absence alone cannot establish a deletion.
          </p>
          <input
            type="search"
            placeholder="Company, ID or Field"
            aria-label="Search Release History"
            value={term}
            onChange={(e) => filter(e.target.value)}
          />
          <p>{fmtN(events.length)} matches · Showing up to 100</p>
          <div className="wrap" role="region" tabIndex={0} aria-label="Deal History">
            <table>
              <thead>
                <tr>
                  <th>Company or ID</th>
                  <th>Run</th>
                  <th>Status</th>
                  <th>Fields</th>
                  <th>Differences ($M)</th>
                </tr>
              </thead>
              <tbody>
                {events.slice(0, 100).map((e) => (
                  <tr key={e.run + "/" + e.id}>
                    <th scope="row" title={e.id}>
                      {e.name}
                    </th>
                    <td>{e.run}</td>
                    <td>{e.kind}</td>
                    <td>{e.fields.join(", ") || "—"}</td>
                    <td>
                      {Object.entries(e.deltas ?? {})
                        .map(([k, v]) => k + " " + fmtMillions(v))
                        .join(" · ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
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
        <p>IDs absent from the preceding release, including backfilled deals and returning IDs.</p>
        {newRows.map((d) => (
          <div className={s.line} key={d.id}>
            <b>{d.company}</b>
            <span>{fmtDate(d.date)}</span>
            <b>{d.est ? "Est. " : ""}{fmtCap(d.size)}</b>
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
  const top = (book: Ledger) => {
    const ranked = sensitivity(book, 10);
    return ranked ? share(ranked.removed.cap, book.cur.total.cap) : "—";
  };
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
          Top 10 Share measures the share of selected capital in up to ten of the largest recorded $100M+ rounds.
          {(!l.eligible || !previous.eligible || l.below || l.stageGap.n > 0 || previous.stageGap.n > 0) &&
            " Ranking requires verified $100M+ coverage and complete stage mapping."}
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
        <section data-chart="Monthly Recorded Rounds">
          <h2>Recorded Rounds</h2>
          <p>{monthLabel(month(f.to))} · $100M+ · By Size</p>
          {rounds.slice(0, 8).map((d) => (
            <button
              key={d.id}
              className={s.line}
              onClick={() => set({ v: "deals", deal: d.id, origin: "explore", theme: null, desk: null })}
            >
              <span>{d.company}</span>
              <small>{fmtDate(d.date)}</small>
              <b>{d.est ? "Est. " : ""}{fmtCap(d.size)}</b>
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
