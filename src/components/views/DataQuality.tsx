import { useMemo, useState, useEffect, useRef } from "react";
import {
  fields,
  fieldKeys,
  coverage,
  coverageGroups,
  enrich,
  registryIndex,
  monthly,
  market,
  secEnd,
  sources,
  type Registry,
  type Field,
} from "@/lib/coverage";
import { archiveUrl } from "@/lib/financing";
import { fmtCap, fmtDate, fmtMeasure, fmtN, fmtPct } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import { sum, equal } from "@/lib/ledger";
import { type Props, download, Icon, RowStatus, Picker } from "../Atlas";
import { load } from "../load";
import { scoped, scopeFields } from "./util";
import s from "./DataQuality.module.css";

type Index = ReturnType<typeof registryIndex>;
let cache: Promise<Index> | undefined;
function useRegistry() {
  const [index, set] = useState<Index | null>();
  useEffect(() => {
    let active = true;
    cache ??= load<Registry>("issuers.json").then((data) => registryIndex(data));
    const request = cache;
    request
      .then((data) => {
        if (active) set(data);
      })
      .catch(() => {
        if (cache === request) cache = undefined;
        if (active) set(null);
      });
    return () => {
      active = false;
    };
  }, []);
  return index;
}
function Link({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
      {children} ↗
    </a>
  );
}
function Switch({ p }: { p: Props }) {
  const context = p.st.chart === "context";
  return (
    <button className="txt" onClick={() => p.set({ chart: context ? "coverage" : "context" })}>
      {context ? "Data Coverage" : "Market Context"}
      <Icon name="arrow" />
    </button>
  );
}
function Sources() {
  return (
    <details className={s.sources}>
      <summary>Sources and Refresh Schedule</summary>
      <div>
        <Link href="https://www.sec.gov/data-research/sec-markets-data/form-d-data-sets">SEC Form D</Link>
        <span>Quarterly · {monthLabel(secEnd)}</span>
        <p>
          {fmtN(sources.issuers)} distinct non-pooled issuer IDs with usable names and cities since 2019. Fund
          counts use original VC fund notices by filing month. One fund can file multiple notices.
        </p>
      </div>
      <div>
        <Link href="https://www.sec.gov/Archives/edgar/full-index/">EDGAR Master Index</Link>
        <span>Quarterly · {monthLabel(secEnd)}</span>
        <p>
          Distinct S-1 and F-1 filing accessions excluding amendments. Includes resales and SPACs. A
          registration does not establish an IPO.
        </p>
      </div>
      <div>
        <Link href="https://home.treasury.gov/resource-center/data-chart-center/interest-rates">
          US Treasury
        </Link>
        <span>Monthly · {monthLabel(sources.ratesThrough)}</span>
        <p>
          Final daily par yields of each month. Each round uses the previous month’s observation. Spread
          equals 10-year less 2-year, expressed in basis points.
        </p>
      </div>
    </details>
  );
}
export function DataCoverage(p: Props) {
  if (!p.data.deals || p.l.below)
    return (
      <>
        <Switch p={p} />
        <RowStatus data={p.data} l={p.l} />
      </>
    );
  if (!p.l.rows.length)
    return (
      <>
        <Switch p={p} />
        <p>No recorded $100M+ rounds in this selection.</p>
      </>
    );
  return <CoverageBook {...p} />;
}
type Row = ReturnType<typeof coverage>["rows"][number];
function explanation(row: Row, field: Field) {
  const { candidate: c, d } = row;
  switch (field) {
    case "registration":
    case "issuer":
      return c ? (
        <>
          <Link href={archiveUrl(c)}>Form D · {fmtDate(c.day)}</Link>
          {field === "registration" && !c.registration && " · No Registration Found"}
          {c.registration && (
            <Link href={archiveUrl(c, c.registration[2])}>
              {c.registration[1]} · {fmtDate(c.registration[0])}
            </Link>
          )}
        </>
      ) : (
        row.issuer
      );
    case "valuation":
      return [d.pre, d.post]
        .map((n, i) => (i ? "Post " : "Pre ") + (n && n > 0 ? fmtCap(n) : "—"))
        .join(" · ");
    case "lead":
      return row.flags.lead ? d.leads : "No Named Lead";
    case "roster":
      return row.capped ? "At Source Cap" : row.flags.roster ? "Below Caps" : "No Names";
    case "tags":
      return row.flags.tags
        ? [d.verticals, d.spaces, d.keywords].filter(Boolean).join(" · ")
        : "No Structured Tags";
    case "domain":
      return row.host ? (row.flags.domain ? row.host : row.host + " · Unresolved") : "No Usable Host";
    case "prior":
      return row.previous ? fmtDate(row.previous) : d.companyId ? "No Earlier Recorded Date" : "No Company ID";
    case "rates":
      return row.rates ? fmtDate(row.rates.date) + " · " + row.rates.spread + " bp" : "Unavailable";
  }
}
function CoverageBook(p: Props) {
  const { l, st, previous, data, set } = p,
    { measure: m } = st.f;
  const registry = useRegistry();
  const detail = useRef<HTMLElement>(null);
  const history = data.history ?? data.deals!;
  const index = useMemo(() => enrich(history, registry ?? undefined), [history, registry]);
  const book = useMemo(() => coverage(l, index), [l, index]);
  const old = useMemo(() => previous && coverage(previous, index), [previous, index]);
  const field = fieldKeys.find((k) => k === st.field) ?? "issuer";
  const selected = book.stats.find((x) => x.field === field)!;
  if (!book.valid || old?.valid === false)
    return <p role="alert">Coverage does not reconcile. Review the release in Methods.</p>;
  const rows = book.rows
    .filter((r) => r.flags[field] === !st.missing)
    .sort((a, b) => b.d.size - a.d.size || b.d.date.localeCompare(a.d.date));
  const total = l.recorded[m],
    partial = selected.unavailable.n > 0;
  function exportCoverage() {
    download(
      scoped(
        [
          [
            "Deal ID",
            "Company ID",
            "Company",
            "Date",
            "Size ($M)",
            "Selection",
            "Status",
            ...fieldKeys.map((k) => fields[k][0]),
            "SEC Candidate Status",
            "Candidate CIK",
            "SEC Name",
            "SEC City",
            "First Matching Form D",
            "Form D URL",
            "First Registration",
            "Form",
            "Registration URL",
            "Host",
            "Roster Cap Risk",
            "Prior Recorded Date",
            "Yield Date",
            "2Y %",
            "10Y %",
            "Spread (bp)",
            "SEC Through",
            "Reference Version",
            "Run ID",
          ],
          ...rows.map(({ d, flags, issuer, candidate: c, host, capped, previous, rates }) => [
            d.id,
            d.companyId,
            d.company,
            d.date,
            d.size,
            fields[field][0],
            st.missing ? "Outside" : "Covered",
            ...fieldKeys.map((k) => (flags[k] === null ? "Unavailable" : flags[k] ? "Yes" : "No")),
            issuer,
            c?.cik ?? "",
            c?.name ?? "",
            c?.city ?? "",
            c?.day ?? "",
            c ? archiveUrl(c) : "",
            c?.registration?.[0] ?? "",
            c?.registration?.[1] ?? "",
            c?.registration ? archiveUrl(c, c.registration[2]) : "",
            host,
            capped ? "Yes" : "No",
            previous,
            rates?.date ?? "",
            rates?.two ?? null,
            rates?.ten ?? null,
            rates?.spread ?? null,
            secEnd,
            sources.version,
            data.meta.runId,
          ]),
        ],
        p,
      ),
      "Atlas-Coverage-" + field,
    );
  }
  return (
    <div className={s.body}>
      <div className={s.line}>
        <h2>Recorded Rounds</h2>
        <div className={s.line}>
          <button
            className="txt"
            onClick={() =>
              download(
                scoped(
                  [
                    [
                      "Measure",
                      "Recorded Deals",
                      "Covered Deals",
                      "Outside Deals",
                      "Unavailable Deals",
                      "Recorded ($M)",
                      "Covered ($M)",
                      "Outside ($M)",
                      "Unavailable ($M)",
                      "Definition",
                      "Run ID",
                      "SEC Through",
                      "Treasury Through",
                    ],
                    ...book.stats.map((x) => [
                      fields[x.field][0],
                      l.recorded.n,
                      x.present.n,
                      x.missing.n,
                      x.unavailable.n,
                      l.recorded.cap,
                      x.present.cap,
                      x.missing.cap,
                      x.unavailable.cap,
                      fields[x.field][1],
                      data.meta.runId,
                      secEnd,
                      sources.ratesThrough,
                    ]),
                  ],
                  p,
                ),
                "Atlas-Coverage-Summary",
              )
            }
            disabled={registry === undefined}
          >
            <Icon name="export" />
            Export Summary
          </button>
          <Switch p={p} />
        </div>
      </div>
      <p>
        {fmtN(l.recorded.n)} of {fmtN(l.cur.total.n)} deals · {fmtCap(l.recorded.cap)} of{" "}
        {fmtCap(l.cur.total.cap)} · $100M+ only
        {l.stageGap.n > 0 ? " · " + fmtN(l.stageGap.n) + " unallocated by stage" : ""}
      </p>
      <div className={s.split}>
        <section data-chart="Field Coverage" aria-label="Field Coverage">
          <div className={s.head}>
            <span>Coverage by {m === "cap" ? "Capital" : "Deals"}</span>
            <span>Share</span>
            <span>Change</span>
          </div>
          {book.stats.map(({ field: k, present, unavailable }, i) => {
            const pct = total && !unavailable.n ? present[m] / total : null;
            const past = old?.stats[i];
            const delta =
              pct !== null && past && !past.unavailable.n && previous?.recorded[m]
                ? 100 * (pct - past.present[m] / previous.recorded[m])
                : null;
            return (
              <button
                className={s.metric}
                key={k}
                aria-pressed={field === k}
                onClick={() => {
                  set({ field: k, missing: null });
                  if (window.matchMedia("(max-width:900px)").matches) detail.current?.focus();
                }}
              >
                <span>
                  {fields[k][0]}
                  <span className={s.track}>
                    <i style={{ width: (pct ?? 0) * 100 + "%" }} />
                  </span>
                </span>
                <strong>{pct === null ? "—" : fmtPct(pct, 1)}</strong>
                <span>
                  {delta === null
                    ? "—"
                    : (delta > 0.049 ? "+" : "") + (Math.abs(delta) < 0.05 ? 0 : delta).toFixed(1) + " pp"}
                </span>
              </button>
            );
          })}
          <p>
            Change in percentage points vs comparison period. Each measure uses all recorded rounds in its
            period. Measures overlap.
          </p>
        </section>
        <section ref={detail} tabIndex={-1} className={s.detail} aria-label="Selected Field">
          <h3>{fields[field][0]}</h3>
          <strong className={s.hero}>
            {partial ? "—" : fmtMeasure(selected.present[m], m)} <small> / {fmtMeasure(total, m)}</small>
          </strong>
          <p>{fields[field][1]}</p>
          {(field === "issuer" || field === "registration") && !partial && (
            <p>
              {fmtN(new Set(book.rows.filter((r) => r.flags[field]).map((r) => r.d.companyId)).size)} distinct
              companies covered · SEC through {monthLabel(secEnd)} · Company evidence only. Dates can fall
              outside the selection.
            </p>
          )}
          {registry === null && (
            <p role="alert">
              Issuer index unavailable.{" "}
              <button className="txt" onClick={() => location.reload()}>
                Retry
              </button>
            </p>
          )}
          {registry === undefined && <p role="status">Loading SEC issuer index…</p>}
          {!partial && (
            <>
              <div className={s.line}>
                <div className="tabs">
                  <button aria-pressed={!st.missing} onClick={() => set({ missing: null })}>
                    Covered · {fmtN(selected.present.n)}
                  </button>
                  <button aria-pressed={st.missing} onClick={() => set({ missing: 1 })}>
                    Outside · {fmtN(selected.missing.n)}
                  </button>
                </div>
                <button
                  className="txt"
                  disabled={!rows.length || registry === undefined}
                  onClick={exportCoverage}
                >
                  <Icon name="export" />
                  Export Coverage
                </button>
              </div>
              <RoundList
                key={JSON.stringify([field, st.missing, st.f, st.lens])}
                rows={rows}
                field={field}
                p={p}
              />
            </>
          )}
        </section>
      </div>
      {!partial && <Groups p={p} book={book} field={field} />}
      <Sources />
    </div>
  );
}
function RoundList({ rows, field, p }: { rows: Row[]; field: Field; p: Props }) {
  const [page, go] = useState(0);
  if (!rows.length) return <p>No rounds in this group.</p>;
  const size = 5;
  return (
    <>
      {rows.slice(page * size, page * size + size).map((row) => (
        <div className={s.record} key={row.d.id}>
          <button
            onClick={() => p.set({ v: "deals", deal: row.d.id, origin: "explore", theme: null, desk: null })}
          >
            {row.d.company}
            <Icon name="right" />
          </button>
          <strong>{row.d.est ? "Est. " : ""}{fmtCap(row.d.size)}</strong>
          <span>{fmtDate(row.d.date)}</span>
          <div>{explanation(row, field)}</div>
        </div>
      ))}
      {rows.length > size && (
        <div className={s.line}>
          <span aria-live="polite">
            {fmtN(page * size + 1)}–{fmtN(Math.min(page * size + size, rows.length))} of {fmtN(rows.length)} ·
            By Size
          </span>
          <div>
            <button aria-label="Previous Coverage Page" disabled={!page} onClick={() => go(page - 1)}>
              <Icon name="left" />
            </button>
            <button
              aria-label="Next Coverage Page"
              disabled={(page + 1) * size >= rows.length}
              onClick={() => go(page + 1)}
            >
              <Icon name="right" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function MarketContext(p: Props) {
  const {
    data: { meta },
    st: { f },
    l,
  } = p;
  const [focus, choose] = useState<string | null>(null);
  const rows = monthly(l, meta.months, f.from, f.to);
  if (!equal(sum(rows.map((r) => r.vc)), l.cur.total))
    return <p role="alert">Monthly totals could not be verified.</p>;
  const at = rows.findIndex((r) => r.month === focus);
  const active = at === -1 ? rows.length - 1 : at;
  const row = rows[active];
  const charts: [string, string, (number | null)[]][] = [
    [
      f.measure === "cap" ? "VC Capital" : "VC Deals",
      fmtMeasure(row.vc[f.measure], f.measure),
      rows.map((r) => r.vc[f.measure]),
    ],
    ["VC Fund Notices", row.funds === null ? "—" : fmtN(row.funds), rows.map((r) => r.funds)],
    [
      "S-1 and F-1 Filings",
      row.registrations === null ? "—" : fmtN(row.registrations),
      rows.map((r) => r.registrations),
    ],
    [
      "Prior Month 10Y − 2Y Spread",
      row.rates ? row.rates.spread + " bp" : "—",
      rows.map((r) => r.rates?.spread ?? null),
    ],
  ];
  function exportMonths() {
    const scope = scopeFields(p);
    download(
      [
        [
          "Month",
          "Market",
          "Exclusions",
          "Capital ($M)",
          "Deals",
          "US SEC VC Fund Notices",
          "US SEC S-1 and F-1 Filings",
          "Prior Treasury Date",
          "2Y %",
          "10Y %",
          "Spread (bp)",
          "SEC Through",
          "Reference Version",
          "Run ID",
          "Preliminary",
          "Period",
          "Custom Exclusion IDs",
        ],
        ...rows.map((r) => [
          r.month,
          scope.Market,
          scope.Exclusions,
          r.vc.cap,
          r.vc.n,
          r.funds,
          r.registrations,
          r.rates?.date ?? null,
          r.rates?.two ?? null,
          r.rates?.ten ?? null,
          r.rates?.spread ?? null,
          secEnd,
          sources.version,
          meta.runId,
          r.month >= meta.preliminaryFrom ? "Yes" : "No",
          scope.Period,
          scope["Custom Exclusion IDs"],
        ]),
      ],
      "Atlas-Market-Context",
    );
  }
  return (
    <div className={s.body}>
      <div className={s.line}>
        <h2>Monthly Signals</h2>
        <Switch p={p} />
      </div>
      <p>
        Market filters apply to VC only. US references follow the period. Each series has its own scale.
        Hatched months are unavailable.
      </p>
      <section data-chart="Monthly Signals">
        <div className={s.line}>
          <div className={s.stepping}>
            <button
              aria-label="Previous Signal Month"
              disabled={!active}
              onClick={() => choose(rows[active - 1].month)}
            >
              <Icon name="left" />
            </button>
            <strong>{monthLabel(row.month)}</strong>
            <button
              aria-label="Next Signal Month"
              disabled={active === rows.length - 1}
              onClick={() => choose(rows[active + 1].month)}
            >
              <Icon name="right" />
            </button>
          </div>
          <button className="txt" onClick={exportMonths}>
            <Icon name="export" />
            Export Signals
          </button>
        </div>
        <div className={s.graph}>
          {charts.map(([name, value, values]) => {
            const known = values.filter((x) => x !== null);
            const hi = Math.max(0, ...known),
              lo = Math.min(0, ...known),
              span = hi - lo || 1;
            return (
              <div key={name} className={s.signal}>
                <div>
                  <span>{name}</span>
                  <strong>{value}</strong>
                </div>
                <div className={s.bars} aria-hidden="true">
                  {values.map((n, i) => (
                    <div
                      key={i}
                      data-on={active === i || undefined}
                      data-empty={n === null || undefined}
                      onPointerEnter={(e) => {
                        if (e.pointerType === "mouse") choose(rows[i].month);
                      }}
                      onPointerDown={() => choose(rows[i].month)}
                    >
                      {n !== null && (
                        <i
                          style={{
                            height: (100 * Math.abs(n)) / span + "%",
                            bottom: (100 * (Math.min(0, n) - lo)) / span + "%",
                          }}
                        />
                      )}
                    </div>
                  ))}
                  <span style={{ bottom: (100 * -lo) / span + "%" }} />
                </div>
              </div>
            );
          })}
          {rows.length > 1 && (
            <div className={s.slider}>
              <input
                type="range"
                aria-label="Signal Month"
                min={0}
                max={rows.length - 1}
                value={active}
                aria-valuetext={
                  monthLabel(row.month) + " · " + charts.map(([k, v]) => k + " " + v).join(", ")
                }
                onChange={(e) => choose(rows[+e.target.value].month)}
              />
              <div className={s.line}>
                <span>{monthLabel(rows[0].month)}</span>
                <span>{monthLabel(rows.at(-1)!.month)}</span>
              </div>
            </div>
          )}
        </div>
        <p>
          SEC through {monthLabel(secEnd)} ·{" "}
          {row.rates
            ? "Treasury on " +
              fmtDate(row.rates.date) +
              " · 2Y " +
              row.rates.two.toFixed(2) +
              "% · 10Y " +
              row.rates.ten.toFixed(2) +
              "%"
            : "Prior Treasury yields unavailable"}
          {row.month >= meta.preliminaryFrom ? " · Preliminary VC" : ""}
        </p>
      </section>
      <details className={s.sources}>
        <summary>
          Monthly Data · {rows.length} {rows.length === 1 ? "Month" : "Months"}
        </summary>
        <div className="wrap" tabIndex={0} role="region" aria-label="Monthly Data">
          <table>
            <thead>
              <tr>
                {[
                  "Month",
                  "Capital",
                  "Deals",
                  "VC Fund Notices",
                  "S-1 and F-1",
                  "Treasury Date",
                  "2Y",
                  "10Y",
                  "Spread",
                ].map((label) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.month}>
                  <th scope="row">{monthLabel(r.month)}</th>
                  <td>{fmtCap(r.vc.cap)}</td>
                  <td>{fmtN(r.vc.n)}</td>
                  <td>{r.funds ?? "—"}</td>
                  <td>{r.registrations ?? "—"}</td>
                  <td>{r.rates?.date ?? "—"}</td>
                  <td>{r.rates ? r.rates.two.toFixed(2) + "%" : "—"}</td>
                  <td>{r.rates ? r.rates.ten.toFixed(2) + "%" : "—"}</td>
                  <td>{r.rates ? r.rates.spread + " bp" : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <Sources />
    </div>
  );
}

function IssuerDetail({ p, d }: { p: Props; d: Row["d"] }) {
  const registry = useRegistry();
  const history = p.data.history ?? p.data.deals!;
  const index = useMemo(() => registry && enrich(history, registry), [history, registry]);
  if (index === null)
    return (
      <p role="alert">
        Issuer index unavailable.{" "}
        <button className="txt" onClick={() => location.reload()}>
          Retry
        </button>
      </p>
    );
  if (!index) return <p role="status">Loading issuer reference…</p>;
  const detail = index.get(d.id);
  const c = detail?.candidate;
  if (!c) return <p>SEC Issuer · {detail?.issuer ?? "Unavailable"}</p>;
  return (
    <div>
      <p>
        SEC Issuer Candidate · {c.name} · {c.city} · CIK {c.cik}
      </p>
      <div className={s.line}>
        <Link href={archiveUrl(c)}>First Matching Form D · {fmtDate(c.day)}</Link>
        {c.registration && (
          <Link href={archiveUrl(c, c.registration[2])}>
            First Registration · {c.registration[1]} · {fmtDate(c.registration[0])}
          </Link>
        )}
      </div>
      <p>
        Matched by normalized name and city across the full archive, January 2019 through {monthLabel(secEnd)}
        . Filing dates may follow the round. Confirm identity and terms separately.
      </p>
    </div>
  );
}
export function CompanyContext({ p, d }: { p: Props; d: Row["d"] }) {
  const [open, toggle] = useState(false);
  const { rates } = market(d.date.slice(0, 7));
  return (
    <details className={s.sources} onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>SEC Issuer and Prior Yield Curve</summary>
      {open && <IssuerDetail p={p} d={d} />}
      <p>
        {rates
          ? "Treasury on " +
            fmtDate(rates.date) +
            " · 2Y " +
            rates.two.toFixed(2) +
            "% · 10Y " +
            rates.ten.toFixed(2) +
            "% · Spread " +
            rates.spread +
            " bp"
          : "Prior Treasury yields unavailable"}
      </p>
    </details>
  );
}

function Groups({ p, book, field }: { p: Props; book: ReturnType<typeof coverage>; field: Field }) {
  const [axis, group] = useState<"year" | "month" | "leaf">("year");
  const { parts, valid } = coverageGroups(book, field, axis);
  if (!valid) return <p role="alert">Coverage groups do not reconcile.</p>;
  const m = p.st.f.measure;
  const labels = { year: "Year", month: "Month", leaf: "Sub-Industry" };
  const name = (key: string) =>
    axis === "leaf" ? p.data.meta.leaves[+key].name : axis === "month" ? monthLabel(key) : key;
  parts.sort((a, b) => (axis === "leaf" ? b.total[m] - a.total[m] : b.key.localeCompare(a.key)));
  return (
    <details className={s.sources}>
      <summary>Coverage by Period or Sub-Industry</summary>
      <div className={s.line}>
        <h3>{fields[field][0]}</h3>
        <Picker
          label="Group Coverage By"
          value={axis}
          choices={labels}
          onChange={(v) => group(v as typeof axis)}
        />
        <button
          className="txt"
          onClick={() =>
            download(
              scoped(
                [
                  [
                    labels[axis],
                    "Measure",
                    "Covered Deals",
                    "Outside Deals",
                    "Recorded Deals",
                    "Covered ($M)",
                    "Outside ($M)",
                    "Recorded ($M)",
                    "Run ID",
                    "SEC Through",
                  ],
                  ...parts.map((x) => [
                    axis === "leaf" ? name(x.key) : x.key,
                    fields[field][0],
                    x.covered.n,
                    x.outside.n,
                    x.total.n,
                    x.covered.cap,
                    x.outside.cap,
                    x.total.cap,
                    p.data.meta.runId,
                    secEnd,
                  ]),
                ],
                p,
              ),
              "Atlas-Coverage-" + field + "-" + axis,
            )
          }
        >
          <Icon name="export" />
          Export Groups
        </button>
      </div>
      <p>
        Groups include recorded rounds in the selected period only. Months with no recorded rounds are
        omitted.
      </p>
      <div className="wrap" tabIndex={0} role="region" aria-label="Coverage Groups">
        <table>
          <thead>
            <tr>
              {[
                labels[axis],
                "Recorded Deals",
                "Recorded Capital",
                "Covered",
                "Outside",
                "Share by " + (m === "cap" ? "Capital" : "Deals"),
              ].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {parts.map((x) => (
              <tr key={x.key}>
                <th scope="row">{name(x.key)}</th>
                <td>{fmtN(x.total.n)}</td>
                <td>{fmtCap(x.total.cap)}</td>
                <td>{fmtMeasure(x.covered[m], m)}</td>
                <td>{fmtMeasure(x.outside[m], m)}</td>
                <td>{fmtPct(x.covered[m] / x.total[m], 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
