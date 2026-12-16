import { CopyView } from "./CopyView";
import { useMemo, useState } from "react";
import { Dialog, Icon, share, Change, Audit, type Props } from "./Atlas";
import { useLibrary } from "./Library";
import { exclusionKeys, missingKeys, lensLabels, bySize } from "@/lib/surface";
import { addCap } from "@/lib/query";
import { windowEnding, comparisonLabel } from "@/lib/periods";
import { companyKey } from "@/lib/research";
import { source, study } from "@/lib/intelligence";
import { fmtCap, fmtN, fmtMillions, fmtDate } from "@/lib/format";
import { ledger, rowScope, filterRows, prior, totalRows, minus, exact, type Ledger } from "@/lib/ledger";
import type { Deal } from "@/lib/types";
import { rangeText, filterText } from "./views/util";
import s from "./Scenario.module.css";

type Panel = { p: Props; close: () => void };
const label = (d: Deal, round: boolean) => d.company + (round ? " · " + fmtDate(d.date) : "");
const describe = (n: number) => fmtN(n) + (n === 1 ? " round" : " rounds");
export function ScenarioLine({ p }: { p: Props }) {
  const { l, st, data } = p;
  const names = useMemo(() => {
    if (!st.f.omit) return [];
    const ids = new Set(st.f.omit);
    const found = new Map<string, string>();
    for (const d of data.history ?? []) {
      const co = companyKey(d),
        rd = "deal/" + d.id;
      if (ids.has(co)) found.set(co, label(d, !d.companyId));
      if (ids.has(rd)) found.set(rd, label(d, true));
    }
    return [...found.values()];
  }, [data.history, st.f.omit]);
  return (
    <section className={s.strip} aria-label="Active Scenario">
      <button onClick={() => p.model()}>
        <i />
        {names.length ? "Excluding " : ""}
        {names.length
          ? names.slice(0, 2).join(", ") + (names.length > 2 ? " +" + (names.length - 2) : "")
          : lensLabels[st.lens]}{" "}
        <Icon name="down" />
      </button>
      <span>
        {describe(l.removedHere.n)} excluded here · {fmtCap(l.removedHere.cap)} of {fmtCap(l.rawSelected.cap)}
      </span>
      <button onClick={() => p.explain()}>
        Impact <Icon name="right" />
      </button>
      <CopyView p={p} />
      <button onClick={() => p.set({ ex: null })}>Restore All</button>
    </section>
  );
}

export function Scenario({ p, initial, close }: Panel & { initial?: string }) {
  const {
    st: { f, lens },
    data,
  } = p;
  const raw = useMemo(() => source(data), [data]);
  const all = useMemo(() => raw.deals ?? [], [raw]);
  const [keys, pick] = useState(() => [...new Set([...(f.omit ?? []), ...(initial ? [initial] : [])])]);
  const [rounds, mode] = useState(!!initial?.startsWith("deal/"));
  const [query, search] = useState("");
  const [name, rename] = useState("");
  const { scenarios = [], update, error } = useLibrary(p);
  const saved = scenarios.filter((x) => typeof x?.name === "string" && exclusionKeys(x.keys));
  const chosen = new Set(keys);
  const current = useMemo(() => filterRows(raw, f), [raw, f]);
  const directory = useMemo(() => {
    const matches = new Map<string, { d: Deal; amount: number; n: number; names: Set<string> }>();
    const here = new Set(current.map((d) => d.id));
    for (const d of all) {
      if (!rounds && !d.companyId) continue;
      const id = rounds ? "deal/" + d.id : companyKey(d);
      const record = matches.get(id) ?? { d, amount: 0, n: 0, names: new Set<string>() };
      if (d.date > record.d.date) record.d = d;
      record.names.add(d.company);
      if (here.has(d.id)) {
        record.amount = addCap(record.amount, d.size);
        record.n++;
      }
      matches.set(id, record);
    }
    return [...matches].sort(([, a], [, b]) => b.amount - a.amount || a.d.company.localeCompare(b.d.company));
  }, [all, rounds, current]);
  const term = query.toLowerCase().trim();
  const results = directory
    .filter(([id, x]) =>
      term ? [id, ...x.names, x.d.date].some((n) => n.toLowerCase().includes(term)) : x.n,
    )
    .slice(0, 40);
  const rows = useMemo(() => {
    const map = new Map<string, Deal>();
    for (const d of all) {
      map.set("deal/" + d.id, d);
      if (d.companyId) map.set(companyKey(d), d);
    }
    return map;
  }, [all]);
  const missing = keys.some((k) => !rows.has(k));
  const valid = !missing && exclusionKeys(keys);
  const result = useMemo(
    () => study(data, { ...f, omit: keys }, valid ? "custom" : "all", p.gaps),
    [keys, valid, data, f, p.gaps],
  );
  const book = result.current,
    old = result.previous;
  const can = !!(book && valid && data.deals && !p.blocked);
  function toggle(k: string) {
    pick(chosen.has(k) ? keys.filter((key) => key !== k) : [...keys, k]);
  }
  function apply() {
    if (!can) return;
    p.set({ ex: "custom", omit: JSON.stringify([...keys].sort()) });
    close();
  }
  return (
    <Dialog title="Model Scenario" close={close}>
      <div className={s.model}>
        <p>
          {rangeText(data.meta, f)} · {filterText(data.meta, f)} · Recorded $100M+ Only
          {lens !== "all" && lens !== "custom" && <strong> · Replaces “{lensLabels[lens]}”</strong>}
        </p>
        <div className={s.split}>
          <div>
            <div className="tabs" role="group" aria-label="Exclude By">
              <button aria-pressed={!rounds} onClick={() => mode(false)}>
                By Company
              </button>
              <button aria-pressed={rounds} onClick={() => mode(true)}>
                Individual Rounds
              </button>
            </div>
            <label className={s.search}>
              <Icon name="search" />
              <input
                autoFocus
                placeholder="Search All Recorded Companies"
                aria-label="Search Exclusions"
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <div className={s.results}>
              {results.map(([id, { d, amount, n }]) => {
                const included = rounds && d.companyId && chosen.has(companyKey(d));
                return (
                  <button
                    key={id}
                    aria-pressed={chosen.has(id) || !!included}
                    disabled={(!!included && !chosen.has(id)) || (keys.length >= 50 && !chosen.has(id))}
                    onClick={() => toggle(id)}
                  >
                    <i aria-hidden>{chosen.has(id) || included ? "✓" : "+"}</i>
                    <span>
                      {d.company}
                      <small>
                        {rounds ? fmtDate(d.date) : describe(n)} ·{" "}
                        {included ? "Company selected" : n ? "In market" : "Outside market"}
                        {!rounds && term ? " · " + d.companyId : ""}
                      </small>
                    </span>
                    <b>{fmtCap(rounds ? d.size : amount)}</b>
                  </button>
                );
              })}
              {!results.length && (
                <p>
                  {term
                    ? "No matching records."
                    : "No records in this market. Search across periods or change your filters."}
                </p>
              )}
            </div>
            <small>
              {term ? "Up to 40 matches across the release." : "Largest in this market. Search to find more."}
            </small>
          </div>
          <div>
            <div className={s.preview} aria-live="polite">
              <small>Scenario Capital</small>
              {book && !missing ? (
                <>
                  <strong>{fmtCap(book.cur.total.cap)}</strong>
                  <div className={s.bar}>
                    <i
                      style={{
                        width:
                          (book.rawSelected.cap ? (100 * book.cur.total.cap) / book.rawSelected.cap : 0) +
                          "%",
                      }}
                    />
                  </div>
                  <div>
                    All Rounds <b>{fmtCap(book.rawSelected.cap)}</b>
                  </div>
                  <div>
                    Excluded Here <b>{fmtCap(book.removedHere.cap)}</b>
                  </div>
                  <div>
                    Remaining Deals <b>{fmtN(book.cur.total.n)}</b>
                  </div>
                  {old && (
                    <>
                      <div>
                        Reported Growth <Change value={book.rawSelected.cap} old={old.rawSelected.cap} />
                      </div>
                      <div>
                        Scenario Growth <Change value={book.cur.total.cap} old={old.cur.total.cap} />
                      </div>
                    </>
                  )}
                </>
              ) : (
                <p role="alert">
                  {missing ? "Unknown ID in this release. Remove it or load another scenario." : result.error}
                </p>
              )}
            </div>
            <div className={s.chips}>
              {keys.map((k) => (
                <button key={k} title={k} onClick={() => toggle(k)}>
                  {rows.has(k) ? label(rows.get(k)!, k.startsWith("deal/")) : "Unavailable ID"} ×
                </button>
              ))}
            </div>
            {keys.length > 0 && (
              <button className="txt" onClick={() => pick([])}>
                Clear Selection
              </button>
            )}
            {keys.length >= 50 && <small>Up to 50 selections.</small>}
            <p>
              Each Deal ID is removed once, across both periods and rolling history. Aggregates under $100M
              stay intact.
            </p>
            <div className={s.save}>
              <input
                placeholder="Scenario Name"
                aria-label="Scenario Name"
                value={name}
                maxLength={46}
                onChange={(e) => rename(e.target.value)}
              />
              <button
                className="txt"
                disabled={!can || !name.trim() || saved.some((x) => x.name === name.trim())}
                onClick={() => {
                  if (update({ scenarios: [...saved, { name: name.trim(), keys }] })) rename("");
                }}
              >
                Save
              </button>
            </div>
            {error && <p role="alert">{error}</p>}
            {!!saved.length && (
              <>
                <small>Saved in This Browser</small>
                {saved.map((x, i) => (
                  <div className={s.saved} key={i}>
                    <button className="txt" onClick={() => pick(x.keys)}>
                      {x.name} · {x.keys.length}
                      {missingKeys(all, x.keys).length ? " · Review IDs" : ""}
                    </button>
                    <button
                      aria-label={"Delete Scenario " + x.name}
                      onClick={() => update({ scenarios: saved.filter((y) => y !== x) })}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
        <div className={s.apply}>
          <button className="txt" onClick={close}>
            Cancel
          </button>
          <button className="btn primary" disabled={!can} onClick={apply}>
            Apply Scenario <Icon name="arrow" />
          </button>
        </div>
      </div>
    </Dialog>
  );
}

function Line({ name, value, strong = false }: { name: string; value: string; strong?: boolean }) {
  return (
    <div className={s.line} data-total={strong || undefined}>
      <span>{name}</span>
      <b>{value}</b>
    </div>
  );
}
function Split({ book }: { book: Ledger }) {
  const { rows, low, stageGap, recorded, cur } = book;
  const mega = totalRows(rows.filter((d) => d.size >= 1000));
  return (
    <>
      <h3>Round Size</h3>
      <Line
        name={low ? "Under $100M" : "Unverified Remainder"}
        value={exact(low ?? minus(cur.total, recorded))}
      />
      <Line name="$100M to Under $1B" value={exact(minus(recorded, mega))} />
      <Line name="$1B+" value={exact(mega)} />
      {!!stageGap.n && <Line name="Unmapped Stage" value={exact(stageGap)} />}
      <Line strong name="Total" value={exact(cur.total)} />
    </>
  );
}
export function Receipt({ p, metric, close }: Panel & { metric?: string }) {
  const { st, data } = p;
  const { meta } = data,
    f = st.f;
  const end = metric === "rolling" ? st.inspected : f.to;
  const back = f.to - end;
  const cut = windowEnding(f, end);
  const unavailableBase = cut.compareFrom != null && cut.compareFrom < 0;
  const period = metric?.startsWith("period/") ? p.l.series[Number(metric.slice(7))]?.p.months : null;
  if (period) {
    cut.from = period[0];
    cut.to = period[period.length - 1];
    cut.compareFrom = undefined;
  }
  const calc = period
    ? { data, current: ledger(data, cut, p.gaps), previous: null, error: undefined }
    : study(data, cut, st.lens, p.gaps);
  const book = calc.current,
    before = calc.previous;
  if (p.blocked || !book || book.issues.length)
    return (
      <Dialog title="Calculation" close={close}>
        <p role="alert">{calc.error || "Review source checks in Methods."}</p>
      </Dialog>
    );
  const cur = book.cur.total;
  const subset = metric === "rows" ? totalRows(rowScope(book.rows, st.theme, st.segment)) : null;
  const m = metric === "n" || metric === "avg" || metric === "share" || metric === "cap" ? metric : f.measure;
  const display =
    m === "avg"
      ? cur.n
        ? fmtCap(cur.cap / cur.n)
        : "—"
      : m === "share"
        ? book.eligible
          ? share(book.eligible.cap, cur.cap)
          : "—"
        : m === "n"
          ? fmtN(cur.n)
          : fmtCap(cur.cap);
  const selected = book.rows.slice().sort(bySize);
  const top = selected.slice(0, 5);
  const removed = filterRows({ ...data, deals: book.removedRows }, cut);
  const prev = prior(cut);
  return (
    <Dialog title="Calculation" close={close}>
      <div className={s.receipt}>
        <p>
          {rangeText(meta, cut)} · {filterText(meta, cut)} · {lensLabels[st.lens]}
        </p>
        {period && (
          <p>
            Exclusions stay fixed to the chart’s full range. Opening the period may re-rank global exclusions.
          </p>
        )}
        {subset && (
          <>
            <div className={s.splash}>
              <span>Matching $100M+ Records</span>
              <strong>{fmtCap(subset.cap)}</strong>
              <small>
                {exact(subset)} · {share(subset.cap, cur.cap)} of Market
              </small>
            </div>
            <Line name="Recorded Before List Filters" value={exact(book.recorded)} />
            <Line name="Outside List Filters" value={exact(minus(book.recorded, subset))} />
            <Line name="Matching Records" value={exact(subset)} strong />
          </>
        )}
        {!subset && (
          <div className={s.splash}>
            <span>
              {
                {
                  cap: "Capital Invested",
                  n: "Deal Count",
                  avg: "Average Deal Size",
                  share: "$100M+ Capital Share",
                }[m]
              }
            </span>
            <strong>{display}</strong>
            <small>
              {m === "avg"
                ? fmtMillions(cur.cap) + "M USD ÷ " + fmtN(cur.n) + " deals"
                : m === "share"
                  ? book.eligible
                    ? "$" + fmtMillions(book.eligible.cap) + "M ÷ $" + fmtMillions(cur.cap) + "M"
                    : "Size split unavailable"
                  : exact(cur)}
            </small>
          </div>
        )}
        <h3>Selected Market</h3>
        <Line name="Before Exclusions" value={exact(book.rawSelected)} />
        <Line name="Excluded Here" value={exact(book.removedHere)} />
        <Line strong name="After Exclusions" value={exact(cur)} />
        {before && prev && (
          <>
            <Line
              name={comparisonLabel(cut, prev) + " · " + rangeText(meta, prev)}
              value={exact(before.cur.total)}
            />
            <Line name="Change" value={exact(minus(cur, before.cur.total))} />
          </>
        )}
        {unavailableBase && <p>Comparison predates coverage. No change is calculated.</p>}
        {removed.length > 0 && (
          <details>
            <summary>Excluded Rounds · {removed.length}</summary>
            {removed.sort(bySize).map((d) => (
              <Line key={d.id} name={label(d, true)} value={"$" + fmtMillions(d.size) + "M"} />
            ))}
          </details>
        )}
        <Split book={book} />
        {top.length > 0 && (
          <>
            <h3>Largest Included Rounds</h3>
            {top.map((d) => (
              <Line name={label(d, true)} key={d.id} value={fmtCap(d.size)} />
            ))}
            <Line name="Everything Else" value={fmtCap(minus(cur, totalRows(top)).cap)} />
          </>
        )}
        <details>
          <summary>Source & Reconciliation</summary>
          <p>
            PitchBook · {meta.runId} · {book.cur.cube.toUpperCase()} ·{" "}
            {meta.months[cut.to] >= meta.preliminaryFrom ? "Preliminary" : "Complete"} · Values rounded for
            display.
          </p>
          <Audit data={calc.data} l={book} />
        </details>
        <div className={s.apply}>
          <CopyView p={p} />
          <button
            className="btn primary"
            disabled={unavailableBase}
            onClick={() => {
              close();
              if (back)
                p.set({
                  from: meta.months[cut.from],
                  to: meta.months[cut.to],
                  compare: cut.compareFrom != null ? meta.months[cut.compareFrom] : null,
                });
              p.model();
            }}
          >
            {back ? "Use Window & Model" : period ? "Model Full Range" : "Model Scenario"}{" "}
            <Icon name="arrow" />
          </button>
        </div>
      </div>
    </Dialog>
  );
}
