import { stated, Readout, ReviewSummary, useFilings, issuerComparison, filingStatus } from "./Financing";
import { archiveUrl, priceGroups, evidenceLevels } from "@/lib/financing";
import { useMemo, useState } from "react";
import { fmtCap, fmtDate, fmtN } from "@/lib/format";
import { evidenceBook, indexHistory, investigate, queues, sensitivity, type Queue } from "@/lib/evidence";
import { companyKey } from "@/lib/research";
import { Catalog, Structure } from "./PublicResearch";
import { type Announcement } from "@/lib/announcements";
import type { Deal } from "@/lib/types";
import type { Ledger } from "@/lib/ledger";
import { exact, totalRows } from "@/lib/ledger";
import { Icon, Picker, download, share, type Props } from "../Atlas";
import { scoped } from "./util";
import s from "./Evidence.module.css";

type Row = ReturnType<typeof investigate>;
const flagList = (row: Row) => (Object.keys(queues) as Queue[]).filter((k) => k !== "all" && row.flags[k]);
const sourceTiming = (a: Announcement, d: Deal) => {
  const days = (Date.parse(a.date) - Date.parse(d.date)) / 86400000;
  return !days
    ? "Round Date"
    : Math.abs(days) + " Day" + (Math.abs(days) === 1 ? "" : "s") + (days < 0 ? " Before" : " Later");
};
export function Sources({ row }: { row: Row }) {
  return (
    <div className={s.sources}>
      {row.sources.map((a) => (
        <div key={a.url}>
          <strong>
            {a.issuer} · {a.label} · {stated(a)}
          </strong>
          <span>
            {fmtDate(a.date)} · {sourceTiming(a, row.d)} · {issuerComparison(a, row.d)}
          </span>
          <Structure source={a} />
          <a href={a.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
            Issuer Announcement ↗
          </a>
          <small>Checked {fmtDate(a.accessed)}</small>
        </div>
      ))}
      <p>
        Candidate by issuer, headquarters and timing. Confirm the financing and terms before relying on a
        comparison. Announcements may describe the same round.
      </p>
    </div>
  );
}

export function RoundEvidence({ p, d }: { p: Props; d: Deal }) {
  const history = p.data.history ?? p.data.deals;
  const status = useFilings();
  const index = useMemo(() => indexHistory(history ?? [], status?.filings), [history, status]);
  const row = investigate(d, p.data.meta, index);
  const { prior, price } = row;
  const days = prior?.date ? (Date.parse(d.date) - Date.parse(prior.date)) / 86400000 : null;
  return (
    <section className={s.profile} aria-label="Round Evidence">
      <div className={s.line}>
        <h2 tabIndex={-1} id="company-evidence">
          Round Evidence
        </h2>
        <span>
          {fmtDate(d.date)} · {fmtCap(d.size)}
          {d.est ? " Estimated" : ""}
        </span>
      </div>
      <div className={s.triplet}>
        <div>
          <span>Previous $100M+ Round</span>
          <strong>
            {days !== null
              ? fmtN(days) + " Days Earlier"
              : !prior ? "No Company ID" : prior.sameDay ? "Tied First Date" : "First Observed"}
          </strong>
          <p>
            {prior?.date ? fmtDate(prior.date) + " · " : ""}Full recorded history before filters and
            exclusions.{prior?.sameDay ? " Multiple rounds on this date." : ""}
          </p>
        </div>
        <div>
          <span>Returning Investors</span>
          <strong>{prior?.date ? fmtN(prior.returning.length) : "—"}</strong>
          <p>
            {prior?.returning.length
              ? prior.returning.join(" · ")
              : "Exact names on earlier recorded rounds only."}
          </p>
        </div>
        <div>
          <span>Post Minus Pre and Round</span>
          <strong className={price.mismatch ? s.warn : ""}>
            {price.gap === null ? "Unavailable" : fmtCap(price.gap)}
          </strong>
          <p>
            {price.mismatch || price.below
              ? "Check debt, secondary sales, tranches and valuation basis."
              : price.gap === null
                ? "Requires positive pre- and post-money values."
                : "Within the larger of $1M or 5% of round size."}
          </p>
        </div>
      </div>
      <Readout row={row} status={status} />
      {row.sources.length > 0 && <Sources row={row} />}
    </section>
  );
}

function Coverage({ p, book }: { p: Props; book: ReturnType<typeof evidenceBook> }) {
  const { l, st } = p,
    m = st.f.measure;
  const parts = [
    { label: "No Estimate Flag", v: book.reported, color: "var(--evergreen)" },
    { label: "Estimated Size", v: book.amounts.estimated, color: "var(--coral)" },
    ...(l.stageGap.n ? [{ label: "Stage Difference", v: l.stageGap, color: "#b58b35" }] : []),
    { label: l.low ? "Deals Under $100M" : "Unverified Remainder", v: book.remainder, color: "#cdd9d1" },
  ];
  return (
    <div className={s.cover}>
      <h2>{m === "cap" ? "Capital Coverage" : "Deal Coverage"}</h2>
      <div className={s.hero}>{share(l.recorded[m], l.cur.total[m])}</div>
      <p>
        {fmtN(l.recorded.n)} of {fmtN(l.cur.total.n)} deals · {fmtCap(l.recorded.cap)} of{" "}
        {fmtCap(l.cur.total.cap)}
      </p>
      <div className={s.strip} aria-hidden>
        {parts.map((x) => (
          <i
            key={x.label}
            style={{
              background: x.color,
              width: (l.cur.total[m] ? (100 * x.v[m]) / l.cur.total[m] : 0) + "%",
            }}
          />
        ))}
      </div>
      <div className={s.parts}>
        {parts.map((x) => (
          <div key={x.label} title={exact(x.v)}>
            <span>
              <i style={{ background: x.color }} />
              {x.label}
            </span>
            <span>{fmtN(x.v.n)}</span>
            <strong>{fmtCap(x.v.cap)}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

const percent = (x: number, y: number) => (y ? ((100 * x) / y).toFixed(2) + "%" : "—");
function Sensitivity({ p }: { p: Props }) {
  const { l, previous, st, set } = p;
  const compare = (v: Ledger) => {
    const x = sensitivity(v, st.take);
    return (
      x && {
        removed: x.removed,
        rounds: x.rounds,
        now: x.selected.cap,
        worldwide: x.global.cap,
        before: v.cur.total.cap,
        global: v.global.cap,
      }
    );
  };
  const now = compare(l),
    then = previous && compare(previous);
  const industry =
    !!st.f.branch || !!st.f.leaf || st.f.geo !== null || st.f.stage !== null || st.f.band !== null;
  return (
    <div className={s.test}>
      <div className={s.line}>
        <h2>Concentration Test</h2>
        <Picker
          label="Remove Largest in Selection"
          choices={{ "1": "Top 1", "5": "Top 5", "10": "Top 10" }}
          value={String(st.take)}
          onChange={(take) => set({ take })}
        />
      </div>
      {!now ? (
        <p>A verified size split and complete stage mapping are required to rank the selection.</p>
      ) : (
        <>
          <div className={s.hero}>{share(now.removed.cap, now.before)}</div>
          <p>
            of selected capital in the largest {fmtN(now.removed.n)} recorded{" "}
            {now.removed.n === 1 ? "round" : "rounds"}
          </p>
          <div className={s.matrix}>
            <span>{industry ? "Global Share" : "Global Capital"}</span>
            <span>Before</span>
            <span>After</span>
            {[now, then].map(
              (x, i) =>
                x && (
                  <div key={i}>
                    <span>{i ? "Comparison" : "Selected"}</span>
                    <strong>{industry ? percent(x.before, x.global) : fmtCap(x.before)}</strong>
                    <strong>{industry ? percent(x.now, x.worldwide) : fmtCap(x.now)}</strong>
                  </div>
                ),
            )}
          </div>
          {previous && !then && <p>Comparison coverage is incomplete.</p>}
          <p>
            Each period removes up to {st.take} of its largest recorded rounds from both selected and global
            totals after active exclusions.
          </p>
          {now.removed.n > 0 && (
            <details className={s.removed}>
              <summary>Inspect Removed Rounds</summary>
              {[now, then].map(
                (x, i) =>
                  x &&
                  x.rounds.length > 0 && (
                    <div key={i}>
                      <h3>
                        {i ? "Comparison" : "Selected"} · {fmtCap(x.removed.cap)}
                      </h3>
                      {x.rounds.map((d) => (
                        <button key={d.id} onClick={() => p.inspect({ kind: "company", id: companyKey(d) })}>
                          <span>{d.company}</span>
                          <small>{fmtDate(d.date)}</small>
                          <strong>{d.est ? "Est. " : ""}{fmtCap(d.size)}</strong>
                        </button>
                      ))}
                    </div>
                  ),
              )}
            </details>
          )}
        </>
      )}
    </div>
  );
}

export function Evidence(p: Props) {
  const { l, st, set, data } = p;
  const history = data.history ?? data.deals;
  const status = useFilings();
  const index = useMemo(() => indexHistory(history ?? [], status?.filings), [history, status]);
  const book = useMemo(() => evidenceBook(l, data.meta, index), [l, data.meta, index]);
  const [search, find] = useState(""),
    [limit, more] = useState(10);
  const { items, amounts } = book;
  if (!book.valid) return <p role="alert">Record coverage does not balance. Check Methods.</p>;
  const query = search.trim().toLowerCase();
  const base = items.filter((x) => x.flags[st.queue]);
  const matches = (x: Row, k: string) =>
    k === "all" ||
    (k === "gap"
      ? x.price.mismatch
      : k === "split"
        ? !!x.context.split
        : k === "public"
          ? x.flags.public
          : k === "debt"
            ? x.context.cues.includes("Debt")
            : x.context.level === k);
  const rows = base.filter(
    (x) => matches(x, st.proof) && (!query || x.d.company.toLowerCase().includes(query)),
  );
  const proofLabels: Record<string, string> = {
    all: "All Evidence",
    ...evidenceLevels,
    gap: "Valuation Gap",
    split: "Both Components",
    public: "Public Match",
    debt: "Debt Mention",
  };
  const proofChoices = Object.fromEntries(
    Object.entries(proofLabels).map(([k, label]) => [
      k,
      label + " · " + fmtN(base.filter((x) => matches(x, k)).length),
    ]),
  );
  if (st.gapOrder) rows.sort((a, b) => Math.abs(b.price.gap ?? 0) - Math.abs(a.price.gap ?? 0));
  const subtotal = totalRows(rows.map((x) => x.d));
  const choose = (queue: string) =>
    set({ queue, proof: null, gapOrder: queue === "largest" ? null : st.gapOrder ? "1" : null });
  const needsSEC =
    ["filing", "bridge", "structure", "public"].includes(st.queue) ||
    !["all", "gap", "split"].includes(st.proof);
  const choices = Object.fromEntries(
    (Object.keys(queues) as Queue[]).map((k) => [
      k,
      queues[k] +
        " · " +
        ((!status && ["filing", "bridge"].includes(k)) || (k === "largest" && !book.ranked)
          ? "—"
          : fmtN(amounts[k].n)),
    ]),
  );
  function exportRows() {
    download(
      scoped(
        [
          [
            "Deal ID",
            "Company ID",
            "Company",
            "Date",
            "Size ($M)",
            "Estimated",
            "Queue",
            "Signals",
            "Pre ($M)",
            "Post ($M)",
            "Post Less Pre and Size ($M)",
            "Previous Recorded Date",
            "Prior Recorded Post ($M)",
            "Current Pre / Prior Recorded Post",
            "Valuation Direction",
            "Returning Names",
            "Source Dates",
            "Issuer Amounts (Millions; Source Currency)",
            "Issuer Statements",
            "Candidate URLs",
            "Source Checks",
            "Selection Rank",
            "Price Check",
            "Tolerance ($M)",
            "Implied Change ($M)",
            "Gap / Size (%)",
            "Evidence Filter",
            "Best Lead",
            "Similar Numbers",
            "Financing Terms",
            "Fitting Components",
            "Component Sum ($M)",
            "Component Sum Less Size ($M)",
            "Issuer Valuation Basis",
            "Issuer Valuation (Millions in Source Currency)",
            "Review Notes",
            "Synopsis Terms",
            "Explicit Components",
            "Amount Lead",
            "Issuer Comparison",
            "SEC Coverage",
            "SEC Candidate",
            "CIK",
            "First Sale",
            "Filed",
            "Filing Count",
            "SEC Types",
            "SEC Offered ($M)",
            "SEC Sold ($M)",
            "Sold Near Change",
            "Match Signals",
            "SEC Link",
            "Run",
          ],
          ...rows.map((row) => {
            const { d, price, prior, sources, context } = row;
            const link = context.link,
              f = link?.filing;
            return [
              d.id,
              d.companyId,
              d.company,
              d.date,
              d.size,
              d.est ? "Yes" : "No",
              queues[st.queue],
              flagList(row)
                .map((k) => queues[k])
                .join(" | "),
              d.pre,
              d.post,
              price.gap === null ? null : Number(price.gap.toFixed(9)),
              prior?.date ?? null,
              row.comparison?.post ?? null,
              row.comparison?.multiple ?? null,
              row.comparison ? (row.flags.higher ? "Higher" : row.flags.lower ? "Lower" : "Flat") : null,
              prior?.returning.join(" | ") ?? null,
              sources.map((a) => a.date).join(" | "),
              sources.map((a) => (a.currency ?? "USD") + " " + a.qualifier + a.amount).join(" | "),
              sources.map((a) => a.label + " — " + a.note).join(" | "),
              sources.map((a) => a.url).join(" | "),
              sources.map((a) => a.accessed).join(" | "),
              row.rank ?? null,
              priceGroups[price.group],
              price.threshold,
              price.implied === null ? null : Number(price.implied.toFixed(9)),
              price.gap === null ? null : (price.gap * 100) / d.size,
              proofLabels[st.proof],
              evidenceLevels[context.level],
              context.echoes.map((c) => c.text).join(" | "),
              context.cues.join(" | "),
              context.components
                .filter((c) => c.fits)
                .map((c) => c.text)
                .join(" | "),
              context.split?.total ?? null,
              context.split ? Number((context.split.total - d.size).toFixed(9)) : null,
              sources.map((a) => a.basis ?? "—").join(" | "),
              sources.map((a) => a.valuation ?? "—").join(" | "),
              context.notes.join(" | "),
              context.mentions.map((m) => m.term).join(" | "),
              context.components.map((c) => c.text).join(" | "),
              context.bridge ? "Yes" : status ? "No" : "SEC unavailable",
              sources.map((a) => issuerComparison(a, d)).join(" | "),
              filingStatus(status),
              f?.name ?? null,
              f?.cik ?? null,
              f?.sale ?? null,
              f?.filed ?? null,
              f?.versions ?? null,
              f?.kind.join(" + ") ?? null,
              f?.offered ?? null,
              f?.sold ?? null,
              link ? (link.delta ? "Yes" : "No") : null,
              link
                ? [
                    link.variant ? "Name variant" : "Normalized name",
                    link.days + " days",
                    link.city ? "City" : "",
                    link.sold ? "Sold near size" : "",
                    link.offered ? "Offered near size" : "",
                    link.delta ? "Sold near change" : "",
                  ]
                    .filter(Boolean)
                    .join(" | ")
                : null,
              f ? archiveUrl(f) : null,
              data.meta.runId,
            ];
          }),
        ],
        p,
      ),
      "Atlas-Evidence",
    );
  }
  const coverage = (
    <div className={s.split} data-chart="Coverage and Concentration">
      <Coverage p={p} book={book} />
      <Sensitivity p={p} />
    </div>
  );
  return (
    <div className={s.evidence}>
      {st.queue === "all" || !items.length ? (
        coverage
      ) : (
        <details className={s.fold}>
          <summary>
            Coverage and Concentration · {share(l.recorded.cap, l.cur.total.cap)} of Capital Recorded
          </summary>
          {coverage}
        </details>
      )}
      {!items.length ? (
        <p role="status">No recorded rounds in this selection.</p>
      ) : (
        <>
          <ReviewSummary book={book} active={st.queue} choose={choose} status={status} />
          <details className={s.fold}>
            <summary>Data Quality · {fmtN(items.length)} Recorded Rounds</summary>
            <p>
              Snapshot pulled {fmtDate(data.meta.pulledOn)} · Preliminary from {data.meta.preliminaryFrom} ·{" "}
              {filingStatus(status)}
            </p>
            <p>
              Each row measures a separate check on this market before queue filters. Select a row to inspect
              the records.
            </p>
            <div className={s.quality}>
              {(
                ["unpaired", "mismatch", "estimated", "lead", "noInvestor", "unmapped", "public"] as Queue[]
              ).map((k) => (
                <button
                  key={k}
                  onClick={() => {
                    find("");
                    more(10);
                    choose(k);
                  }}
                  disabled={k === "public" && !status}
                >
                  <span>{queues[k]}</span>
                  <i aria-hidden>
                    <b style={{ width: (100 * amounts[k].n) / items.length + "%" }} />
                  </i>
                  <span>
                    {k === "public" && !status ? "—" : fmtN(amounts[k].n) + " / " + fmtN(items.length)}
                  </span>
                  <strong>{k === "public" && !status ? "—" : fmtCap(amounts[k].cap)}</strong>
                </button>
              ))}
            </div>
            <p>
              Public Evidence shows potential matches. A populated name list may be truncated. No lead means
              no lead was listed.
            </p>
          </details>
          <section className={s.review}>
            <div className={s.line}>
              <h2>Review Queue</h2>
              <div className={s.controls}>
                <Picker label="Review Queue" value={st.queue} choices={choices} onChange={choose} />
                <Picker
                  label="Filter by Evidence"
                  value={st.proof}
                  choices={proofChoices}
                  onChange={(proof) => {
                    more(10);
                    set({ proof: proof === "all" ? null : proof });
                  }}
                />
                {st.queue !== "largest" && (
                  <Picker
                    label="Order Evidence"
                    value={st.gapOrder ? "gap" : "size"}
                    choices={{ size: "Round Size", gap: "Absolute Gap" }}
                    onChange={(v) => set({ gapOrder: v === "gap" ? "1" : null })}
                  />
                )}
                <input
                  type="search"
                  aria-label="Search Evidence by Company"
                  placeholder="Find Company"
                  value={search}
                  onChange={(e) => {
                    find(e.target.value);
                    more(10);
                  }}
                />
                <button
                  className="txt"
                  onClick={exportRows}
                  disabled={!rows.length || status === undefined || (needsSEC && !status)}
                >
                  <Icon name="export" />
                  Export Queue
                </button>
              </div>
            </div>
            <p role="status">
              {fmtN(subtotal.n)} rounds · {fmtCap(subtotal.cap)} ·{" "}
              {fmtN(rows.filter((x) => x.flags.public).length)} with public candidates · Signals can overlap
            </p>
            {["higher", "lower", "flat", "repriced"].includes(st.queue) && (
              <p>
                Current pre-money compared with the preceding recorded $100M+ post-money for the same company
                ID across full history. Same-day ties are excluded. Smaller rounds and share-class differences
                may be missing.
              </p>
            )}
            <Catalog />
            <details className={s.rules}>
              <summary>How Evidence Is Matched</summary>
              <p>
                Each record has one best lead, in priority order. Amount Lead has a labeled component or SEC
                equity amount near the shortfall or increase. Number Only has a similar number without a
                confirmed role. Term Clue has financing language without a matching amount. Public Source Only
                has an external candidate without an earlier signal. No Lead means none of these checks found
                a clue. Both Components requires a labeled equity amount near the increase and a second
                component near the shortfall, plus a combined amount near round size. It can overlap Valuation
                Gap, Public Match and Debt Mention.
              </p>
              <p>
                Public issuer updates are candidates only. Atlas checks a curated set of issuers against
                names, including Anysphere for Cursor. A name must map to one company ID across the full
                snapshot. An issuer release must be within 45 days of one round or uniquely match the USD size
                in that window. Headquarters must also match the issuer country. Compare close dates, amounts
                and financing components. Missing links indicate limited source coverage.
              </p>
              <p>
                No Estimate Flag means the source did not flag an estimate. Valuation Gap compares post-money
                less pre-money with round size. A difference above the larger of $1M and 5% of size prompts
                review. This check requires positive valuations.
              </p>
              <p>
                Repeat financing requires the same company ID on an earlier recorded date. Same-day rounds
                stay separate. Investor matches use exact names. AI in Description Only requires a text match
                without a structured AI tag. Software Review includes mixed, reassigned or unresolved
                classifications before manual review. These signals leave source values unchanged.
              </p>
            </details>
            {rows.slice(0, limit).map((row) => {
              const { d, price, prior } = row;
              const labels = flagList(row).filter(
                (k) =>
                  ![
                    "repriced",
                    "higher",
                    "lower",
                    "flat",
                    "public",
                    "structure",
                    "largest",
                    "short",
                    "excess",
                    "nonpositive",
                    "bridge",
                    st.queue,
                  ].includes(k),
              );
              return (
                <article className={s.entry} key={d.id}>
                  <div>
                    <button
                      className={s.name}
                      onClick={() =>
                        set({ v: "deals", deal: d.id, origin: "explore", theme: null, desk: null })
                      }
                    >
                      {d.company}
                      <Icon name="arrow" />
                    </button>
                    <small>
                      {row.rank ? "#" + row.rank + " · " : ""}
                      {fmtDate(d.date)} · {d.series || d.type}
                    </small>
                  </div>
                  <div className={s.flags}>
                    {price.mismatch && <b className={s.level}>{evidenceLevels[row.context.level]}</b>}
                    {labels.map((k) => (
                      <button
                        key={k}
                        className={["mismatch", "duplicate", "below"].includes(k) ? s.flag : ""}
                        onClick={() => choose(k)}
                      >
                        {queues[k]}
                      </button>
                    ))}
                    {row.context.cues.map((c) => (
                      <span key={c} className={s.cue}>
                        {c}
                      </span>
                    ))}
                    {price.mismatch && price.gap !== null && (
                      <small className={s.gap}>
                        {priceGroups[price.group]} · {price.gap > 0 ? "+" : ""}
                        {fmtCap(price.gap)}
                      </small>
                    )}
                    {row.comparison && (
                      <small>
                        Prior post {fmtCap(row.comparison.post)} → current pre {fmtCap(row.comparison.pre)} ·{" "}
                        {row.comparison.multiple.toFixed(2)}×
                      </small>
                    )}
                    {prior?.returning.length ? (
                      <small>
                        {prior.returning.length} Returning{" "}
                        {prior.returning.length === 1 ? "Investor" : "Investors"}
                      </small>
                    ) : null}
                    <details
                      open={
                        st.queue === "filing" ||
                        st.queue === "bridge" ||
                        ["amount", "split", "gap"].includes(st.proof)
                      }
                    >
                      <summary>Review Financing{row.context.link ? " · SEC Form D" : ""}</summary>
                      <Readout row={row} status={status} />
                    </details>
                    {!!row.sources.length && (
                      <details open={st.queue === "sources" || st.queue === "largest"}>
                        <summary>View Issuer Evidence ({row.sources.length})</summary>
                        <Sources row={row} />
                      </details>
                    )}
                  </div>
                  <strong>{d.est ? "Est. " : ""}{fmtCap(d.size)}</strong>
                </article>
              );
            })}
            {needsSEC && !status && <p role="status">{filingStatus(status)}</p>}
            {st.queue === "largest" && !book.ranked && (
              <p>Largest financings require a verified size control and complete stage mapping.</p>
            )}
            {!rows.length && !(needsSEC && !status) && (
              <p>
                No rounds match this queue.{" "}
                <button
                  className="txt"
                  onClick={() => {
                    find("");
                    set({ queue: null, proof: null });
                  }}
                >
                  Show All Records
                </button>
              </p>
            )}
            {rows.length > limit && (
              <button className="txt" onClick={() => more(limit + 20)}>
                Show More · {fmtN(rows.length - limit)} Remaining
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}
