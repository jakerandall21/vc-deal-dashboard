import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Icon, download, type Props } from "./Atlas";
import { type Answer, type Line, dealLink } from "@/lib/ask";
import type { Deal } from "@/lib/types";
import { exact, minus, totalRows } from "@/lib/ledger";
import { fmtCap, fmtDate, fmtMillions, fmtN, fmtPct } from "@/lib/format";
import { issuerLinks } from "@/lib/evidence";
import { pricing, archiveUrl, filingLinks } from "@/lib/financing";
import { filingStatus, stated, useFilings } from "./views/Financing";
import { taxonomyVersion } from "@/lib/classification";
import {
  auditAnswer,
  exportEvidence,
  inspectIssuer,
  sourceLabels,
  type EvidenceBook,
  type EvidenceSide,
  type ExportMode,
} from "@/lib/askEvidence";
import s from "./AnswerEvidence.module.css";

type Details = { a: Answer; p: Props; close: () => void };
type Verified = Details & { book: EvidenceBook };
const money = (x: number) => (x < 0 ? "−" : "") + "$" + fmtMillions(Math.abs(x)) + "M";
const count = (n: number) => fmtN(n) + (n === 1 ? " Round" : " Rounds");

// Mount source-heavy content only after the user asks for it.
function Reveal({
  label,
  children,
  style = s.sub,
}: {
  label: ReactNode;
  children: ReactNode;
  style?: string;
}) {
  const [open, show] = useState(false);
  return (
    <details className={style} onToggle={(e) => show(e.currentTarget.open)}>
      <summary>
        <Icon name="right" />
        {label}
      </summary>
      {open && children}
    </details>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={s.fact}>
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}

// Require a selection before loading the protected local index. Never send a query to the SEC.
function Filing({ book, d, through }: { book: EvidenceBook; d: Deal; through: string }) {
  const status = useFilings();
  const match = useMemo(
    () => status && filingLinks(book.history, status.filings).get(d.id),
    [book, status, d.id],
  );
  if (!status) return <div role="status">{filingStatus(status)}</div>;
  const filing = match?.filing;
  if (!filing || filing.filed.slice(0, 7) > through)
    return <div>No unambiguous candidate in the covered period.</div>;
  return (
    <div className={s.note}>
      <a href={archiveUrl(filing)} target="_blank" rel="noreferrer">
        Form D · {fmtDate(filing.filed)} <Icon name="arrow" />
      </a>
      <div>
        {filing.name} · {filing.accession}
      </div>
      <Fact label="Amount Sold">{filing.sold === null ? "Unreported" : money(filing.sold)}</Fact>
      <Fact label="Offered">{filing.offered === null ? "Unreported" : money(filing.offered)}</Fact>
      <div>
        Possible match. A filing may include multiple closes. Neither amount enters the financing total.
      </div>
    </div>
  );
}

function RecordList({
  a,
  p,
  book,
  close,
  records,
  excluded = false,
  line,
}: Verified & { records: Deal[]; excluded?: boolean; line?: Line }) {
  const [limit, setLimit] = useState(5);
  const issuers = useMemo(() => issuerLinks(book.history), [book]);
  const { meta } = p.data;
  if (!records.length) return null;
  return (
    <div className={s.records}>
      {records.slice(0, limit).map((d) => {
        const before = d.m < a.plan.f.from;
        const through = meta.months[before && book.previous ? book.previous.cut.to : book.current.cut.to];
        const statements = (issuers.get(d.id) ?? []).filter((x) => x.date.slice(0, 7) <= through);
        const inside = !excluded || book.current.omitted.includes(d) || book.previous?.omitted.includes(d);
        const href = inside ? dealLink(meta, a.plan, d, a.selection.excludedIds) : null;
        const price = pricing(d);
        const source = line?.source?.id === d.id ? line.source : null;
        const role = a.plan.kind === "investors";
        return (
          <div key={d.id} className={s.record}>
            <div className={s.head}>
              {href ? (
                <Link
                  href={p.st.reviewSet ? href + "&reviews=" + encodeURIComponent(p.st.reviewSet) : href}
                  prefetch={false}
                  onClick={() => close()}
                >
                  {d.company} <Icon name="arrow" />
                </Link>
              ) : (
                <strong>{d.company}</strong>
              )}
              <strong>
                {d.est ? "Est. " : ""}
                {money(d.size)}
              </strong>
            </div>
            <div>
              {before ? "Prior · " : ""}
              {fmtDate(d.date)} · {d.series ? d.series + " · " : ""}Deal ID {d.id}
            </div>
            {a.plan.kind === "companies" && (
              <div>Company ID {d.companyId || "Unavailable · Unlinked Round"}</div>
            )}
            {role && <div>Lead · {d.leads || "Unavailable"}</div>}
            {role && !a.plan.leads && <div>Participants · {d.investors || "Unavailable"}</div>}
            {source && (
              <div className={s.citation}>
                <b>
                  {sourceLabels[source.field]} · {meta.runId}
                </b>
                <blockquote>“{source.quote}”</blockquote>
                <span>
                  Characters {source.start + 1}–{source.end} in the release field.
                </span>
              </div>
            )}
            {a.valuation && (
              <div className={s.note}>
                <Fact label="Pre-Money">{d.pre && d.pre > 0 ? money(d.pre) : "Unavailable"}</Fact>
                <Fact label="Post-Money">{d.post && d.post > 0 ? money(d.post) : "Unavailable"}</Fact>
                {price.gap !== null && <Fact label="Post − Pre − Size">{money(price.gap)}</Fact>}
              </div>
            )}
            {statements.map((x) => {
              const { status, valuationDelta, delta } = inspectIssuer(d, x);
              return (
                <div key={x.url + x.date} className={s.citation}>
                  <a href={x.url} target="_blank" rel="noreferrer">
                    {x.issuer} · {fmtDate(x.date)} <Icon name="arrow" />
                  </a>
                  <Fact label={x.label}>{stated(x)}</Fact>
                  {delta !== null ? (
                    <Fact label="Issuer − Recorded">{money(delta)}</Fact>
                  ) : (
                    <div>
                      Separate basis ·{" "}
                      {x.currency
                        ? "Source currency"
                        : x.component
                          ? "Investor component"
                          : "Qualified amount"}
                    </div>
                  )}
                  {x.valuation && x.basis && (
                    <Fact label={x.basis === "pre" ? "Issuer Pre-Money" : "Issuer Post-Money"}>
                      {fmtCap(x.valuation).replace("$", x.currency === "EUR" ? "€" : "$")}
                    </Fact>
                  )}
                  {valuationDelta !== null && (
                    <Fact label="Valuation Difference">{money(valuationDelta)}</Fact>
                  )}
                  <div>{x.note}</div>
                  <div>Accessed {fmtDate(x.accessed)}</div>
                  {(status === "different" || !!valuationDelta) && (
                    <div className={s.warning}>
                      The reported figures differ. The calculation uses PitchBook amounts.
                    </div>
                  )}
                </div>
              );
            })}
            <Reveal label="Check Form D">
              <Filing book={book} d={d} through={through} />
            </Reveal>
          </div>
        );
      })}
      {records.length > limit && (
        <button className={s.more} onClick={() => setLimit(limit + 20)}>
          Show More · {fmtN(records.length - limit)} Remaining
        </button>
      )}
    </div>
  );
}

function Control({ side, ...props }: Verified & { side: EvidenceSide }) {
  return (
    <div className={s.control}>
      <strong>{side.period}</strong>
      {props.a.plan.series && (
        <div className={s.note}>
          <Fact label={props.a.plan.series + " Matches"}>{exact(totalRows(side.matched))}</Fact>
          <Fact label="Series Unreported in Source Market">
            {count(side.eligible.filter((d) => !d.series).length)}
          </Fact>
        </div>
      )}
      <Fact label="Selected Records">{exact(side.selectedTotal)}</Fact>
      {side.other.n > 0 && <Fact label="Other Recorded Rounds">{exact(side.other)}</Fact>}
      {side.stageGap.n > 0 && <Fact label="Unmapped Stage">{exact(side.stageGap)}</Fact>}
      {side.outside.n > 0 && (
        <Fact label={side.low ? "Under $100M" : "Outside Records"}>{exact(side.outside)}</Fact>
      )}
      <Fact label="Selected Market">{exact(side.market)}</Fact>
      {side.excluded.n > 0 && <Fact label="Excluded in Market">{exact(side.excluded)}</Fact>}
      {side.outsideMarket.n > 0 && <Fact label="Outside Market">{exact(side.outsideMarket)}</Fact>}
      <Fact label="Global VC">{exact(side.global)}</Fact>
      {side.selected.length > 0 && (
        <Reveal label={"View " + count(side.selected.length)}>
          <RecordList {...props} records={side.selected} />
        </Reveal>
      )}
      <Reveal label={"Monthly Inputs · " + props.a.selection.cube.toUpperCase()}>
        <div className={s.note}>
          Gross amounts before exclusions.{" "}
          {side.industries.length
            ? "Source Cells use the " +
              side.industries[0].cube.toUpperCase() +
              " industry split, checked against these inputs."
            : "Export cells for exact source coordinates."}
        </div>
        {side.monthly.map((r) => (
          <Fact key={r.month} label={r.month}>
            {exact(r.total)}
          </Fact>
        ))}
      </Reveal>
    </div>
  );
}

function Evidence({ a, p, close, book }: Verified) {
  const props = { a, p, close, book };
  const v = a.valuation;
  const [error, report] = useState("");
  const { current, previous, exclusions } = book;
  const save = (mode: ExportMode) => {
    try {
      download(exportEvidence(p.data, a, mode), "atlas-" + mode + "-" + a.selection.release);
      report("");
    } catch {
      report("The source check failed. Please rerun the question.");
    }
  };
  const sample = v?.middleIds.map((id) => book.source.get(id)!);
  return (
    <div className={s.panel}>
      <div className={s.label}>
        {a.selection.release} · Taxonomy {taxonomyVersion} · USD
      </div>
      {p.data.meta.pulledOn && (
        <div className={s.label}>
          PitchBook · Pulled {fmtDate(p.data.meta.pulledOn)} · Through {p.data.meta.dataEnd}
        </div>
      )}
      <div className={s.note}>{a.basis}</div>
      {v && a.plan.kind === "pricing" && sample?.length && v.median !== null ? (
        <div className={s.control}>
          <strong>Middle {sample.length === 1 ? "Observation" : "Observations"}</strong>
          <Fact label="Positive Values">
            {fmtN(v.pricedIds.length)} of {fmtN(current.selected.length)}
          </Fact>
          <Fact label="Median">
            {sample.length === 1
              ? money(v.median)
              : "(" + sample.map((d) => money(d.post!)).join(" + ") + ") ÷ 2 = " + money(v.median)}
          </Fact>
          <RecordList {...props} records={sample} />
        </div>
      ) : null}
      {v && a.plan.kind === "flags" && (
        <div className={s.control}>
          <Fact label="With Both Valuations">{count(v.pairedIds.length)}</Fact>
          <Fact label="Above Tolerance">{count(v.flaggedIds.length)}</Fact>
        </div>
      )}
      {exclusions.length > 0 && (
        <div className={s.control}>
          <strong>Excluded · {count(exclusions.length)}</strong>
          <RecordList {...props} records={exclusions} excluded />
        </div>
      )}
      <Control {...props} side={current} />
      {previous && <Control {...props} side={previous} />}
      {a.then && (
        <Fact label={a.selection.recordOnly ? "Change in Selected Rounds" : "Change in Selected Market"}>
          {exact(minus(a.now, a.then))}
        </Fact>
      )}
      <div className={s.exports}>
        <button onClick={() => save("results")}>
          Export Results <Icon name="export" />
        </button>
        {(current.selected.length > 0 || !!previous?.selected.length) && (
          <button onClick={() => save("selection")}>Selected IDs</button>
        )}
        {(current.matched.length > current.selected.length ||
          (previous && previous.matched.length > previous.selected.length)) && (
          <button onClick={() => save("matches")}>All Matches</button>
        )}
        <button onClick={() => save("cells")}>Source Cells</button>
      </div>
      {error && <div role="alert">{error}</div>}
    </div>
  );
}

function Checked({ line, ...props }: Details & { line?: Line }) {
  const { p, a } = props;
  const audit = useMemo(() => auditAnswer(p.data, a), [p.data, a]);
  if (!audit.valid) return <div role="alert">{audit.reason}</div>;
  const { book } = audit;
  if (!line) return <Evidence {...props} book={book} />;
  if (a.plan.kind === "industries" && book.previous) {
    return (
      <div className={s.panel}>
        <div className={s.note}>Industry capital ÷ selected capital. Change uses unrounded shares.</div>
        {[book.current, book.previous].map((side) => {
          const g = side.industries.find((d) => d.name === line.name)!;
          return (
            <div key={side.period} className={s.control}>
              <strong>
                {side.period} · {g.cube.toUpperCase()}
              </strong>
              {g.excluded.n > 0 && <Fact label="Excluded From Industry">{exact(g.excluded)}</Fact>}
              <Fact label={g.name}>{exact(g.net)}</Fact>
              <Fact label="Selected Market">{exact(side.market)}</Fact>
              <Fact label="Capital Share">{fmtPct(g.share, 3)}</Fact>
            </div>
          );
        })}
        <Fact label="Share Change">{line.amount}</Fact>
      </div>
    );
  }
  if (a.plan.kind === "market" || (a.plan.kind === "drivers" && !book.previous)) {
    const side = line.name === book.current.period ? book.current : book.previous!;
    return (
      <div className={s.panel}>
        <Control {...props} side={side} book={book} />
      </div>
    );
  }
  if (a.plan.kind === "drivers" && !line.ids?.length && book.previous) {
    const current = minus(book.current.market, book.current.selectedTotal);
    const previous = minus(book.previous.market, book.previous.selectedTotal);
    return (
      <div className={s.panel}>
        <div className={s.note}>
          Selected market minus recorded rounds. No individual deal IDs are available for this remainder.
        </div>
        <Fact label={book.current.period}>{exact(current)}</Fact>
        <Fact label={book.previous.period}>{exact(previous)}</Fact>
        <Fact label="Change">{exact(minus(current, previous))}</Fact>
      </div>
    );
  }
  const records = [...(line.ids ?? []), ...(line.priorIds ?? [])].map((id) => book.source.get(id)!);
  const quoteId = line.source?.id;
  if (quoteId) records.sort((x, y) => Number(y.id === quoteId) - Number(x.id === quoteId));
  if (!records.length) return <Evidence {...props} book={book} />;
  const current = records.filter((d) => d.m >= a.plan.f.from);
  const previous = records.filter((d) => d.m < a.plan.f.from);
  return (
    <div className={s.panel}>
      {a.plan.kind === "investors" && (
        <div className={s.note}>
          Each round counts once for this name. Amounts represent entire financings. Individual checks are
          unavailable.
        </div>
      )}
      {line.priorIds && book.previous && (
        <>
          <Fact label={book.current.period}>{current.length} rounds</Fact>
          <Fact label={book.previous.period}>{previous.length} rounds</Fact>
        </>
      )}
      {a.plan.kind === "drivers" && (
        <>
          <Fact label="Selected">{exact(totalRows(current))}</Fact>
          <Fact label="Prior">{exact(totalRows(previous))}</Fact>
        </>
      )}
      <RecordList {...props} records={records} book={book} line={line} />
    </div>
  );
}

export function AnswerEvidence(props: Details) {
  return (
    <Reveal label="Sources & Calculation" style={s.main}>
      <Checked {...props} />
    </Reveal>
  );
}
export function ClaimEvidence({ line, ...props }: Details & { line: Line }) {
  const n =
    props.a.plan.kind === "market" || (props.a.plan.kind === "drivers" && !props.a.then)
      ? 0
      : (line.ids?.length ?? 0) + (line.priorIds?.length ?? 0);
  const label = n ? (n === 1 ? "View Source" : "View " + fmtN(n) + " Sources") : "View Calculation";
  return (
    <Reveal label={label} style={s.claim}>
      <Checked {...props} line={line} />
    </Reveal>
  );
}
