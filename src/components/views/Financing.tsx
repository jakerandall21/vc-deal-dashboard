import { useEffect, useState } from "react";
import { load } from "../load";
import { fmtCap, fmtDate, fmtMillions, fmtN } from "@/lib/format";
import { archiveUrl, closeAmount, priceGroups, validateFilings, type FilingSet } from "@/lib/financing";
import { type evidenceBook, type investigate, type Queue } from "@/lib/evidence";
import { totalRows } from "@/lib/ledger";
import { share } from "../Atlas";
import type { Announcement } from "@/lib/announcements";
import s from "./Financing.module.css";

type Row = ReturnType<typeof investigate>;
type Book = ReturnType<typeof evidenceBook>;
type Status = FilingSet | null | undefined;
let cache: Promise<FilingSet> | undefined;
export function useFilings() {
  const [data, update] = useState<Status>();
  useEffect(() => {
    let active = true;
    cache ??= load<FilingSet>("form-d.json").then(validateFilings);
    const request = cache;
    request
      .then((v) => {
        if (active) update(v);
      })
      .catch(() => {
        if (cache === request) cache = undefined;
        if (active) update(null);
      });
    return () => {
      active = false;
    };
  }, []);
  return data;
}

export const filingStatus = (data: Status) =>
  data
    ? "SEC Form D · Through " + data.through.slice(4).toUpperCase() + " " + data.through.slice(0, 4)
    : data === undefined
      ? "Loading SEC filings…"
      : "SEC filings unavailable · Issuer evidence only";

export const stated = (a: Announcement) =>
  (a.qualifier === ">" ? "Over " : a.qualifier === "~" ? "About " : a.qualifier === "<=" ? "Up to " : "") +
  fmtCap(a.amount).replace("$", a.currency === "EUR" ? "€" : "$");
export function issuerComparison(a: Announcement, d: Row["d"]) {
  if (a.currency) return "Source currency only · No FX assumption";
  if (a.component) return "Investor component · Excluded from amount comparison";
  const basis = a.basis === "post" ? d.post : a.basis === "pre" ? d.pre : null;
  const size = a.qualifier
    ? "Qualified amount"
    : closeAmount(a.amount, d.size)
      ? "Size within 1%"
      : "Size differs by more than 1%";
  return (
    size +
    (basis && basis > 0 && a.valuation
      ? " · " +
        (a.basis === "post" ? "Post" : "Pre") +
        "-money " +
        (closeAmount(a.valuation, basis) ? "within 1%" : "differs by more than 1%")
      : "")
  );
}

export function ReviewSummary({
  book,
  active,
  choose,
  status,
}: {
  book: Book;
  active: Queue;
  choose: (k: Queue) => void;
  status: Status;
}) {
  const { amounts, items, pairs } = book;
  const largest = items.filter((x) => x.flags.largest);
  const flagged = items.filter((x) => x.flags.mismatch);
  const sources = (group: Row[]) => group.filter((x) => x.flags.public).length;
  const [expand, toggle] = useState(false);
  const groups = ["short", "excess", "nonpositive"] as const;
  return (
    <section className={s.summary} aria-label="Financing Review">
      <div className={s.head}>
        <div>
          <h2>Financing Review</h2>
          <p>
            {filingStatus(status)} · {fmtN(amounts.public.n)} rounds with potential public matches
          </p>
        </div>
        <button className="txt" aria-expanded={expand} onClick={() => toggle(!expand)}>
          {expand ? "Hide Checks" : "Review Method"}
        </button>
      </div>
      {expand && (
        <div className={s.method}>
          <p>
            The largest 50 use recorded size after exclusions. A verified size control is required. Pricing
            partitions the {fmtN(pairs.n)} positive valuation pairs. {fmtN(amounts.all.n - pairs.n)} records
            lack a pair and {fmtN(pairs.n - amounts.mismatch.n)} fall within tolerance.
          </p>
          <p>
            Gap = post-money − pre-money − round size. Review starts above the larger of $1M or 5% of size in
            either direction. The three categories are exclusive. Atlas checks for a stated equity amount near
            the increase or a financing component near the shortfall. A match is an investigation lead only.
          </p>
          <p>
            SEC coverage starts in Q1 2019. Latest filing per issuer CIK and SEC file number, with a dated
            first sale and at least $25M offered or sold. Pooled investment funds are excluded by filing
            flags. A normalized name must map to one company ID. First sale must be within 45 days with an
            amount match, or within 14 days with a city match. Up to 90 days requires both city and deal
            amount. A legal name variant also requires the same city, a matching amount and a first sale
            within 30 days. Ambiguous links are withheld. Amount tolerance is 1% with a $10,000 floor. Filings
            and issuer releases can overlap and never enter market totals.
          </p>
          <a
            href="https://www.sec.gov/data-research/sec-markets-data/form-d-data-sets"
            target="_blank"
            rel="noreferrer"
          >
            SEC Quarterly Archives ↗
          </a>
        </div>
      )}
      <div className={s.grid}>
        <div>
          <button
            className={s.primary}
            aria-pressed={active === "largest"}
            disabled={!book.ranked}
            onClick={() => choose("largest")}
          >
            <span>
              Largest Financings <b>→</b>
            </span>
            <strong>{book.ranked ? fmtCap(amounts.largest.cap) : "Unavailable"}</strong>
            <small>
              {book.ranked
                ? fmtN(largest.length) +
                  " rounds · " +
                  share(amounts.largest.cap, amounts.all.cap) +
                  " of recorded capital"
                : "Requires verified size and stage coverage"}
            </small>
          </button>
          {book.ranked && (
            <div className={s.breakdown}>
              {([10, 25, 50] as const)
                .filter((n, i) => !i || largest.length > (i === 1 ? 10 : 25))
                .map((n) => {
                  const sample = largest.slice(0, n);
                  return (
                    <div key={n}>
                      <span>Top {sample.length}</span>
                      <strong>{fmtCap(totalRows(sample.map((x) => x.d)).cap)}</strong>
                      <span>
                        {sources(sample)} candidates · {sample.filter((x) => x.flags.mismatch).length} flagged
                      </span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
        <div>
          <button
            className={s.primary}
            aria-pressed={active === "mismatch"}
            onClick={() => choose("mismatch")}
          >
            <span>
              Valuation Gaps <b>→</b>
            </span>
            <strong>
              {fmtN(flagged.length)} <em>of {fmtN(pairs.n)} pairs</em>
            </strong>
            <small>
              {share(flagged.length, pairs.n)} above tolerance · {sources(flagged)} with public candidates
            </small>
          </button>
          <div className={s.breakdown}>
            {groups.map((k) => (
              <button key={k} aria-pressed={active === k} onClick={() => choose(k)}>
                <span>{priceGroups[k]}</span>
                <i>
                  <u style={{ width: (flagged.length ? (100 * amounts[k].n) / flagged.length : 0) + "%" }} />
                </i>
                <strong>{fmtN(amounts[k].n)}</strong>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className={s.filters}>
        {(["all", "filing", "sources", "bridge", "structure", "lead", "repeat"] as const).map((k) => (
          <button
            key={k}
            aria-pressed={active === k}
            disabled={!status && (k === "filing" || k === "bridge")}
            onClick={() => choose(k)}
          >
            {
              {
                all: "All Records",
                filing: "SEC Filings",
                sources: "Issuer Sources",
                bridge: "Amount Leads",
                structure: "Financing Terms",
                lead: "Lead Missing",
                repeat: "Repeat Financing",
              }[k]
            }{" "}
            <span>{!status && (k === "filing" || k === "bridge") ? "—" : fmtN(amounts[k].n)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
export function Readout({ row, status }: { row: Row; status: Status }) {
  const { price, d, context } = row;
  const link = context.link,
    f = link?.filing;
  const detail = (v: number | null) => (v == null ? "—" : fmtCap(v));
  const signed = (v: number | null) => (v == null ? "—" : (v > 0 ? "+" : "") + fmtCap(v));
  return (
    <div className={s.readout}>
      <div className={s.formula}>
        {(
          [
            ["Pre-Money", d.pre],
            ["Post-Money", d.post],
            ["Change", price.implied],
            ["Round Size", d.size],
            ["Gap", price.gap],
          ] as const
        ).map(([key, n]) => (
          <div key={key}>
            <span>{key}</span>
            <strong
              className={key === "Gap" && price.mismatch ? s.alert : ""}
              title={n != null ? fmtMillions(n) + " million USD" : undefined}
            >
              {key === "Gap" ? signed(n) : detail(n)}
            </strong>
          </div>
        ))}
      </div>
      <p>
        <b>{priceGroups[price.group]}</b> · {fmtCap(price.threshold)} tolerance
        {price.gap !== null ? " · " + ((price.gap / d.size) * 100).toFixed(1) + "% of size" : ""}
      </p>
      {row.comparison && (
        <p>
          <b>Since {fmtDate(row.comparison.date)}</b> · Prior post {fmtCap(row.comparison.post)} → current pre{" "}
          {fmtCap(row.comparison.pre)} · {row.comparison.multiple.toFixed(2)}×. Prior recorded $100M+ round
          only. Share classes and intervening smaller rounds are unverified.
        </p>
      )}
      {context.split && (
        <p>
          <b>Both Components</b> · {detail(context.split.equity)} equity + {detail(context.split.other)} other
          proceeds = {detail(context.split.total)} · {signed(context.split.total - d.size)} vs. size. Verify
          both amounts belong to this close.
        </p>
      )}
      {context.notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
      {context.mentions.length > 0 && (
        <p>
          <b>Synopsis Terms</b> · {context.mentions.map((m) => m.term).join(" · ")}
        </p>
      )}
      {context.echoes.length > 0 && (
        <p>
          <b>Similar Numbers</b> · {context.echoes.map((x) => x.text).join(" · ")}
        </p>
      )}
      {context.components.map((c, i) => (
        <p key={i}>
          “{c.text}”
          {c.fits && (
            <b>
              {" "}
              · Near {c.equity ? "valuation increase" : "shortfall"} ·{" "}
              {fmtCap(Math.abs(c.amount - (c.equity ? price.implied! : -price.gap!)))} difference
            </b>
          )}
        </p>
      ))}
      {d.synopsis && (
        <details>
          <summary>Recorded Synopsis</summary>
          <p>{d.synopsis}</p>
        </details>
      )}
      {f && link ? (
        <div className={s.filing}>
          <div>
            <b>
              {f.name} · Form D{f.amendment ? "/A" : ""}
            </b>{" "}
            · {f.kind.join(" + ") || "Security type unspecified"}
          </div>
          <p>
            First sale {fmtDate(f.sale)} · Filed {fmtDate(f.filed)} · {f.versions}{" "}
            {f.versions === 1 ? "filing" : "filings"} in archive
          </p>
          <div className={s.numbers}>
            <span>
              Offered <b>{detail(f.offered)}</b>
            </span>
            <span>
              Sold <b>{detail(f.sold)}</b>
            </span>
          </div>
          <p>
            Candidate · {link.variant ? "Name variant" : "Normalized name"} · {Math.abs(link.days)} days from
            round{link.city ? " · Same city" : ""}
            {link.sold ? " · Sold near size" : ""}
            {link.offered ? " · Offered near size" : ""}
            {link.delta ? " · Sold near valuation change" : ""}
          </p>
          <p>
            Amounts can span multiple closings. Only the latest filing is shown. A dash means no numeric
            amount was provided.
          </p>
          <a href={archiveUrl(f)} target="_blank" rel="noreferrer">
            SEC Filing ↗
          </a>
          {f.first !== f.accession && (
            <a href={archiveUrl(f, f.first)} target="_blank" rel="noreferrer">
              First Archived Filing ↗
            </a>
          )}
        </div>
      ) : (
        <p>
          {filingStatus(status)}
          {status
            ? d.date.slice(0, 7) >
              status.through.slice(0, 4) + "-" + String(Number(status.through[5]) * 3).padStart(2, "0")
              ? " · Round after archive cutoff"
              : " · No unique candidate"
            : ""}
        </p>
      )}
    </div>
  );
}
