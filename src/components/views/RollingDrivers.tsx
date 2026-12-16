import { useMemo } from "react";
import { type Props, Icon, share, download } from "../Atlas";
import { type WindowPoint, type Slice, type Series, attribution, companyChanges } from "@/lib/rolling";
import { type CapitalIndex, quality, type CapitalRow } from "@/lib/capital";
import { fmtCap, fmtN, fmtDate } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import { minus, sum, totalRows } from "@/lib/ledger";
import { scoped } from "./util";
import { Structure } from "./PublicResearch";
import s from "./Rolling.module.css";

type Move = Series["moves"][number];
type Choice = { key: string; label: string; slice: Slice; window: WindowPoint; start: number; end: number };
function options(point: WindowPoint, old: WindowPoint | null | undefined, move: Move) {
  const items: Choice[] = [];
  const add = (
    key: string,
    label: string,
    window: WindowPoint,
    slice: Slice = window,
    start = window.from,
    end = window.to,
  ) => items.push({ key, label, slice, window, start, end });
  add("current", "Window", point);
  if (old) add("prior", "Comparison", old);
  if (move) {
    add("in", "Rolling In", point, move.incoming, point.to, point.to);
    add("out", "Rolling Out", move.before, move.outgoing, move.before.from, move.before.from);
    if (move.restored.length)
      add(
        "restored",
        "Restored",
        point,
        { rows: move.restored, total: totalRows(move.restored) },
        point.from,
        point.to - 1,
      );
    if (move.removed.length)
      add(
        "removed",
        "Newly Excluded",
        move.before,
        { rows: move.removed, total: totalRows(move.removed) },
        point.from,
        point.to - 1,
      );
  }
  return items;
}

function Detail({ p, row, window: w }: { p: Props; row: CapitalRow; window: WindowPoint }) {
  const { d } = row,
    { months } = p.data.meta;
  const selected = w.from === p.st.f.from && w.to === p.st.f.to;
  return (
    <div className={s.proof}>
      <b>
        {d.series || d.type} · {fmtDate(d.date)}
      </b>
      <p>
        {d.est ? "PitchBook marks the deal size as estimated." : "No size estimate flag."}{" "}
        {row.debtText.length > 0 &&
          "Debt references in the synopsis are review leads. " + row.debtText.join(" · ") + "."}
      </p>
      {d.synopsis && (
        <details>
          <summary>PitchBook Synopsis</summary>
          <p>{d.synopsis}</p>
        </details>
      )}
      {row.sources.map((source) => (
        <div className={s.issuer} key={source.url}>
          <a href={source.url} target="_blank" rel="noreferrer">
            {source.issuer} · {source.label} · {fmtDate(source.date)} ↗
          </a>
          <Structure source={source} />
        </div>
      ))}
      {!row.sources.length && <p>No matching whole-round issuer statement in the local library.</p>}
      <button
        className="txt"
        onClick={() =>
          p.set({
            v: "deals",
            deal: d.id,
            theme: null,
            seg: null,
            origin: "explore",
            returnView: location.search.slice(1),
            ...(!selected ? { from: months[w.from], to: months[w.to], compare: null } : {}),
          })
        }
      >
        {selected ? "Open Company" : "Open Company in " + monthLabel(months[w.to]) + " Window"}{" "}
        <Icon name="arrow" />
      </button>
    </div>
  );
}

export function Drivers({
  p,
  point,
  move,
  old,
  verified,
  index,
}: {
  p: Props;
  index: CapitalIndex;
  point: WindowPoint;
  move: Move;
  old?: WindowPoint | null;
  verified: boolean;
}) {
  const choices = options(point, old, move);
  const key = p.st.flow;
  const active = choices.find((x) => x.key === key) ?? choices[0];

  const { months } = p.data.meta;
  const date = (i: number) => monthLabel(months[i]);
  const scope =
    active.start === active.end ? date(active.start) : date(active.start) + " – " + date(active.end);
  const diff = old && minus(point.total, old.total).cap;
  const big = old && minus(point.mega, old.mega).cap;
  const known = verified && !point.gap.n && !old?.gap.n;
  return (
    <section id="round-attribution" tabIndex={-1} className={s.drivers} aria-label="Round Attribution">
      <div className={s.toolbar}>
        <h2>Capital Attribution</h2>
        <div className="tabs" role="group" aria-label="Attribution Period">
          {choices.map((x) => (
            <button
              key={x.key}
              aria-pressed={x.key === active.key}
              onClick={() => p.set({ flow: x.key === "current" ? null : x.key })}
            >
              {x.label}
            </button>
          ))}
        </div>
      </div>
      {key !== active.key && (
        <p role="status">That comparison is unavailable here. Showing the inspected window.</p>
      )}
      {active.key === "current" && known && old && diff != null && big != null && (
        <p className={s.contribution}>
          $1B+ rounds contributed{" "}
          <b>
            {big > 0 ? "+" : ""}
            {fmtCap(big)}
          </b>{" "}
          to the{" "}
          <b>
            {diff > 0 ? "+" : ""}
            {fmtCap(diff)}
          </b>{" "}
          change in capital vs. {date(old.from)}
          {old.from !== old.to ? " – " + date(old.to) : ""}
          {diff !== 0 && big / diff > 0 ? " (" + share(Math.abs(big), Math.abs(diff)) + ")" : ""}.
        </p>
      )}
      {["removed", "restored"].includes(active.key) && (
        <p>These rounds stayed in both windows and changed inclusion when the global rankings shifted.</p>
      )}
      {active.key === "current" && old && (point.rows.length > 0 || old.rows.length > 0) && (
        <Companies now={point} before={old} p={p} index={index} />
      )}
      <RoundList key={active.key} p={p} scope={scope} active={active} index={index} verified={verified} />
    </section>
  );
}
function RoundList({
  p,
  scope,
  active,
  index,
  verified,
}: {
  p: Props;
  scope: string;
  active: Choice;
  index: CapitalIndex;
  verified: boolean;
}) {
  const { slice, window: w } = active;
  const flag = (["mega", "estimate", "debt", "commitment"] as const).find((x) => x === p.st.quality) ?? "all";
  const count = p.st.depth;
  const more = (depth: number) => p.set({ depth }, true);
  const selected = p.st.driver,
    expand = (driver: string) => p.set({ driver }, true);
  const { groups, records, marked, unmarked } = useMemo(() => quality(slice.rows, index), [slice, index]);
  const { top, others, remainder } = attribution(slice);
  const filtered = records.filter(
    (r) => flag === "all" || (flag === "mega" ? r.d.size >= 1000 : r.signals[flag]),
  );
  const amount = totalRows(filtered.map((r) => r.d));
  const chooseFlag = (x: typeof flag) => {
    p.set({ quality: flag === x || x === "all" ? null : x, depth: null, driver: null });
  };
  const label = flag === "mega" ? "$1B+ Rounds" : groups.find((g) => g.key === flag)?.label;
  const remainderName = verified && !w.gap.n ? "Under $100M" : "Outside Mapped Records";
  function csv() {
    download(
      scoped(
        [
          [
            "Attribution",
            "Attribution Dates",
            "Window End",
            "Filter",
            "Company",
            "Date",
            "Size ($M)",
            "Share of Attribution Capital (%)",
            "Estimated",
            "Review Signals",
            "Debt References",
            "Issuer Sources",
            "Deal ID",
          ],
          ...filtered.map(({ d, labels, sources, debtText }) => [
            active.label,
            scope,
            p.data.meta.months[w.to],
            label ?? "All Records",
            d.company,
            d.date,
            d.size,
            slice.total.cap ? (100 * d.size) / slice.total.cap : null,
            d.est ? "yes" : "no",
            labels.join(" · "),
            debtText.join(" · "),
            sources.map((a) => a.url).join(" "),
            d.id,
          ]),
        ],
        p,
      ),
      "round-attribution-" + active.key,
    );
  }
  return (
    <>
      <div className={s.scopeLine} role="status">
        <b>{scope}</b>
        <span>
          {fmtCap(slice.total.cap)} · {fmtN(slice.total.n)} deals
        </span>
        {p.data.meta.months[active.end] >= p.data.meta.preliminaryFrom && <span>Preliminary</span>}
      </div>
      {!records.length ? (
        <p>{slice.total.n ? "Only aggregates are available here." : "No deals in this selection."}</p>
      ) : (
        <div className={s.detailGrid}>
          <div className={s.list}>
            <div className={s.listTitle}>
              <h3>{label || "Largest Rounds"}</h3>
              <div>
                <button className="txt" aria-pressed={flag === "mega"} onClick={() => chooseFlag("mega")}>
                  {flag === "mega" ? "All Sizes" : "$1B+ Only"}
                </button>
                <button
                  className="txt"
                  aria-label="Export Attribution"
                  title="Export Matching Rounds"
                  disabled={!filtered.length}
                  onClick={csv}
                >
                  <Icon name="export" />
                </button>
              </div>
            </div>
            {flag !== "all" ? (
              <div className={s.filterStatus}>
                <span>
                  {fmtN(amount.n)} rounds · {fmtCap(amount.cap)} · {share(amount.cap, slice.total.cap)} of
                  capital
                </span>
                <button className="txt" onClick={() => chooseFlag("all")}>
                  Clear
                </button>
              </div>
            ) : (
              <p>
                Top {fmtN(top.n)} · {fmtCap(top.cap)} · {share(top.cap, slice.total.cap)} of capital
              </p>
            )}
            {filtered.slice(0, count).map((row) => {
              const { d, labels } = row;
              return (
                <div key={d.id}>
                  <button
                    className={s.deal}
                    aria-expanded={selected === d.id}
                    onClick={() => expand(selected === d.id ? "" : d.id)}
                  >
                    <span>
                      <b>{d.company}</b>
                      <small>
                        {fmtDate(d.date)}
                        {labels.length ? " · " + labels.join(" · ") : ""}
                      </small>
                    </span>
                    <span>
                      <b>
                        {d.est ? "Est. " : ""}
                        {fmtCap(d.size)}
                      </b>
                      <small>{share(d.size, slice.total.cap)}</small>
                    </span>
                    <Icon name="down" />
                  </button>
                  {selected === d.id && <Detail row={row} p={p} window={w} />}
                </div>
              );
            })}
            {filtered.length > count && (
              <button className="txt" onClick={() => more(count + 20)}>
                Show {Math.min(filtered.length - count, 20)} More <Icon name="down" />
              </button>
            )}
            {!filtered.length && <p>No recorded rounds match this filter.</p>}
            {flag === "all" && (
              <div className={s.tail}>
                <span>
                  Outside Top {top.n} · Other $100M+ <b>{fmtCap(others.cap)}</b>
                </span>
                <span>
                  {remainderName} <b>{fmtCap(remainder.cap)}</b>
                </span>
              </div>
            )}
          </div>
          <div className={s.quality}>
            <h3>Capital Quality</h3>
            <p>
              {fmtN(marked.n)} of {fmtN(records.length)} recorded rounds carry a signal. Select one to review
              its evidence.
            </p>
            {groups.map((g) => (
              <button
                className={s.signal}
                key={g.key}
                aria-pressed={flag === g.key}
                onClick={() => chooseFlag(g.key)}
                disabled={!g.total.n}
              >
                <span>
                  {g.label}
                  <small>
                    {fmtN(g.total.n)} {g.total.n === 1 ? "round" : "rounds"}
                  </small>
                </span>
                <b>{fmtCap(g.total.cap)}</b>
                <Icon name="right" />
              </button>
            ))}
            <div className={s.tail}>
              <span>
                Any Signal <b>{fmtCap(marked.cap)}</b>
              </span>
              <span>
                No Signal <b>{fmtCap(unmarked.cap)}</b>
              </span>
            </div>
            <p>
              Amounts cover whole rounds. Signals can overlap. A commitment or debt reference does not
              establish cash paid. Estimates follow the PitchBook size flag.
            </p>
            <details>
              <summary>Evidence and Coverage</summary>
              <p>
                Atlas checks $100M+ records for financing terms in deal synopses and matching issuer
                disclosures. Only whole-round USD statements matching the size within $10,000 are linked here.
                Earlier commitments and credit facilities never add to the total. Missing evidence does not
                establish an all-equity round.
              </p>
            </details>
          </div>
        </div>
      )}
    </>
  );
}

function Companies({
  now,
  before,
  p,
  index,
}: {
  now: WindowPoint;
  before: WindowPoint;
  p: Props;
  index: CapitalIndex;
}) {
  const shown = p.st.issuers,
    show = (on: boolean) => p.set({ issuers: on ? 1 : null, expand: null });
  const focus = p.st.expand,
    select = (expand: string) => p.set({ expand }, true);
  const data = useMemo(() => (shown ? companyChanges(now, before) : null), [now, before, shown]);
  const { months } = p.data.meta;
  const signed = (x: number) => (x > 0 ? "+" : "") + fmtCap(x);
  const label = (point: WindowPoint) =>
    monthLabel(months[point.from]) + (point.from === point.to ? "" : " – " + monthLabel(months[point.to]));
  const list = data?.rows.slice(0, 10) ?? [];
  return (
    <div className={s.companies}>
      <button className="txt" aria-expanded={shown} onClick={() => show(!shown)}>
        Change by Company <Icon name="down" />
      </button>
      {data && (
        <>
          <p>
            {label(now)} vs. {label(before)} · Largest absolute changes in recorded $100M+ capital. Each
            company includes every matching round in each period.
          </p>
          {list.map((row) => (
            <div key={row.id}>
              <button
                className={s.deal}
                aria-expanded={focus === row.id}
                onClick={() => select(focus === row.id ? "" : row.id)}
              >
                <span>
                  <b>{row.name}</b>
                  <small>
                    {fmtCap(row.value.cap)} vs. {fmtCap(row.was.cap)}
                  </small>
                </span>
                <span>
                  <b>{signed(row.delta.cap)}</b>
                  <small>Net Change</small>
                </span>
                <Icon name="down" />
              </button>
              {focus === row.id &&
                [...row.current, ...row.previous].map((d) => (
                  <details key={d.id} className={s.component}>
                    <summary>
                      {fmtDate(d.date)} · {d.est ? "Est. " : ""}
                      {fmtCap(d.size)}
                    </summary>
                    <Detail p={p} row={index.get(d.id)!} window={d.m >= now.from ? now : before} />
                  </details>
                ))}
            </div>
          ))}
          <div className={s.tail}>
            <span>
              Other Recorded Companies <b>{signed(sum(data.rows.slice(10).map((x) => x.delta)).cap)}</b>
            </span>
            <span>
              Outside Recorded Rounds <b>{signed(data.outside.cap)}</b>
            </span>
            <span>
              Total Market Change <b>{signed(data.change.cap)}</b>
            </span>
          </div>
        </>
      )}
    </div>
  );
}
