import { useMemo, useState, useRef } from "react";
import { Icon, Change, Picker, RowStatus, download, type Props } from "../Atlas";
import { evidenceBook, indexHistory, type Queue } from "@/lib/evidence";
import { movement, lensLabels, type Lens } from "@/lib/surface";
import { fmtCap, fmtDate, fmtN, fmtMeasure } from "@/lib/format";
import { companyKey, investorIndex } from "@/lib/research";
import { study } from "@/lib/intelligence";
import { sum } from "@/lib/ledger";
import { announcements } from "@/lib/announcements";
import { products, publicInvestors, roles, milestones, disclosureFor } from "@/lib/publicResearch";
import { filingStatus, useFilings, Readout, stated } from "./Financing";
import { Sources } from "./Evidence";
import { Structure } from "./PublicResearch";
import { scoped } from "./util";
import s from "./MarketReview.module.css";

function Scenario(p: Props) {
  const { data, st, set, l, previous, gaps } = p;
  const options = Array.from(new Set<Lens>(["all", "top10", "b1", st.lens]));
  const all = options.map((k) => ({ k, result: study(data, st.f, k, gaps) }));
  return (
    <section
      className={s.scenario}
      aria-label="Round Scenarios"
      data-chart="Round Scenarios"
      data-scope="Independent Global Exclusions"
    >
      {all.map(({ k, result }) => {
        const current = result.current,
          prev = result.previous;
        const value = current?.cur.total;
        return (
          <button
            key={k}
            aria-pressed={k === st.lens}
            disabled={!value}
            onClick={() => set({ ex: k === "all" ? null : k })}
          >
            <span>
              {lensLabels[k]}
              <Icon name="arrow" />
            </span>
            {value ? (
              <>
                <strong>{fmtCap(value.cap)}</strong>
                <span>
                  {fmtN(value.n)} deals {prev && <Change value={value.cap} old={prev.cur.total.cap} />}
                </span>
                <i aria-hidden>
                  <b
                    style={{ width: (l.rawSelected.cap ? (100 * value.cap) / l.rawSelected.cap : 0) + "%" }}
                  />
                </i>
                <small>
                  {k === "all"
                    ? previous
                      ? "Capital vs. comparison"
                      : "No prior period"
                    : fmtCap(current.removedHere.cap) + " removed here"}
                </small>
              </>
            ) : (
              <small>{result.error}</small>
            )}
          </button>
        );
      })}
    </section>
  );
}

function Drivers(p: Props) {
  const { l, previous, data, st, set, inspect } = p;
  const { f } = st,
    m = f.measure;
  const rows = previous ? movement(data, f, l, previous) : null;
  const sorted = rows?.sort((a, b) => b.delta[m] - a.delta[m]);
  const max = Math.max(0, ...(sorted ?? []).map((x) => Math.abs(x.delta[m])));
  const amount = (n: number) => (n > 0 ? "+" : "") + fmtMeasure(n, m);
  const segment = f.leaf !== null;
  return (
    <section className={s.drivers} data-chart="Market Drivers">
      <div className={s.title}>
        <h2>{segment ? "Segment" : f.branch ? "Sub-Industry" : "Industry"} Change</h2>
        <Picker
          label="Change Measure"
          value={m}
          choices={{ cap: "Capital", n: "Deals" }}
          onChange={(ms) => set({ ms })}
        />
      </div>
      {!previous ? (
        <p>Choose a shorter period to compare with an earlier window.</p>
      ) : !sorted ? (
        <p>
          Industry breakdowns support one additional dimension.{" "}
          <button className="txt" onClick={() => set({ geo: null, st: null, band: null })}>
            Clear Stage, Geography and Size
          </button>
        </p>
      ) : !sorted.length ? (
        <p>No activity across these periods.</p>
      ) : (
        <>
          <div className={s.axis}>
            <span>Category</span>
            <span>Change</span>
            <span>Net</span>
            <span>Growth</span>
          </div>
          {sorted.map((x) => (
            <button
              key={x.id}
              className={s.driver}
              title={fmtMeasure(x.was[m], m) + " → " + fmtMeasure(x.now[m], m)}
              onClick={() =>
                x.residual
                  ? set({ v: "methods" })
                  : segment
                    ? set({ v: "deals", desk: null, theme: null, seg: x.id === "all" ? null : x.id })
                    : inspect({ kind: f.branch ? "leaf" : "branch", id: x.id })
              }
            >
              <span>{x.name}</span>
              <i aria-hidden>
                <b
                  data-loss={x.delta[m] < 0}
                  style={{ width: (max ? (50 * Math.abs(x.delta[m])) / max : 0) + "%" }}
                />
              </i>
              <strong>{amount(x.delta[m])}</strong>
              <Change old={x.was[m]} value={x.now[m]} />
            </button>
          ))}
          <div className={s.net}>
            <span>Net Change</span>
            <span />
            <strong>{amount(sum(sorted.map((x) => x.delta))[m])}</strong>
            <Change value={l.cur.total[m]} old={previous.cur.total[m]} />
          </div>
          <div className={s.links}>
            <button className="txt" onClick={() => set({ chart: "momentum", v: "explore" })}>
              Momentum <Icon name="arrow" />
            </button>
            <button
              className="txt"
              onClick={() =>
                download(
                  scoped(
                    [
                      [
                        "Category",
                        "Prior ($M)",
                        "Current ($M)",
                        "Net ($M)",
                        "Prior Deals",
                        "Current Deals",
                        "Net Deals",
                      ],
                      ...sorted.map((x) => [
                        x.name,
                        x.was.cap,
                        x.now.cap,
                        x.delta.cap,
                        x.was.n,
                        x.now.n,
                        x.delta.n,
                      ]),
                    ],
                    p,
                  ),
                  "Atlas-Drivers",
                )
              }
            >
              Export Drivers <Icon name="export" />
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Investors({ p }: { p: Props }) {
  const [role, change] = useState<"leads" | "rounds">("leads");
  const old = p.previous ? investorIndex(p.previous.rows) : null;
  const list = [...investorIndex(p.l.rows).values()]
    .filter((x) => x[role].length)
    .map((x) => ({ name: x.name, n: x[role].length, was: old?.get(x.name)?.[role].length ?? 0 }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
    .slice(0, 5);
  return (
    <section>
      <div className={s.title}>
        <h2>Investor Activity</h2>
        <Picker
          label="Review Investor Role"
          choices={{ leads: "Lead", rounds: "Participant" }}
          value={role}
          onChange={(v) => change(v === "leads" ? "leads" : "rounds")}
        />
      </div>
      <p>Recorded $100M+ rounds · Exact names{old ? " · Change vs. prior" : ""}</p>
      {!list.length && <p>No names reported in this role.</p>}
      {list.map((x) => (
        <button key={x.name} className={s.lead} onClick={() => p.set({ v:"deals",desk:"investors", investor:x.name,role,theme:null })}>
          <span>{x.name}</span>
          <b>{fmtN(x.n)}</b>
          <small>{old ? (x.n > x.was ? "+" : "") + fmtN(x.n - x.was) : "—"}</small>
          <Icon name="right" />
        </button>
      ))}
      <button className="txt" onClick={() => p.set({ v: "deals", desk: "investors", role, theme: null })}>
        All Investors <Icon name="arrow" />
      </button>
    </section>
  );
}

function Rounds(p: Props) {
  const status = useFilings();
  const { data, l, set } = p;
  const history = data.history ?? data.deals;
  const index = useMemo(() => indexHistory(history ?? [], status?.filings), [history, status]);
  const book = useMemo(() => evidenceBook(l, data.meta, index), [l, data.meta, index]);
  const { amounts: a, items } = book;
  const subset = p.st.reviewList;
  const selected = p.st.focusRound;
  const choose = (id: string) => set({ focusRound: id }, true);
  const selectedButton = useRef<HTMLButtonElement>(null);
  const rows = items.filter((x) => x.flags[subset]);
  const current = rows.find((x) => x.d.id === selected) ?? rows[0];
  const position = current ? rows.indexOf(current) : -1;
  const start = Math.max(0, Math.floor(position / 6) * 6);
  function move(offset: number) {
    const to = position + offset;
    if (!rows[to]) return;
    choose(rows[to].d.id);
  }
  function go(queue: Queue) {
    set({ v: "explore", chart: "evidence", queue, proof: null, gapOrder: queue === "mismatch" ? "1" : null });
  }
  if (!book.valid) return <p role="alert">Financing totals failed reconciliation. Check Methods.</p>;
  if (!items.length) return <p>No recorded rounds remain in this selection.</p>;
  return (
    <>
      <section className={s.strip} aria-label="Review Evidence">
        {(
          [
            ["mismatch", "Valuation Gaps", book.pairs.n],
            ["repriced", "Prior Post vs. Current Pre", a.repeat.n],
            ["public", "Public Matches", items.length],
            ["lead", "Lead Missing", items.length],
          ] as const
        ).map(([id, label, total]) => (
          <button key={id} disabled={id === "public" && !status} onClick={() => go(id)}>
            <span>
              {label} <Icon name="arrow" />
            </span>
            <strong>
              {id === "public" && !status ? "—" : fmtN(a[id].n)} <small> / {fmtN(total)}</small>
            </strong>
            <small>
              {id === "mismatch"
                ? "Positive valuation pairs"
                : id === "repriced"
                  ? "Repeat financings"
                  : "Recorded rounds"}
            </small>
          </button>
        ))}
      </section>
      <section className={s.work}>
        <div className={s.rail}>
          <div className={s.title}>
            <h2>Financings</h2>
            <Picker
              label="Review Financings"
              value={subset}
              choices={{
                all: "By Size",
                public: "Public Matches",
                mismatch: "Valuation Gaps",
                repriced: "Repeat Pricing",
              }}
              onChange={(v) => {
                set({ reviewList: v === "all" ? null : v });
              }}
            />
          </div>
          <p>
            {fmtN(rows.length)} of {fmtN(items.length)} recorded rounds · {fmtCap(a[subset].cap)}
          </p>
          {subset === "repriced" && (
            <div className={s.compare}>
              {(["higher", "flat", "lower"] as const).map((k) => (
                <button key={k} onClick={() => go(k)}>
                  {k === "higher" ? "Higher" : k === "lower" ? "Lower" : "Flat"} · {fmtN(a[k].n)}
                </button>
              ))}
            </div>
          )}
          {selected && selected !== current?.d.id && (subset !== "public" || status !== undefined) && (
            <p role="status">The saved financing is outside this list.</p>
          )}
          {rows.slice(start, start + 6).map(({ d, flags, comparison }) => (
            <button
              ref={current?.d.id === d.id ? selectedButton : null}
              className={s.deal}
              key={d.id}
              aria-pressed={current?.d.id === d.id}
              onClick={() => {
                choose(d.id);
                if (window.innerWidth <= 850)
                  requestAnimationFrame(() => document.getElementById("round-readout")?.focus());
              }}
            >
              <span>
                <b>{d.company}</b>
                <small>
                  {fmtDate(d.date)} · {d.series || d.type}
                </small>
              </span>
              <span>
                <b>{d.est ? "Est. " : ""}{fmtCap(d.size)}</b>
                <small>
                  {subset === "repriced" && comparison
                    ? comparison.multiple.toFixed(2) + "×"
                    : flags.mismatch
                      ? "Valuation Gap"
                      : flags.public
                        ? "Public Match"
                        : flags.estimated
                          ? "Estimate"
                          : "Recorded"}
                </small>
              </span>
            </button>
          ))}
          <div className={s.links}>
            {rows.length > 6 && (
              <div className={s.pagination}>
                <button
                  aria-label="Previous Six Financings"
                  disabled={!start}
                  onClick={() => choose(rows[start - 6].d.id)}
                >
                  <Icon name="left" />
                </button>
                <small>
                  {fmtN(start + 1)}–{fmtN(Math.min(rows.length, start + 6))} of {fmtN(rows.length)}
                </small>
                <button
                  aria-label="Next Six Financings"
                  disabled={start + 6 >= rows.length}
                  onClick={() => choose(rows[start + 6].d.id)}
                >
                  <Icon name="right" />
                </button>
              </div>
            )}
            <button className="txt" onClick={() => go(subset)}>
              Open Queue <Icon name="arrow" />
            </button>
          </div>
        </div>
        <div
          className={s.read}
          id="round-readout"
          tabIndex={-1}
          aria-label="Selected Financing"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              selectedButton.current?.focus();
            }
            if (e.target !== e.currentTarget) return;
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              move(e.key === "ArrowLeft" ? -1 : 1);
            }
          }}
          role="region"
        >
          {current && (
            <div className={s.stepping}>
              <small aria-live="polite">
                {fmtN(position + 1)} of {fmtN(rows.length)} · {current.d.company}
              </small>
              <button aria-label="Previous Financing" disabled={position <= 0} onClick={() => move(-1)}>
                <Icon name="left" />
              </button>
              <button
                aria-label="Next Financing"
                disabled={position + 1 >= rows.length}
                onClick={() => move(1)}
              >
                <Icon name="right" />
              </button>
            </div>
          )}
          {current ? (
            <div key={current.d.id}>
              <div className={s.title}>
                <button
                  className={s.company}
                  onClick={() => p.inspect({ kind: "company", id: companyKey(current.d) })}
                >
                  {current.d.company} <Icon name="arrow" />
                </button>
                <strong>{fmtCap(current.d.size)}</strong>
              </div>
              <p>
                {fmtDate(current.d.date)} · {current.d.series || current.d.type} ·{" "}
                {data.meta.leaves[current.d.leaf].name}
              </p>
              <Readout row={current} status={status} />
              {current.sources.length > 0 && (
                <>
                  <Sources row={current} />
                  <button
                    className="txt"
                    onClick={() =>
                      set({
                        v: "explore",
                        chart: "research",
                        issuer: current.sources[0].issuer,
                        backer: null,
                      })
                    }
                  >
                    Issuer History <Icon name="arrow" />
                  </button>
                </>
              )}
              <div className={s.links}>
                <button
                  className="txt"
                  onClick={() =>
                    set({ v: "deals", deal: current.d.id, theme: null, desk: null, origin: "explore" })
                  }
                >
                  Open Company <Icon name="arrow" />
                </button>
                <button className="txt" onClick={() => selectedButton.current?.focus()}>
                  Back to List
                </button>
              </div>
            </div>
          ) : (
            <p>{subset === "public" && !status ? filingStatus(status) : "No records meet this filter."}</p>
          )}
        </div>
      </section>
      <p>{filingStatus(status)} · Candidate links require review. Queue totals can overlap.</p>
    </>
  );
}

export function MarketReview(p: Props) {
  const { data, st, l, set } = p;
  if (!data.deals) return <RowStatus data={data} l={l} />;
  return (
    <div className={s.page}>
      {st.lens !== "all" && <Scenario {...p} />}
      <div className={s.split}>
        <Drivers {...p} />
        {l.below ? <RowStatus data={data} l={l} /> : <Investors p={p} />}
      </div>
      {!l.below && <Rounds key={JSON.stringify([st.f, st.lens])} {...p} />}
      <div className={s.links}>
        <button className="txt" onClick={() => set({ v: "explore", chart: "research" })}>
          Financing Research <Icon name="arrow" />
        </button>
        <button
          className="txt"
          onClick={() => set({ v: "explore", chart: "evidence", queue: null, proof: null, gapOrder: null })}
        >
          Round Evidence <Icon name="arrow" />
        </button>
        <button className="txt" onClick={() => set({v:"explore",chart:"coverage"})}>
          Data Coverage <Icon name="arrow" />
        </button>
        <button className="txt" onClick={() => set({v:"explore",chart:"context"})}>
          Market Context <Icon name="arrow" />
        </button>
      </div>
    </div>
  );
}

const options = (entries: string[]) => Object.fromEntries(entries.map((x) => [x, x]));
const issuers = Object.keys(products).sort();
export function FinancingResearch({ st, set }: Props) {
  const issuer = st.issuer,
    backer = st.backer;
  const only = st.breakdowns;
  const matches = announcements.filter(
    (a) => (!issuer || a.issuer === issuer) && (!backer || roles(a).some((r) => r.name === backer)),
  );
  const list = matches.filter((a) => !only || disclosureFor(a)).sort((a, b) => b.date.localeCompare(a.date));
  const structures = matches.filter(disclosureFor).length;
  const past = issuer && !backer ? milestones.filter((x) => x.issuer === issuer) : [];
  const reset = () => {
    set({ breakdowns: null, issuer: null, backer: null });
  };
  if ((issuer && !issuers.includes(issuer)) || (backer && !publicInvestors.includes(backer)))
    return (
      <p role="alert">
        Unknown public source. <button onClick={reset}>Reset</button>
      </p>
    );
  return (
    <section className={s.page}>
      <div className={s.shelf}>
        <div>
          <span>{issuer ? products[issuer] : backer ? "Investor and Lender Roles" : "Issuer Library"}</span>
          <h2>{issuer || backer || "Financing Structure"}</h2>
          <span>
            {matches.length} {matches.length === 1 ? "statement" : "statements"} · {structures}{" "}
            {structures === 1 ? "breakdown" : "breakdowns"}
            {!issuer && " · " + new Set(matches.map((a) => a.issuer)).size + " issuers"}
          </span>
        </div>
        <div className={s.shelfTools}>
          <Picker
            label="Research Issuer"
            value={issuer || "all"}
            choices={{ all: "All Issuers", ...options(issuers) }}
            onChange={(v) => {
              set({ breakdowns: null, issuer: v === "all" ? null : v, backer: null });
            }}
          />
          <Picker
            label="Research Investor"
            value={backer || "all"}
            choices={{ all: "All Investors", ...options(publicInvestors) }}
            onChange={(v) => {
              set({ breakdowns: null, issuer: null, backer: v === "all" ? null : v });
            }}
          />
        </div>
      </div>
      <div className={s.title}>
        <button aria-pressed={only} className={s.toggle} onClick={() => set({ breakdowns: only ? null : 1 })}>
          Breakdowns Only
        </button>
        <button className="txt" onClick={reset}>
          Reset
        </button>
        <button
          className="txt"
          disabled={!list.length}
          onClick={() =>
            download(
              [
                [
                  "Issuer",
                  "Date",
                  "Statement",
                  "Currency",
                  "Amount (M)",
                  "Qualifier",
                  "Investor Component",
                  "Public Roles",
                  "Disclosed Amounts (M)",
                  "Scope",
                  "Source",
                  "Checked",
                ],
                ...list.map((a) => [
                  a.issuer,
                  a.date,
                  a.label,
                  a.currency ?? "USD",
                  a.amount,
                  a.qualifier,
                  a.component ? "Yes" : "No",
                  roles(a)
                    .map((x) => x.reported + " · " + x.role)
                    .join(" | "),
                  disclosureFor(a)
                    ?.lines.map(([label, n]) => label + " = " + (n ?? "Undisclosed"))
                    .join(" | ") ?? null,
                  a.note,
                  a.url,
                  a.accessed,
                ]),
              ],
              "Atlas-Public-Sources",
            )
          }
        >
          Export Statements <Icon name="export" />
        </button>
      </div>
      <p>
        Independent of market filters and totals. Statements may overlap. Named roles are selective. Choose an
        issuer or investor to follow their history.
      </p>
      {!only &&
        past.map((e) => (
          <div key={e.url} className={s.event}>
            <b>
              {fmtDate(e.date)} · {e.event}
            </b>
            <p>{e.note}</p>
            <a href={e.url} target="_blank" rel="noopener noreferrer">
              Company History <Icon name="arrow" />
            </a>
          </div>
        ))}
      {list.length === 0 && (
        <p role="status">
          No breakdowns for this selection.{" "}
          <button className="txt" onClick={reset}>
            View All
          </button>
        </p>
      )}
      {list.map((a) => (
        <div key={a.url} className={s.statement}>
          <div>
            <small>{fmtDate(a.date)}</small>
            <button
              className={s.company}
              onClick={() => {
                set({ v: "explore", chart: "research", breakdowns: null, issuer: a.issuer, backer: null });
              }}
            >
              {a.issuer} <Icon name="arrow" />
            </button>
            <p>
              {a.label} · {products[a.issuer]}
            </p>
          </div>
          <div>
            <strong>{stated(a)}</strong>
            <small>{a.component ? "Investor Amount" : "Reported Amount"}</small>
          </div>
          <div>
            <Structure source={a} />
            {roles(a).map((r) => (
              <button
                className={s.pill}
                key={r.name}
                aria-pressed={backer === r.name}
                onClick={() => {
                  set({ v: "explore", chart: "research", breakdowns: null, issuer: null, backer: r.name });
                }}
              >
                {r.reported} · {r.role}
              </button>
            ))}
            <div>
              <a href={a.url} target="_blank" rel="noreferrer noopener">
                {new URL(a.url).hostname} <Icon name="arrow" />
              </a>{" "}
              <small>Checked {fmtDate(a.accessed)}</small>
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}
