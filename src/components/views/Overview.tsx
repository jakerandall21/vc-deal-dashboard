import { useMemo, useState } from "react";
import { fmtCap, fmtN, fmtMeasure, fmtMillions, fmtDate } from "@/lib/format";
import { filterText, rangeText, scoped } from "./util";
import {
  balanced,
  exact,
  filterRows,
  partition,
  prior,
  rowScope,
  splitLeaf,
  totalRows,
  type Slice,
} from "@/lib/ledger";
import { comparisonLabel, presets as ranges } from "@/lib/periods";
import { monthLabel, supported } from "@/lib/query";
import { marketHistory, matchesWindow, selectPeriod, type HistoryPoint } from "@/lib/marketHistory";
import { study, source } from "@/lib/intelligence";
import { bySize, lensLabels } from "@/lib/surface";
import { companyKey, parties } from "@/lib/research";
import { firstRecorded } from "@/lib/marketMap";
import { MarketMap } from "../charts/MarketMap";
import { themes } from "@/lib/classification";
import type { Deal, Filters } from "@/lib/types";
import { HistoryPlot } from "../charts/HistoryPlot";
import { ScenarioLine } from "../Scenario";
import { Scope } from "../Scope";
import { clear, mixKeys } from "../state";
import { Change, Dialog, Icon, RowStatus, download, share, type Props } from "../Atlas";
import s from "./Market.module.css";

function period(p: Props, f: Filters) {
  return rangeText(p.data.meta, f).replace(" to ", " – ");
}
function marketName(p: Props) {
  const { meta } = p.data,
    { f } = p.st;
  return (
    [
      meta.branches.find((x) => x.id === f.branch)?.name,
      meta.leaves.find((x) => x.id === f.leaf)?.name,
      f.geo !== null && meta.geos[f.geo].name,
      f.stage !== null && meta.stages[f.stage].name,
      f.band !== null && meta.bands[f.band].name,
    ]
      .filter(Boolean)
      .join(" / ") || "Global VC"
  );
}
function MarketHeader({ p }: { p: Props }) {
  const {
    st: { f, theme, lens },
    editFilters,
    editPeriod,
    set,
  } = p;
  const active = !!(
    f.branch ||
    f.geo !== null ||
    f.stage !== null ||
    f.band !== null ||
    theme ||
    lens !== "all"
  );
  return (
    <div className={s.top}>
      <div className={s.filter} role="region" aria-label="Market Filters" id="market-filters" tabIndex={-1}>
        <h1>{marketName(p)}</h1>
        <button onClick={editPeriod} aria-haspopup="dialog" aria-label={"Period · " + period(p, f)}>
          {period(p, f)} <Icon name="down" />
        </button>
        <button onClick={editFilters} aria-haspopup="dialog">
          <Icon name="filters" />
          Filters
        </button>
        {active && (
          <button aria-label="Clear All Filters" onClick={() => set({ ...clear, ex: null })}>
            Clear
          </button>
        )}
      </div>
      <Scope p={p} edit={p.editFilters} />
    </div>
  );
}
function Headline({ p, select }: { p: Props; select: (a: number, b: number, base: number | null) => void }) {
  const {
    l,
    previous,
    st: { f },
    data: { meta },
    set,
  } = p;
  const last = meta.months.length - 1;
  const presets = ranges(meta);
  const old = prior(f);
  const chosen = presets.find(
    ({ key, from }) => from === f.from && f.to === last && (key !== "YTD" || from !== last - 11),
  )?.key;
  return (
    <div className={s.summary}>
      <div className={s.values} role="group" aria-label="Chart Measure">
        {(["cap", "n"] as const).map((m) => {
          const title = m === "cap" ? "Capital Invested" : "Deal Count";
          const now = l.cur.total[m],
            before = previous?.cur.total[m];
          return (
            <div key={m} className={s.measure} data-active={f.measure === m}>
              <button
                className={s.metric}
                title={"Chart " + title}
                aria-pressed={f.measure === m}
                onClick={() => set({ ms: m })}
              >
                <span>{title}</span>
                <b>{fmtMeasure(now, m)}</b>
              </button>
              <button
                className={s.delta}
                onClick={() => p.explain(m)}
                title={
                  period(p, f) +
                  " · " +
                  exact(l.cur.total) +
                  (previous && old ? " vs " + period(p, old) + " · " + exact(previous.cur.total) : "")
                }
              >
                <span className={s.sr}>
                  Explain {title} · {exact(l.cur.total)} {old && "vs " + period(p, old)} ·{" "}
                </span>
                {before !== undefined ? (
                  <>
                    <Change value={now} old={before} />
                    <small>vs {fmtMeasure(before, m)}</small>
                  </>
                ) : (
                  <Icon name="info" />
                )}
              </button>
            </div>
          );
        })}
      </div>
      <div className={s.dates}>
        <div role="group" aria-label="Period Presets" data-no-export>
          {presets
            .filter(({ from }) => from >= 0)
            .map(({ key: k, from: i, compareFrom }) => (
              <button
                key={k}
                aria-pressed={k === chosen}
                title={period(p, { ...f, from: i, to: last })}
                onClick={() => select(i, last, compareFrom ?? null)}
              >
                {k}
              </button>
            ))}
        </div>
        <button className={s.against} onClick={p.editPeriod} aria-haspopup="dialog">
          {old ? comparisonLabel(f, old) + " · " + period(p, old) : "No Earlier Period"} <Icon name="down" />
        </button>
      </div>
    </div>
  );
}
function Breakdown({ p }: { p: Props }) {
  const {
    l,
    data,
    st: { f },
    set,
  } = p;
  const m = f.measure;
  const mix = p.st.mix;
  const labels = {
    leaf: f.leaf ? "Round Coverage" : f.branch ? "Sub-Industries" : "Industry Breakdown",
    stage: "Stage Breakdown",
    geo: "Geography",
    band: "Deal Size",
    theme: "Themes",
  };
  const title = labels[mix];
  const denominator = mix === "theme" ? l.recorded[m] : l.cur.total[m];
  const caption =
    mix === "theme"
      ? "Share of Recorded $100M+ " + (m === "cap" ? "Capital" : "Deals") + " · Themes May Overlap"
      : mix === "leaf" && f.leaf
        ? "Recorded $100M+ Rounds and Remainder"
        : "Share of " + (m === "cap" ? "Capital" : "Deals");
  const parts =
    mix === "theme"
      ? l.below || !data.deals
        ? null
        : themes.map(
            ({ id, name }) =>
              ({ id, name, total: totalRows(rowScope(l.rows, id, null)), trend: [] }) as Slice,
          )
      : mix === "leaf" && f.leaf
        ? splitLeaf(data, f, l)
        : partition(data, f, mix);
  function enter(row: Slice) {
    if (mix === "theme")
      return set({ v: "explore", chart: "themes", topic: row.id, theme: null, without: null });
    if (mix !== "leaf")
      return set({
        [mix === "stage" ? "st" : mix]: f[mix] === null ? row.id : null,
        theme: mix === "band" && row.id !== "ge100" ? null : p.st.theme,
      });
    if (f.leaf)
      return set({ v: "deals", theme: null, backTheme: p.st.theme, seg: row.id === "all" ? null : row.id });
    return set({ v: "industries", ...(f.branch ? { l: row.id } : { b: row.id }) });
  }
  return (
    <section aria-label={title} data-chart={title} data-scope={caption}>
      <div className={s.heading} data-no-export>
        <h2 className={s.breakdown}>
          {title} <Icon name="down" />
          <select aria-label="Breakdown" value={mix} onChange={(e) => set({ mix: e.target.value })}>
            {mixKeys.map((k) => (
              <option key={k} value={k} disabled={k === "theme" ? l.below : !supported(f, k)}>
                {labels[k]}
              </option>
            ))}
          </select>
        </h2>
        {mix === "leaf" && (
          <button onClick={() => set({ v: "industries" })} aria-label="Explore Industries" data-no-export>
            Industries <Icon name="arrow" />
          </button>
        )}
      </div>
      {!parts ? (
        mix === "theme" || (mix === "leaf" && f.leaf) ? (
          <RowStatus data={data} l={l} />
        ) : (
          <p>
            {mix === "stage" && supported(f, "stage")
              ? "An excluded round has no mapped stage. Restore All Rounds to see stages."
              : "Industry supports one of stage, geography or size."}{" "}
            <button className="txt" onClick={p.editFilters}>
              Edit Filters
            </button>
          </p>
        )
      ) : mix !== "theme" && !balanced(parts, l) ? (
        <p role="alert">Breakdown differs from the market. Check Methods.</p>
      ) : !(mix === "theme" ? l.recorded.n : l.cur.total.n) ? (
        <p>{mix === "theme" ? "No recorded $100M+ deals." : "No disclosed deals in this selection."}</p>
      ) : (
        <>
          <div className={s.caption} data-no-export>
            {caption}
          </div>
          {parts
            .sort((a, b) => b.total[m] - a.total[m])
            .map((row) => {
              const fraction = share(row.total[m], denominator);
              const content = (
                <>
                  <span>{row.name}</span>
                  <i aria-hidden>
                    <i style={{ width: (denominator ? (100 * row.total[m]) / denominator : 0) + "%" }} />
                  </i>
                  <b>{fmtMeasure(row.total[m], m)}</b>
                  <span>{fraction}</span>
                </>
              );
              return row.residual ? (
                <div key={row.id} className={s.industry} title={exact(row.total)}>
                  {content}
                </div>
              ) : (
                <button
                  key={row.id}
                  className={s.industry}
                  title={exact(row.total)}
                  onClick={() => enter(row)}
                >
                  {content}
                </button>
              );
            })}
        </>
      )}
    </section>
  );
}
function companyLabel(d: Deal) {
  return d.companyId ? d.company : d.company + " · " + fmtDate(d.date);
}
function Financings({ p, active }: { p: Props; active: Deal | undefined }) {
  const { st, set, l, data } = p;
  const [open, show] = useState(false);
  const history = data.history ?? data.deals;
  const classify = useMemo(() => firstRecorded(history ?? []), [history]);
  const all = rowScope(l.rows, st.theme, st.segment);
  const groups = classify(all);
  const rows = st.first100
    ? groups.first.sort((a, b) => b.date.localeCompare(a.date) || bySize(a, b))
    : all.sort(bySize);
  const old =
    p.previous && st.first100 ? classify(rowScope(p.previous.rows, st.theme, st.segment)).first.length : null;
  const theme = themes.find((x) => x.id === st.theme)?.name;
  const cap = totalRows(rows);
  const firstDate = monthLabel(data.meta.months[0]);
  const title = st.first100 ? "First Recorded $100M+ Rounds" : "Largest Financings";
  const visible = rows.slice(0, 7);
  const coverage = [
    st.first100 ? "First $100M+ Since " + firstDate : "$100M+",
    fmtN(rows.length) + (rows.length === 1 ? " Round" : " Rounds"),
    fmtCap(cap.cap),
    theme,
    old !== null ? fmtN(old) + " Prior Rounds" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  function profile(d: Deal) {
    show(false);
    set({ v: "deals", deal: d.id, origin: "overview" });
  }
  const [limit, more] = useState(40);
  if (p.blocked)
    return (
      <section aria-label="Financings">
        <h2>Financings</h2>
        <p role="alert">Financing records withheld. Check the source totals in Methods.</p>
      </section>
    );
  function directory() {
    const fields = [
      "Deal ID",
      "Company ID",
      "Company",
      "Date",
      "Capital ($M)",
      "Estimated",
      "Lead Investors",
      "History Start",
      "List",
      "List Theme",
    ];
    return (
      <Dialog title={title} close={() => show(false)}>
        <p>
          {rangeText(data.meta, st.f)} · {filterText(data.meta, st.f)} · {coverage}
        </p>
        {st.first100 && (
          <p>
            Earliest recorded $100M+ round by company ID across the full release, before filters. Earlier
            rounds may predate coverage. Of {fmtN(all.length)} matching records, {fmtN(groups.first.length)}{" "}
            are first observations, {fmtN(groups.repeat.length)} are repeats, {fmtN(groups.tied.length)} share
            a first date and {fmtN(groups.unknown.length)} lack an ID.
          </p>
        )}
        <button
          className="txt"
          onClick={() =>
            download(
              scoped(
                [
                  fields,
                  ...rows.map((d) => [
                    d.id,
                    d.companyId,
                    d.company,
                    d.date,
                    d.size,
                    d.est ? "Yes" : "No",
                    d.leads,
                    firstDate,
                    title,
                    theme ?? "",
                  ]),
                ],
                p,
              ),
              "atlas-financings",
            )
          }
        >
          <Icon name="export" /> Export Financings
        </button>
        <div className={s.table} tabIndex={0} role="region" aria-label="Financing Records">
          <table>
            <thead>
              <tr>
                <th>Company</th>
                <th>Deal Date</th>
                <th>Capital ($M)</th>
                <th>Lead Investors</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((d) => {
                const leads = parties(d.leads);
                return (
                  <tr key={d.id}>
                    <th scope="row">
                      <button className="txt" onClick={() => profile(d)}>
                        {d.company}
                      </button>
                    </th>
                    <td>{fmtDate(d.date)}</td>
                    <td>
                      {d.est ? "Est. " : ""}
                      {fmtMillions(d.size)}
                    </td>
                    <td>
                      {leads.length
                        ? leads.map((name) => (
                            <button
                              className="txt"
                              key={name}
                              onClick={() => {
                                show(false);
                                set({ v: "deals", desk: "investors", investor: name, role: "leads" });
                              }}
                            >
                              {name}
                            </button>
                          ))
                        : "Undisclosed"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length > limit && (
            <button className="txt" onClick={() => more(limit + 40)}>
              Show More
            </button>
          )}
        </div>
      </Dialog>
    );
  }
  return (
    <section
      aria-label={title}
      data-chart={rows.length ? title : undefined}
      data-scope={
        rows.length > visible.length
          ? (st.first100 ? "Latest " : "Largest ") + visible.length + " Shown · List Total · " + coverage
          : coverage
      }
    >
      <div className={s.heading} data-no-export>
        <h2>Financings</h2>
        <div className={s.toggle} role="group" aria-label="Financing List">
          <button aria-pressed={!st.first100} onClick={() => set({ first100: null })}>
            Largest
          </button>
          <button aria-pressed={st.first100} onClick={() => set({ first100: 1 })}>
            First $100M+
          </button>
        </div>
      </div>
      {l.below || !data.deals ? (
        <RowStatus l={l} data={data} />
      ) : (
        <>
          <div className={s.caption} data-no-export>
            {coverage}
          </div>
          {!rows.length ? (
            <p>
              {st.first100
                ? "No unique first $100M+ rounds in this selection."
                : "No matching $100M+ rounds."}
            </p>
          ) : (
            visible.map((d) => {
              const selected = active && companyKey(active) === companyKey(d);
              const leads = parties(d.leads);
              const label = selected ? "Clear Highlight for " : "Highlight ";
              return (
                <div className={s.financing} key={d.id} data-selected={!!selected}>
                  <button
                    disabled={p.blocked}
                    title={label + companyLabel(d) + " · $" + fmtMillions(d.size) + "M"}
                    onClick={() => {
                      set({ pin: selected ? null : d.id });
                      if (!selected)
                        document.getElementById("monthly-history")?.scrollIntoView({ block: "nearest" });
                    }}
                  >
                    <span>
                      <span className={s.sr} data-no-export>
                        {label}
                      </span>
                      {d.company}
                      <small title={leads.join(", ")}>
                        {leads.length ? "Lead · " + leads.join(", ") : "Lead Undisclosed"}
                      </small>
                    </span>
                    <time dateTime={d.date}>{fmtDate(d.date)}</time>
                    <b>
                      {d.est ? "Est. " : ""}
                      {fmtCap(d.size)}
                    </b>
                  </button>
                  <button
                    data-no-export
                    aria-label={"Open " + d.company + " · " + fmtDate(d.date)}
                    title="View Company and Round"
                    onClick={() => profile(d)}
                  >
                    <Icon name="right" />
                  </button>
                </div>
              );
            })
          )}
          <div className={s.rankFoot} data-no-export>
            <span>
              {active ? "Selected Company Highlighted" : rows.length ? "Select a Company to Highlight" : ""}
            </span>
            <button
              className="txt"
              onClick={() => {
                more(40);
                show(true);
              }}
            >
              {st.first100 ? "First Round Details" : "All Financings"} <Icon name="arrow" />
            </button>
          </div>
          {open && directory()}
        </>
      )}
    </section>
  );
}

function MonthlyTable({
  p,
  points,
  active,
  close,
}: {
  p: Props;
  points: HistoryPoint[];
  active: Deal | undefined;
  close: () => void;
}) {
  const {
    st: { f, lens },
    data: { meta },
  } = p;
  const before = prior(f);
  const ranked = lens === "top10" || lens === "top50";
  function windowName(i: number) {
    if (i >= f.from && i <= f.to) return "Selected";
    if (before && i >= before.from && i <= before.to) return "Comparison";
    return ranked ? "Unadjusted" : "History";
  }
  const name = active ? companyLabel(active) : "";
  const fields = [
    "Month",
    "Period Role",
    "Capital ($M)",
    "Deals",
    ...(active ? [name + " ($M)", name + " Rounds"] : []),
    "Preliminary",
  ];
  return (
    <Dialog title="Monthly History" close={close}>
      <p>
        {filterText(meta, f)} · {lensLabels[lens]} · {period(p, f)}
        {before ? " vs " + period(p, before) : ""}
      </p>
      {active && <p>{name} · Matching $100M+ Records Only</p>}
      <button
        className="txt"
        onClick={() =>
          download(
            scoped(
              [
                fields,
                ...points.map(({ month, total, company, preliminary }, i) => [
                  month,
                  windowName(i),
                  total?.cap ?? "Withheld",
                  total?.n ?? "Withheld",
                  ...(active ? [company?.cap ?? "Withheld", company?.n ?? "Withheld"] : []),
                  preliminary ? "Yes" : "No",
                ]),
              ],
              p,
            ),
            "atlas-monthly-history",
          )
        }
      >
        <Icon name="export" />
        Export Monthly Data
      </button>
      <div className={s.table} tabIndex={0} role="region" aria-label="Monthly Values">
        <table>
          <thead>
            <tr>
              {fields.map((v) => (
                <th key={v} scope="col">
                  {v}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {points.map(({ month, total, company, preliminary }, i) => (
              <tr key={month} data-current={windowName(i) === "Selected"}>
                <th scope="row">{monthLabel(month)}</th>
                <td>{windowName(i)}</td>
                <td>{total ? fmtMillions(total.cap) : "Withheld"}</td>
                <td>{total ? fmtN(total.n) : "Withheld"}</td>
                {active && (
                  <>
                    <td>{company ? fmtMillions(company.cap) : "Withheld"}</td>
                    <td>{company ? fmtN(company.n) : "Withheld"}</td>
                  </>
                )}
                <td>{preliminary ? "Yes" : "No"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}

export function Overview(props: Props) {
  const { data, st, set, gaps, blocked } = props;
  const { f, lens } = st;
  const { meta } = data;
  const [draft, preview] = useState<Filters | null>(null);
  const [open, table] = useState(false);
  const [issue, report] = useState<{ scope: string; message: string } | null>(null);
  const scope = JSON.stringify([f, lens, st.pin, st.theme]);
  const warning = issue?.scope === scope ? issue.message : "";
  function warn(message: string) {
    report(message ? { scope, message } : null);
  }
  const canPreview = !!data.deals && !blocked;
  const projected = useMemo(
    () => (draft && canPreview ? study(data, draft, lens, gaps) : null),
    [data, draft, lens, gaps, canPreview],
  );
  const p: Props = projected?.current
    ? {
        ...props,
        st: { ...st, f: projected.f },
        l: projected.current,
        previous: projected.previous,
        data: projected.data,
      }
    : props;
  const selection = p.st.f;
  const old = prior(selection);
  const active = useMemo(() => {
    if (!st.pin || !canPreview || props.l.below) return;
    // A pinned series survives date changes. Only a record in this market
    // can introduce a trace. List-only tags never shrink its market denominator.
    const d = filterRows(source(data), { ...f, from: 0, to: meta.months.length - 1 }).find(
      (d) => d.id === st.pin,
    );
    return d && rowScope([d], st.theme, st.segment)[0];
  }, [st.pin, st.theme, st.segment, canPreview, props.l.below, data, f, meta]);
  const key = active ? companyKey(active) : null;
  const history = useMemo(() => {
    try {
      return marketHistory(data, selection, lens, key);
    } catch {
      return null;
    }
  }, [data, selection, lens, key]);
  const valid =
    history &&
    matchesWindow(history, selection, p.l, key) &&
    (!old || (p.previous && matchesWindow(history, old, p.previous, key)));
  const trace = key ? totalRows(p.l.rows.filter((d) => companyKey(d) === key)) : null;
  const ranked = lens === "top10" || lens === "top50";
  function cancel() {
    preview(null);
    warn("");
  }
  function select(a: number, b: number, base?: number | null) {
    cancel();
    const next =
      base === undefined ? selectPeriod(f, a, b) : { ...f, from: a, to: b, compareFrom: base ?? undefined };
    if (lens !== "all") {
      const check = study(data, next, lens, gaps);
      if (check.error) return warn(check.error);
    }
    set({
      from: meta.months[a],
      to: meta.months[b],
      compare: next.compareFrom === undefined ? null : meta.months[next.compareFrom],
    });
  }
  const note = ranked
    ? "Only the selected and comparison periods exclude top rounds. Other months show all rounds."
    : "";
  const metaLabel = [
    "Selected · " + exact(p.l.cur.total),
    p.previous ? "Comparison · " + exact(p.previous.cur.total) : "",
    note,
    active && trace ? companyLabel(active) + " · $100M+ Only · " + exact(trace) : "",
    meta.months[selection.to] < meta.preliminaryFrom ? "Preliminary from " + meta.preliminaryFrom : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      <MarketHeader p={p} />
      {lens !== "all" && <ScenarioLine p={p} />}
      <section id="monthly-history" aria-label="Monthly History">
        <Headline p={p} select={select} />
        {valid && history ? (
          <div
            data-chart={f.measure === "cap" ? "Monthly Capital" : "Monthly Deal Count"}
            data-scope={metaLabel}
          >
            <HistoryPlot
              points={history}
              from={selection.from}
              to={selection.to}
              compare={old}
              company={active ? companyLabel(active) : null}
              measure={f.measure}
              select={select}
              preview={(a, b) => {
                warn("");
                preview(selectPeriod(f, a, b));
              }}
              drivers={
                canPreview && old && !p.l.below && !st.segment && lens !== "m100"
                  ? () =>
                      window.dispatchEvent(
                        new CustomEvent("atlas:ask", {
                          // Themes narrow the records list, never the timeline.
                          detail:
                            "What drove the change in " +
                            (f.measure === "cap" ? "funding" : "deal count") +
                            (st.theme ? " across all themes?" : "?"),
                        }),
                      )
                  : undefined
              }
              calculation={() => props.explain(f.measure)}
              table={() => table(true)}
              cancel={cancel}
            />
          </div>
        ) : (
          <p role="alert">History withheld. Monthly values differ from the selection. Check Methods.</p>
        )}
        {note && <p className="small">{note}</p>}
        {history?.some((x) => !x.total) && (
          <p className="small">Months with an unmapped stage exclusion are withheld.</p>
        )}
        {st.pin && data.deals && !active && (
          <p role="status">
            Highlighted record unavailable for these filters.{" "}
            <button className="txt" onClick={() => set({ pin: null })}>
              Clear Highlight
            </button>
          </p>
        )}
        {active && trace && valid && (
          <div className={s.trace} role="status" aria-label="Company Contribution">
            <strong>{companyLabel(active)}</strong>
            <span title={exact(trace)}>
              {f.measure === "cap" ? (
                <>
                  {fmtCap(trace.cap)} · {share(trace.cap, p.l.cur.total.cap)} of Capital · {fmtN(trace.n)}{" "}
                  Recorded $100M+ {trace.n === 1 ? "Round" : "Rounds"}
                </>
              ) : (
                <>
                  {fmtN(trace.n)} of {fmtN(p.l.cur.total.n)} Deals · {share(trace.n, p.l.cur.total.n)} ·{" "}
                  {fmtCap(trace.cap)} Recorded at $100M+
                </>
              )}
            </span>
            <button onClick={() => set({ pin: null })} aria-label="Clear Highlight">
              ×
            </button>
          </div>
        )}
      </section>
      {(warning || projected?.error) && <p role="alert">{warning || projected?.error}</p>}
      <MarketMap p={p} />
      <div className={s.bottom}>
        <Breakdown p={p} />
        <Financings p={p} active={active} />
      </div>
      {open && history && <MonthlyTable p={p} points={history} active={active} close={() => table(false)} />}
    </>
  );
}
