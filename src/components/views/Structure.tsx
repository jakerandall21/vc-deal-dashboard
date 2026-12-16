import { useMemo, useState } from "react";
import { share, Icon, Change, RowStatus, download, type Props } from "../Atlas";
import { CopyView } from "../CopyView";
import { structure, acceleration } from "@/lib/structure";
import { indexHistory } from "@/lib/evidence";
import { companies } from "@/lib/research";
import { sum, minus, prior, totalRows } from "@/lib/ledger";
import { fmtCap, fmtN, fmtDate } from "@/lib/format";
import { rangeText, scoped } from "./util";
import s from "./Structure.module.css";

type Book = ReturnType<typeof structure>;
function leaders(l: Props["l"]) {
  const list = companies(l.rows.filter((d) => d.companyId)).slice(0, 3);
  const total = sum(list.map((x) => x.total));
  return { list, total };
}
export function Spotlight({ p }: { p: Props }) {
  const { list, total } = useMemo(() => leaders(p.l), [p.l]);
  const [id, focus] = useState("");
  if (!list.length || p.blocked) return null;
  const selected = list.find((x) => x.id === id);
  const active = selected?.total ?? total,
    market = p.l.cur.total;
  const other = minus(market, total);
  const rest = minus(market, active);
  const old =
    p.previous &&
    totalRows(
      p.previous.rows.filter((d) =>
        list.some((x) => x.id === "company/" + d.companyId && (!selected || selected.id === x.id)),
      ),
    );
  const base = p.previous && old ? minus(p.previous.cur.total, old) : null;
  const title = "Top " + list.length + (list.length === 1 ? " Company" : " Companies");
  const existing = p.st.f.omit ?? [];
  const keys = [...existing, ...(selected ? [selected.id] : list.map((x) => x.id))];
  return (
    <section
      className={s.spot}
      aria-label="Capital Concentration"
      data-chart="Capital Concentration"
      data-scope="Recorded Company Capital / Selected Market"
    >
      <div className={s.story}>
        <div className={s.spotHead}>
          {p.st.chart === "structure" && p.st.view === "explore" ? (
            <button onClick={() => p.explain()}>
              Capital Concentration <Icon name="info" />
            </button>
          ) : (
            <button onClick={() => p.set({ v: "explore", chart: "structure" })}>
              Capital Concentration <Icon name="arrow" />
            </button>
          )}
          <span>$100M+ Records · Share of Market</span>
        </div>
        <div className={s.stack} aria-hidden>
          {[...list.map((x) => x.total), other].map((x, i) => (
            <i
              key={i}
              data-muted={(!!selected && list[i] !== selected) || undefined}
              style={{ width: (100 * x.cap) / market.cap + "%" }}
            />
          ))}
        </div>
        <div className={s.names}>
          {list.map((x) => (
            <button
              key={x.id}
              title={x.latest.company}
              aria-pressed={x === selected}
              onClick={() => focus(x === selected ? "" : x.id)}
            >
              <i />
              <span>{x.latest.company}</span>
              <b>{share(x.total.cap, market.cap)}</b>
            </button>
          ))}
        </div>
      </div>
      <div className={s.result} aria-live="polite">
        <span>Without $100M+ Rounds · {selected?.latest.company ?? title}</span>
        <div>
          <strong>{fmtCap(rest.cap)}</strong>
          {base && <Change value={rest.cap} old={base.cap} />}
        </div>
        {p.st.lens === "all" || p.st.lens === "custom" ? (
          <button
            disabled={keys.length > 50}
            onClick={() => p.set({ ex: "custom", omit: JSON.stringify(keys.sort()) })}
          >
            Apply to Dashboard <Icon name="arrow" />
          </button>
        ) : (
          <small>After {fmtCap(active.cap)} Further Exclusions</small>
        )}
      </div>
    </section>
  );
}

const sections = {
  issuers: "Companies",
  returning: "Repeat Financing",
  pricing: "Valuations",
  investors: "Investors",
  size: "Round Size",
} as const;
type Section = keyof typeof sections;
const times = (v: number) => v.toFixed(2) + "×";
const days = (v: number) => v.toLocaleString("en-US") + " days";
type Stat = {
  id: Section;
  name: string;
  hint: string;
  value: (b: Book) => number | null;
  fmt: (n: number) => string;
  sample: (b: Book) => number;
};
const stats: Stat[] = [
  {
    id: "issuers",
    name: "Concentration Index",
    hint: "Sum of squared company shares of identified recorded capital × 10,000. One issuer scores 10,000.",
    value: (b) => b.hhi,
    fmt: (n) => fmtN(Math.round(n)),
    sample: (b) => b.leaders.length,
  },
  {
    id: "returning",
    name: "Median Time Between Rounds",
    hint: "Days since the preceding observed $100M+ date. Same-day current rounds are omitted.",
    value: (b) => b.pace?.median ?? null,
    fmt: days,
    sample: (b) => b.gaps.length,
  },
  {
    id: "pricing",
    name: "Median Valuation Step-Up",
    hint: "Current pre-money ÷ preceding observed post-money. Requires positive values and unambiguous dates.",
    value: (b) => b.multiple?.median ?? null,
    fmt: times,
    sample: (b) => b.pricing.length,
  },
  {
    id: "investors",
    name: "Active Investors",
    hint: "Distinct reported names including leads. Some investor lists are incomplete.",
    value: (b) => b.investors.length || null,
    fmt: fmtN,
    sample: (b) => b.investors.length,
  },
  {
    id: "size",
    name: "Median Round Size",
    hint: "Reported size of included $100M+ rounds, including estimates. Exported in USD millions.",
    value: (b) => b.size?.median ?? null,
    fmt: fmtCap,
    sample: (b) => b.size?.n ?? 0,
  },
];
export function Structure({ p }: { p: Props }) {
  const { data, l, st, previous } = p;
  const history = data.history ?? data.deals;
  const index = useMemo(() => indexHistory(history ?? []), [history]);
  const result = useMemo(() => {
    try {
      return { now: structure(l, index), old: previous ? structure(previous, index) : null };
    } catch {
      return null;
    }
  }, [l, index, previous]);
  if (!data.deals || l.below) return <RowStatus data={data} l={l} />;
  if (!result) return <p role="alert">Market structure withheld. Review reconciliation in Methods.</p>;
  const { now, old } = result;
  const cut = prior(st.f);
  const selected = stats.find((x) => st.stat === x.id) ?? stats[0];
  const format = (b: Book, def: Stat) => {
    const n = def.value(b);
    return n === null ? "—" : def.fmt(n);
  };
  const market = l.cur.total;
  const layers = [
    ["Newly Observed Companies", now.totals.first, now.first],
    ["Returning Companies", now.totals.repeat, now.repeat],
    ["Company ID Unavailable", now.totals.other, null],
    ["Outside Recorded Rounds", now.residual, null],
  ] as const;
  function exportBook() {
    download(
      scoped(
        [
          ["Metric", "Current", "Current Sample", "Comparison", "Comparison Sample", "Definition"],
          ...stats.map((x) => [
            x.id === "size" ? x.name + " ($M)" : x.name,
            x.value(now),
            x.sample(now),
            old ? x.value(old) : null,
            old ? x.sample(old) : null,
            x.hint,
          ]),
        ],
        p,
      ),
      "market-structure",
    );
  }
  return (
    <div className={s.report}>
      <div className={s.heading}>
        <span>
          {rangeText(data.meta, st.f)}
          {cut ? " vs. " + rangeText(data.meta, cut) : ""}
        </span>
        <CopyView p={p} />
        <button className="txt" onClick={exportBook}>
          <Icon name="export" />
          Export Metrics
        </button>
      </div>
      <Spotlight p={p} key={JSON.stringify([st.lens, st.f])} />
      <section
        className={s.statistics}
        aria-label="Recorded Market Metrics"
        data-chart="Market Structure"
        data-scope="Recorded $100M+ Rounds"
      >
        <div className={s.heading}>
          <h2>Recorded Rounds</h2>
          <button className="txt" onClick={() => p.explain()}>
            {fmtCap(l.recorded.cap)} · {share(l.recorded.cap, market.cap)} of Market <Icon name="right" />
          </button>
        </div>
        <div className={s.matrix}>
          {stats.map((x) => (
            <button key={x.id} aria-pressed={x === selected} onClick={() => p.set({ stat: x.id })}>
              <span>{x.name}</span>
              <b>{format(now, x)}</b>
              <small>
                {old ? "vs. " + format(old, x) + " · " : ""}n = {fmtN(x.sample(now))}
              </small>
            </button>
          ))}
        </div>
        <p>
          {selected.hint}
          {old ? " Comparison sample · " + fmtN(selected.sample(old)) + "." : ""}
        </p>
      </section>
      <Breakdown key={JSON.stringify([st.f, st.lens, selected.id])} p={p} now={now} id={selected.id} />
      <section>
        <h2>New vs. Returning Companies</h2>
        <p>
          Each company’s first included $100M+ round determines its group. All its selected rounds count
          toward that group, including same-day and follow-on financings. Earlier $100M+ rounds anywhere
          since {data.meta.months[0]} count as prior history, even if excluded.
        </p>
        <div className="wrap" tabIndex={0} role="region" aria-label="Capital by Company History">
          <table>
            <thead>
              <tr>
                <th>History</th>
                <th>Companies</th>
                <th>Deals</th>
                <th>Capital</th>
                <th>Market Share</th>
              </tr>
            </thead>
            <tbody>
              {layers.map(([name, v, n]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{n == null ? "—" : fmtN(n)}</td>
                  <td>{fmtN(v.n)}</td>
                  <td>{fmtCap(v.cap)}</td>
                  <td>{share(v.cap, market.cap)}</td>
                </tr>
              ))}
              <tr className="selected-total">
                <th scope="row">Selected Market</th>
                <td>—</td>
                <td>{fmtN(market.n)}</td>
                <td>{fmtCap(market.cap)}</td>
                <td>{share(market.cap, market.cap)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <Acceleration p={p} />
      <div className={s.heading}>
        <button className="txt" onClick={() => p.set({ chart: "momentum", detail: "leaves" })}>
          Industry Momentum <Icon name="arrow" />
        </button>
        <button
          className="txt"
          onClick={() =>
            p.set({
              chart: "monitor",
              from: data.meta.months[st.f.to],
              to: data.meta.months[st.f.to],
              compare: null,
            })
          }
        >
          Snapshot Revisions <Icon name="arrow" />
        </button>
      </div>
    </div>
  );
}
function Breakdown({ p, now, id }: { p: Props; now: Book; id: Section }) {
  const [limit, more] = useState(10);
  const { l } = p;
  const firms = id === "issuers",
    investors = id === "investors",
    pace = id === "returning",
    price = id === "pricing";
  const q = pace ? now.pace : price ? now.multiple : id === "size" ? now.size : null;
  const fmt = pace ? days : price ? times : fmtCap;
  const rows = firms
    ? now.leaders.map((x) => ({
        name: x.latest.company,
        detail: fmtN(x.total.n) + " rounds",
        amount: x.total.cap,
        id: x.id,
      }))
    : investors
      ? now.investors.map((x) => ({
          name: x.name,
          detail: fmtN(x.rounds.length) + " rounds",
          amount: x.breadth,
          id: x.name,
        }))
      : pace
        ? now.gaps.map((x) => ({
            name: x.d.company,
            detail: fmtDate(x.date) + " → " + fmtDate(x.d.date),
            amount: x.days,
            id: x.d.id,
          }))
        : price
          ? now.pricing.map((x) => ({
              name: x.d.company,
              detail: fmtDate(x.date) + " → " + fmtDate(x.d.date),
              amount: x.multiple,
              id: x.d.id,
            }))
          : l.rows.map((d) => ({ name: d.company, detail: fmtDate(d.date), amount: d.size, id: d.id }));
  rows.sort((a, b) => b.amount - a.amount);
  const max = rows[0]?.amount || 1;
  function visit(key: string) {
    if (firms || investors) p.inspect({ kind: investors ? "investor" : "company", id: key });
    else p.set({ v: "deals", deal: key, origin: "explore", theme: null, seg: null });
  }
  return (
    <section>
      <div className={s.heading}>
        <h2>{sections[id]}</h2>
        <span>
          {firms
            ? fmtCap(now.known.cap) + " with Company IDs"
            : investors
              ? "Distinct Identified Companies per Investor"
              : "Recorded $100M+ Only"}
        </span>
        {firms && (
          <button className="txt" onClick={() => p.model()}>
            Model Scenario <Icon name="arrow" />
          </button>
        )}
      </div>
      {q && (
        <div className={s.quartiles}>
          {[q.lower, q.median, q.upper].map((v, i) => (
            <span key={i}>
              {["25th", "Median", "75th"][i]} <b>{fmt(v)}</b>
            </span>
          ))}
        </div>
      )}
      {!rows.length && <p>No eligible observations in this selection.</p>}
      {rows.slice(0, limit).map((row) => (
        <div key={row.id} className={s.detail}>
          <button onClick={() => visit(row.id)}>
            <span>
              {row.name}
              <small>{row.detail}</small>
            </span>
            <i>
              <b style={{ width: (100 * row.amount) / max + "%" }} />
            </i>
            <strong>{investors ? fmtN(row.amount) : fmt(row.amount)}</strong>
          </button>
          {firms && (
            <button className="txt" aria-label={"Exclude " + row.name} onClick={() => p.model(row.id)}>
              Exclude
            </button>
          )}
        </div>
      ))}
      {rows.length > limit && (
        <button className="txt" onClick={() => more(limit + 20)}>
          Show More <Icon name="down" />
        </button>
      )}
    </section>
  );
}

function Acceleration({ p }: { p: Props }) {
  const { data, st, gaps } = p;
  const result = useMemo(() => acceleration(data, st.f, st.lens, gaps), [data, st.f, st.lens, gaps]);
  if (!result)
    return (
      <section>
        <h2>Industry Acceleration</h2>
        <p>
          Requires three comparable windows with a verified industry split. Choose a broader market or shorter
          period.
        </p>
      </section>
    );
  const fmt = (x: number | null, suffix = "%") =>
    x === null ? "—" : (x > 0 ? "+" : "") + (100 * x).toFixed(1) + suffix;
  return (
    <section>
      <h2>Industry Acceleration</h2>
      <p>
        {result.cuts.map((c) => rangeText(data.meta, c)).join(" → ")} · Change in capital growth, in
        percentage points. No growth rate is shown against zero.
      </p>
      <div className="wrap" role="region" aria-label="Industry Acceleration" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th>Industry</th>
              <th>First</th>
              <th>Prior</th>
              <th>Current</th>
              <th>Prior Growth</th>
              <th>Growth</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((x) => (
              <tr key={x.id}>
                <th scope="row">
                  <button
                    className="txt"
                    onClick={() => p.set({ v: "industries", ...(st.f.branch ? { l: x.id } : { b: x.id }) })}
                  >
                    {x.name}
                  </button>
                </th>
                <td>{fmtCap(x.a.cap)}</td>
                <td>{fmtCap(x.b.cap)}</td>
                <td>{fmtCap(x.now.cap)}</td>
                <td>{fmt(x.earlier)}</td>
                <td>{fmt(x.latest)}</td>
                <td>{fmt(x.change, " pp")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
