import { Fragment, useMemo, useState, useRef, useEffect } from "react";
import type { Deal } from "@/lib/types";
import { type Props, Icon, Picker, Change, share, Audit, download } from "../Atlas";
import { fmtN, fmtCap, fmtMillions, fmtDate, categoryTitle } from "@/lib/format";
import { totalRows, exact, minus, sum } from "@/lib/ledger";
import { companies, investorIndex, companyKey } from "@/lib/research";
import { mix, signals, themeBook } from "@/lib/signals";
import { tagEvidence, themes } from "@/lib/classification";
import { scoped } from "./util";
import s from "./Signals.module.css";

type Choice = { name: string; records: Deal[]; n: number; cap: number };
export function Mix({
  p,
  rows,
  old,
  onPick,
  axis = "industry",
  measure = "cap",
}: {
  p: Props;
  rows: Deal[];
  old: Deal[] | null;
  onPick: (name: string, rows: Deal[]) => void;
  axis?: "industry" | "geo" | "stage";
  measure?: "cap" | "n";
}) {
  const parts = mix(p.data.meta, rows, axis).sort((a, b) => b[measure] - a[measure]);
  const prev = old ? mix(p.data.meta, old, axis) : null;
  const merged: Choice[] = [
    ...parts,
    ...(prev ?? [])
      .filter((b) => !parts.some((x) => x.name === b.name))
      .map((b) => ({ name: b.name, records: [], cap: 0, n: 0 })),
  ];
  const total = totalRows(rows)[measure],
    former = old && totalRows(old)[measure];
  return (
    <div>
      {merged.map((x) => {
        const was = prev?.find((y) => y.name === x.name)?.[measure] ?? 0;
        const q = total ? x[measure] / total : 0;
        return (
          <button key={x.name} className={s.line} disabled={!x.n} onClick={() => onPick(x.name, x.records)}>
            <span>
              {x.name}
              <i className={s.track}>
                <i style={{ width: q * 100 + "%" }} />
                {!!former && <em style={{ left: (100 * was) / former + "%" }} />}
              </i>
            </span>
            <b>{measure === "cap" ? fmtCap(x.cap) : fmtN(x.n)}</b>
            <span>{share(x[measure], total)}</span>
            {old && <Change value={total ? q : null} old={former ? was / former : null} points />}
          </button>
        );
      })}
      {!merged.length && <p>No recorded rounds in either period.</p>}
      <small>
        {measure === "cap" ? "Capital" : "Deal"} share
        {old ? " · Coral tick marks prior share · Change in percentage points" : ""}
      </small>
    </div>
  );
}

export function Records({
  rows,
  p,
  title,
  clear,
}: {
  rows: Deal[];
  p: Props;
  title: string;
  clear?: () => void;
}) {
  const [limit, show] = useState(8);
  const target = useRef<HTMLElement>(null);
  const selected = !!clear;
  useEffect(() => {
    if (selected) {
      target.current?.focus({ preventScroll: true });
      target.current?.scrollIntoView({ block: "nearest" });
    }
  }, [selected, title]);
  const sorted = rows.slice().sort((a, b) => b.date.localeCompare(a.date) || b.size - a.size);
  return (
    <section className={s.records} ref={target} tabIndex={selected ? -1 : undefined} aria-label={title}>
      <div className={s.heading}>
        <h3>{title}</h3>
        {clear && (
          <button className="txt" onClick={clear}>
            Clear Selection ×
          </button>
        )}
      </div>
      <small>{exact(totalRows(rows))} · Recorded rounds</small>
      {sorted.slice(0, limit).map((d) => (
        <button
          className={s.line}
          key={d.id}
          onClick={() => p.inspect({ kind: "company", id: companyKey(d) })}
        >
          <span>{d.company}</span>
          <small>{fmtDate(d.date)}</small>
          <b>
            {d.est ? "Est. " : ""}
            {fmtCap(d.size)}
          </b>
          <Icon name="right" />
        </button>
      ))}
      {sorted.length > limit && (
        <button className="txt" onClick={() => show(limit + 15)}>
          Show More
        </button>
      )}
    </section>
  );
}
function Timeline({ book, p, exclude }: { book: ReturnType<typeof themeBook>; p: Props; exclude: boolean }) {
  const [cursor, move] = useState<number | null>(null);
  const series = book.series;
  const plot = useRef<HTMLDivElement>(null);
  const [limit, resize] = useState(series.length);
  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => {
      const capacity = Math.max(12, Math.floor(entry.contentRect.width / 14));
      resize(capacity >= series.length ? series.length : Math.floor(capacity / 12) * 12);
    });
    if (plot.current) watcher.observe(plot.current);
    return () => watcher.disconnect();
  }, [series.length]);
  const m = p.st.f.measure;
  const top = series.map((x) => x[exclude ? "rest" : "hit"][m]);
  const described = series.map((x) => sum([x.hit, x.rest])[m]);
  const max = Math.max(1, ...described);
  const i = Math.min(cursor ?? series.length - 1, series.length - 1);
  const end = series.length - Math.floor((series.length - 1 - i) / limit) * limit;
  const start = Math.max(0, end - limit);
  const format = m === "n" ? fmtN : fmtCap;
  const label = (j: number) =>
    series[j].p.label + (series[j].p.preliminary ? "*" : "") + (series[j].p.partial ? " · Partial" : "");
  return (
    <>
      <div className={s.trend} data-chart="Theme Activity" data-scope={label(start) + " – " + label(end - 1)}>
        <div className={s.heading}>
          <h3>{m === "cap" ? "Capital" : "Deals"} by Period</h3>
          <div aria-live="polite">
            <strong>
              {label(i)} · {format(top[i])}
            </strong>{" "}
            <small>of {format(described[i])} with metadata</small>
          </div>
        </div>
        <div className={s.bars} ref={plot}>
          {series.map(
            (v, j) =>
              j >= start &&
              j < end && (
                <div
                  key={v.p.key}
                  className={j === i ? s.active : ""}
                  style={{ height: (100 * described[j]) / max + "%" }}
                >
                  <div
                    style={{ height: (described[j] ? (100 * top[j]) / described[j] : 0) + "%" }}
                  />
                </div>
              ),
          )}
          <input
            type="range"
            value={i}
            aria-label="Inspect Theme Periods"
            min={start}
            max={end - 1}
            aria-valuetext={label(i) + " · " + format(top[i])}
            onChange={(e) => move(+e.target.value)}
            onKeyDown={(e) => {
              const destination =
                e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? series.length - 1
                    : e.key === "ArrowLeft" || e.key === "ArrowDown"
                      ? i - 1
                      : e.key === "ArrowRight" || e.key === "ArrowUp"
                        ? i + 1
                        : null;
              if (destination !== null) {
                e.preventDefault();
                move(Math.max(0, Math.min(series.length - 1, destination)));
              }
            }}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse") {
                const r = e.currentTarget.getBoundingClientRect();
                move(
                  Math.min(
                    end - 1,
                    start + Math.max(0, Math.floor(((end - start) * (e.clientX - r.left)) / r.width)),
                  ),
                );
              }
            }}
          />
        </div>
        <div className={s.heading}>
          {limit < series.length && (
            <button
              className="icon"
              aria-label="Earlier Periods"
              data-no-export
              disabled={!start}
              onClick={() => move(start - 1)}
            >
              <Icon name="left" />
            </button>
          )}
          <small>{label(start)}</small>
          <small>Peak {exclude ? "Without" : "With"} Tag · {format(Math.max(...top.slice(start, end)))}</small>
          {end - start > 1 && <small>{label(end - 1)}</small>}
          {limit < series.length && (
            <button
              className="icon"
              aria-label="Later Periods"
              data-no-export
              disabled={end === series.length}
              onClick={() => move(end)}
            >
              <Icon name="right" />
            </button>
          )}
        </div>
        <div className={s.legend}>
          <span>
            {exclude ? "Without " : "With "}
            {themes.find((t) => t.id === p.st.topic)?.name} Tag
          </span>
          <span>Other Described Rounds</span>
          {series.some((x) => x.p.preliminary) && <small>* Preliminary</small>}
        </div>
      </div>
      <details className="source">
        <summary>Period Values</summary>
        <button
          className="txt"
          onClick={() =>
            download(
              scoped(
                [
                  [
                    "Period",
                    "Tagged ($M)",
                    "Tagged Deals",
                    "Without Tag ($M)",
                    "Without Tag Deals",
                    "Missing ($M)",
                    "Missing Deals",
                    "Stage Difference ($M)",
                    "Stage Difference Deals",
                    p.l.low ? "Under $100M ($M)" : "Unverified Remainder ($M)",
                    "Remainder Deals",
                    "Run",
                  ],
                  ...series.map((x, j) => [
                    label(j),
                    ...[x.hit, x.rest, x.absent, x.offset, x.gap].flatMap((v) => [v.cap, v.n]),
                    p.data.meta.runId,
                  ]),
                ],
                p,
              ),
              "theme-coverage",
            )
          }
        >
          Export Periods <Icon name="export" />
        </button>
        <div tabIndex={0} role="region" className="wrap" aria-label="Theme Period Values">
          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th>Tagged ($M)</th>
                <th>Deals</th>
                <th>Without Tag ($M)</th>
                <th>Deals</th>
                <th>Missing Metadata ($M)</th>
                <th>Deals</th>
                <th>Stage Difference ($M)</th>
                <th>Deals</th>
                <th>{p.l.low ? "Under $100M" : "Unverified Remainder"} ($M)</th>
                <th>Deals</th>
              </tr>
            </thead>
            <tbody>
              {series.map((x, j) => (
                <tr key={x.p.key}>
                  <th>{label(j)}</th>
                  {[x.hit, x.rest, x.absent, x.offset, x.gap].map((v, k) => (
                    <Fragment key={k}>
                      <td>{fmtMillions(v.cap)}</td>
                      <td>{fmtN(v.n)}</td>
                    </Fragment>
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

export function ThemeReport(p: Props) {
  const { data, st, l, previous, set } = p,
    { meta } = data;
  const topic = themes.find((t) => t.id === st.topic) ?? themes[0];
  const book = useMemo(() => themeBook(l, topic.id), [l, topic]);
  const then = useMemo(() => (previous ? themeBook(previous, topic.id) : null), [previous, topic]);
  const exclude = st.without;
  const rows = exclude ? book.other : book.known;
  const old = then ? (exclude ? then.other : then.known) : null;
  const [pick, select] = useState<{ name: string; rows: Deal[] } | null>(null);
  const [focus, choose] = useState<string | null>(null);
  const [limit, more] = useState(5);
  const [declining, decline] = useState(false);
  const [leader, rank] = useState("companies");
  const m = st.f.measure;
  const companiesList = useMemo(() => companies(rows.filter((d) => d.companyId)), [rows]);
  const names = useMemo(
    () =>
      [...investorIndex(rows).values()].sort(
        (a, b) => b.rounds.length - a.rounds.length || b.leads.length - a.leads.length,
      ),
    [rows],
  );
  const related = useMemo(() => signals(rows, old, topic.id), [rows, old, topic.id]);
  const descriptors = declining
    ? related.filter((x) => x.delta < 0).reverse()
    : related.filter((x) => !old || x.delta >= 0);
  if (l.below || !data.deals)
    return (
      <p>
        {data.rowError ??
          (l.below ? "Theme evidence is available for recorded $100M+ rounds only." : "Loading records…")}
      </p>
    );
  if (!book.valid || (then && !then.valid))
    return <p role="alert">Theme breakdown withheld. Review Methods.</p>;
  const current = totalRows(rows),
    former = old ? totalRows(old) : null;
  const covered = minus(l.recorded, book.unknown);

  const chooseRows = (name: string, rows: Deal[]) => {
    select({ name, rows });
  };
  const links = exclude ? "Without " + topic.name + " Tag" : topic.name;
  return (
    <div className={s.report}>
      <div className={s.heading}>
        <div className={s.themes}>
          {book.overlap.map((t) => (
            <button
              aria-pressed={topic.id === t.id}
              key={t.id}
              onClick={() => set({ topic: t.id, without: null })}
            >
              <span>{t.name}</span>
            </button>
          ))}
        </div>

        <div className={s.tools}>
          <Picker
            label="Theme Measure"
            value={m}
            choices={{ cap: "Capital", n: "Deals" }}
            onChange={(ms) => set({ ms })}
          />
          <Picker
            label="Theme Interval"
            value={st.f.gran}
            choices={{ month: "Monthly", quarter: "Quarterly", year: "Annual" }}
            onChange={(v) => set({ g: v === "year" ? "y" : v === "quarter" ? "q" : null })}
          />
        </div>
      </div>
      <div className={s.heading}>
        <div className="tabs">
          <button aria-pressed={!exclude} onClick={() => set({ without: null })}>
            With {topic.name} Tag
          </button>
          <button aria-pressed={exclude} onClick={() => set({ without: 1 })}>
            Without {topic.name} Tag
          </button>
        </div>
        <small>$100M+ · Themes overlap</small>
      </div>
      <div className={s.stats} data-chart={links + " · Recorded Rounds"}>
        <div>
          <small>Capital</small>
          <strong>{fmtCap(current.cap)}</strong>
          <Change value={current.cap} old={former?.cap} />
        </div>
        <div>
          <small>Deals</small>
          <strong>{fmtN(current.n)}</strong>
          <Change value={current.n} old={former?.n} />
        </div>
        <div>
          <small>Recorded Share</small>
          <strong>{share(current[m], l.recorded[m])}</strong>
          <small>of {m === "cap" ? fmtCap(l.recorded.cap) : fmtN(l.recorded.n) + " deals"}</small>
        </div>
        <div>
          <small>Metadata Coverage</small>
          <strong>{share(covered[m], l.recorded[m])}</strong>
          <small>
            {m === "cap"
              ? fmtCap(covered.cap) + " of " + fmtCap(l.recorded.cap)
              : fmtN(covered.n) + " of " + fmtN(l.recorded.n) + " rounds"}
          </small>
        </div>
      </div>

      {exclude && (
        <p>
          Only rounds with descriptors and no matching {topic.name} tag. Missing descriptors and
          aggregate-only deals remain separate.
        </p>
      )}
      {!current.n && <p role="status">No recorded rounds match this group.</p>}
      <Timeline book={book} p={p} exclude={exclude} />
      <details className="source">
        <summary>Compare All Themes</summary>
        <div className="wrap" tabIndex={0} role="region" aria-label="Theme Comparison">
          <table>
            <thead>
              <tr>
                <th>Theme</th>
                <th>Capital ($M)</th>
                <th>Deals</th>
                <th>Share of Recorded {m === "cap" ? "Capital" : "Deals"}</th>
              </tr>
            </thead>
            <tbody>
              {book.overlap.map((t) => (
                <tr key={t.id}>
                  <th>{t.name}</th>
                  <td>{fmtMillions(t.all.cap)}</td>
                  <td>{fmtN(t.all.n)}</td>
                  <td>{share(t.all[m], l.recorded[m])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <div className={s.grid}>
        <section data-chart={links + " · Industry Mix"}>
          <h3>Industry Mix</h3>
          <Mix rows={rows} old={old} p={p} measure={m} onPick={chooseRows} />
          {pick && (
            <Records rows={pick.rows} p={p} title={pick.name} clear={() => select(null)} key={pick.name} />
          )}
        </section>
        <section>
          <div className={s.heading}>
            <h3>Leaders</h3>
            <Picker
              label="Rank By"
              value={leader}
              choices={{ companies: "Companies", investors: "Investors" }}
              onChange={(v) => {
                rank(v);
                more(5);
              }}
            />
          </div>
          <small>
            {leader === "companies"
              ? "Recorded capital and rounds · Company IDs only"
              : "Named rounds and leads · Names can overlap"}
          </small>
          {leader === "companies"
            ? companiesList.slice(0, limit).map((c) => (
                <button
                  className={s.line}
                  key={c.id}
                  onClick={() => p.inspect({ kind: "company", id: c.id })}
                >
                  <span>{c.latest.company}</span>
                  <small>{fmtN(c.total.n)} rounds</small>
                  <b>{fmtCap(c.total.cap)}</b>
                </button>
              ))
            : names.slice(0, limit).map((x) => (
                <button
                  className={s.line}
                  key={x.name}
                  onClick={() => p.inspect({ kind: "investor", id: x.name })}
                >
                  <span>{x.name}</span>
                  <small>{fmtN(x.leads.length)} led</small>
                  <b>{fmtN(x.rounds.length)}</b>
                </button>
              ))}
          {!(leader === "companies" ? companiesList : names).length && <p>No recorded names.</p>}
          {(leader === "companies" ? companiesList : names).length > limit && (
            <button className="txt" onClick={() => more(limit + 10)}>
              Show More
            </button>
          )}
        </section>
      </div>
      <div className={s.grid}>
        <section>
          <h3>Theme Overlap</h3>
          <small>Share of {links} · Each intersection is independent</small>
          {book.overlap
            .filter((t) => t.id !== topic.id)
            .map((t) => {
              const ds = rows.filter((d) => tagEvidence(d).some((y) => y.id === t.id));
              const a = totalRows(ds);
              return (
                <button disabled={!ds.length} key={t.id} className={s.line} onClick={() => choose(t.id)}>
                  <span>{t.name}</span>
                  <small>{fmtN(a.n)} deals</small>
                  <b>{fmtCap(a.cap)}</b>
                  <span>{share(a[m], current[m])}</span>
                </button>
              );
            })}
          {focus && (
            <Records
              key={focus}
              title={links + " ∩ " + themes.find((x) => x.id === focus)?.name}
              p={p}
              rows={rows.filter((d) => tagEvidence(d).some((t) => t.id === focus))}
              clear={() => choose(null)}
            />
          )}
        </section>
        <section>
          <div className={s.heading}>
            <h3>{old ? "Descriptor Changes" : "Related Descriptors"}</h3>
            {old && (
              <Picker
                label="Descriptor Direction"
                choices={{ up: "Rising & Flat", down: "Declining" }}
                value={declining ? "down" : "up"}
                onChange={(v) => decline(v === "down")}
              />
            )}
          </div>
          <small>
            {old ? "At least two rounds in either period · Prior → Current" : "At least two rounds"}
          </small>
          {!descriptors.length && <p>No matching descriptors.</p>}
          {descriptors.slice(0, 6).map((r) => (
            <details key={r.name} className={s.detail}>
              <summary>
                <span>{categoryTitle(r.name)}</span>
                <b>
                  {r.old !== null ? fmtN(r.old) + " → " : ""}
                  {fmtN(r.n)}
                </b>
                {old && (
                  <small>
                    {r.delta > 0 ? "+" : ""}
                    {fmtN(r.delta)} vs prior
                  </small>
                )}
              </summary>
              <Records title="Matching Rounds" p={p} rows={r.records} />
            </details>
          ))}
        </section>
      </div>
      <div className={s.heading}>
        <h3>Coverage & Reconciliation</h3>
        {!exclude && (
          <button className="txt" onClick={() => set({ v: "deals", theme: topic.id, seg: null })}>
            View {topic.name} Deals <Icon name="arrow" />
          </button>
        )}
      </div>
      <div className="wrap" tabIndex={0} role="region" aria-label="Theme Reconciliation">
        <table>
          <thead>
            <tr>
              <th>Selection</th>
              <th>Capital ($M)</th>
              <th>Deals</th>
            </tr>
          </thead>
          <tbody>
            {[
              { title: topic.name + " Tag", z: book.matched },
              { title: "Without " + topic.name + " Tag", z: book.untagged },
              { title: "Missing Descriptors", z: book.unknown },
              ...(book.stageGap.n ? [{ title: "Stage Difference · $100M+", z: book.stageGap }] : []),
              { title: l.low ? "Deals Under $100M" : "Unverified Remainder", z: book.residual },
              { title: "Selected Total", z: l.cur.total },
            ].map(({ title, z }) => (
              <tr key={title} className={title === "Selected Total" ? "selected-total" : ""}>
                <th>{title}</th>
                <td>{fmtMillions(z.cap)}</td>
                <td>{fmtN(z.n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="source">
        <summary>Global Reconciliation</summary>
        <Audit data={data} l={l} />
      </details>
      <details className="source">
        <summary>Inspect Theme Evidence</summary>
        <p>
          Matches use current company verticals, emerging spaces and keywords. A company can qualify for
          multiple themes.
        </p>
        <button
          className="txt"
          disabled={!rows.length}
          onClick={() =>
            download(
              scoped(
                [
                  ["Company", "Round ID", "Date", "Size ($M)", "Group", "Evidence", "Run"],
                  ...rows.map((d) => [
                    d.company,
                    d.id,
                    d.date,
                    d.size,
                    links,
                    tagEvidence(d)
                      .filter((t) => t.id === topic.id)
                      .map((t) => t.source + " · " + t.text)
                      .join(", ") || "No matching descriptor",
                    meta.runId,
                  ]),
                ],
                p,
              ),
              "theme-evidence",
            )
          }
        >
          Export Evidence <Icon name="export" />
        </button>
        <Records rows={rows} p={p} title={links} />
      </details>
    </div>
  );
}
