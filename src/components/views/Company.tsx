import { CompanyContext } from "./DataQuality";
import { RoundEvidence } from "./Evidence";
import { parties } from "@/lib/research";
import { ProfileTools } from "./People";
import { Fragment, type ReactNode } from "react";
import { fmtCap, fmtDate } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import { segmentEvidence, segments, software, tagEvidence } from "@/lib/classification";
import type { Deal } from "@/lib/types";
import { totalRows } from "@/lib/ledger";
import { pages } from "../state";
import { Icon, type Props } from "../Atlas";
import interior from "./Interior.module.css";

// Neutral geometric identifiers, never fetched company logos.
export function Mark({ deal }: { deal: Deal }) {
  const n = Array.from(deal.companyId || deal.id).reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 0);
  const color = ["#005846", "#c74c32", "#2c6693", "#856096", "#207c75", "#b06233", "#404a8b"][n % 7];
  return (
    <svg className="mark" viewBox="0 0 36 36" fill={color} aria-hidden>
      {n % 4 === 0 ? (
        Array.from({ length: 12 }, (_, i) => (
          <rect key={i} x={16} y={1} width={4} height={15} rx={1} transform={`rotate(${30 * i} 18 18)`} />
        ))
      ) : n % 4 === 1 ? (
        <path d="M1 32 11 4h6L7 32zm10 0L21 4h6L17 32zm10 0L31 4l4 13-6 15Z" />
      ) : n % 4 === 2 ? (
        <path d="M2 18Q2 2 18 2H34Q34 18 18 18ZM2 34Q2 18 18 18H34Q34 34 18 34Z" />
      ) : (
        <path d="M18 0 36 18 18 36 0 18ZM7 18l11 11 11-11L18 7Z" fillRule="evenodd" />
      )}
    </svg>
  );
}
function pairs(items: Record<string, ReactNode>) {
  return (
    <dl>
      {Object.entries(items).map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value || "Not supplied"}</dd>
        </div>
      ))}
    </dl>
  );
}
function website(raw: string | null) {
  if (!raw) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw);
    return (
      <a href={url.href} target="_blank" rel="noreferrer">
        {url.hostname}
      </a>
    );
  } catch {
    return null;
  }
}
export function Company({ props, deal, list, all }: { props: Props; deal: Deal; list: Deal[]; all: Deal[] }) {
  const { data, st, set } = props,
    { meta } = data;
  const same = (d: Deal) => (deal.companyId ? d.companyId === deal.companyId : d.id === deal.id);
  const history = (data.history ?? data.deals ?? [])
    .filter(same)
    .sort((a, b) => b.date.localeCompare(a.date));
  const inScope = all.filter(same),
    selected = totalRows(inScope);
  const r = history.find((d) => d.id === st.round) ?? deal;
  const outside = !inScope.some((x) => x.id === r.id);
  const max = Math.max(...history.map((d) => d.size));
  const i = list.findIndex((d) => d.id === deal.id);
  const prev = list
      .slice(0, i)
      .reverse()
      .find((d) => !same(d)),
    next = list.slice(i + 1).find((d) => !same(d));
  const leaf = meta.leaves[r.leaf],
    soft = software(meta, leaf.id),
    evidence = segmentEvidence(r),
    rule = evidence.decision;
  const back =
    st.origin === "explore"
      ? "explore"
      : st.origin === "industries"
        ? "industries"
        : st.origin === "overview"
          ? "overview"
          : "deals";
  return (
    <>
      {st.round && st.round !== r.id && (
        <p role="alert">That round is unavailable for this company. Showing the selected deal.</p>
      )}
      {outside && (
        <p className="warning" role="status">
          Viewing {fmtDate(r.date)} outside the selected records. The market filters above are unchanged.{" "}
          <button className="txt" onClick={() => set({ round: null }, true)}>
            Return to Selected Round
          </button>
        </p>
      )}
      <div className="profilebar">
        <button
          onClick={() => {
            if (back === "explore" && st.returnView) {
              const params = new URLSearchParams(st.returnView);
              if (
                params.get("v") === "explore" &&
                params.get("chart") === "rolling" &&
                !params.has("returnView")
              ) {
                window.history.pushState(null, "", "/?" + params.toString());
                requestAnimationFrame(() => document.getElementById("round-attribution")?.scrollIntoView());
                return;
              }
            }
            set({
              deal: null,
              origin: null,
              ...(back === "deals"
                ? { page: st.desk === "rounds" && i >= st.topN ? Math.floor(i / st.topN) + 1 : null }
                : { v: back, ...(back === "overview" && st.backTheme ? { theme: st.backTheme } : {}) }),
            });
          }}
        >
          <Icon name="left" />
          Back to {back === "deals" && st.desk === "investors" ? st.investor : pages[back]}
        </button>
        <div>
          <button
            aria-label="Previous Company"
            disabled={!prev}
            onClick={() => set({ deal: prev?.id }, true)}
          >
            <Icon name="left" />
          </button>
          <button aria-label="Next Company" disabled={!next} onClick={() => set({ deal: next?.id }, true)}>
            <Icon name="arrow" />
          </button>
        </div>
      </div>
      <section className={`identity ${interior.identity}`}>
        <Mark deal={deal} />
        <div>
          <div className={interior.heading}>
            <h1>{deal.company}</h1>
            <ProfileTools p={props} deal={deal} />
          </div>
          {new Set(history.map((d) => d.company)).size > 1 && (
            <p>
              Also recorded as{" "}
              {Array.from(new Set(history.map((d) => d.company)))
                .filter((n) => n !== deal.company)
                .join(" · ")}{" "}
              · Same Company ID
            </p>
          )}
          {deal.desc && <p>{deal.desc}</p>}
        </div>
      </section>
      <div className="profilecols">
        <section
          data-chart={deal.company + " · Round Details"}
          data-scope={outside ? "Outside Selected Records" : undefined}
          className="roundhero"
          aria-live="polite"
        >
          <div className="roundname">
            <h2>{r.series || r.type}</h2>
            <span>{fmtDate(r.date)}</span>
          </div>
          <div className="amount">{fmtCap(r.size)}</div>
          {r.est && <p className="estimate">Estimated Round Size</p>}
          {!inScope.some((d) => d.id === r.id) && <div className="outside">Outside the Selected Scope</div>}
          {pairs({
            Stage: r.stage === null ? r.type : meta.stages[r.stage].name,
            "Post-Money": r.post !== null ? fmtCap(r.post) : null,
            "Lead Investors":
              r.leads &&
              parties(r.leads).map((name) => (
                <button
                  key={name}
                  className="txt"
                  onClick={() => props.inspect({ kind: "investor", id: name })}
                >
                  {name}
                </button>
              )),
            "All Investors":
              r.investors &&
              parties(r.investors).map((name) => (
                <button
                  key={name}
                  className="txt"
                  onClick={() => props.inspect({ kind: "investor", id: name })}
                >
                  {name}
                </button>
              )),
          })}
        </section>
        <section
          className="history"
          data-history="all"
          data-scope={
            `All Recorded ${fmtCap(meta.dealFloor)}+ Rounds · ` +
            monthLabel(meta.months[0]) +
            " to " +
            monthLabel(meta.dataEnd) +
            " · Before Filters and Exclusions"
          }
          data-chart={deal.company + " · Funding History"}
        >
          <div className="row">
            <h2>Funding History</h2>
            <span>{fmtCap(totalRows(history).cap)} recorded</span>
          </div>
          <p>
            All {fmtCap(meta.dealFloor)}+ rounds since {monthLabel(meta.months[0])} · before filters and
            exclusions
            <span className={interior.selected} data-no-export>
              <strong>
                {fmtCap(selected.cap)} in {selected.n} {selected.n === 1 ? "round" : "rounds"}
              </strong>{" "}
              in selection
              {st.desk === "investors" && st.investor
                ? ` · ${st.role === "leads" ? "Led by" : "With"} ${st.investor}`
                : ""}
            </span>
          </p>
          <div className="events">
            {history.map((d) => (
              <button key={d.id} aria-pressed={d.id === r.id} onClick={() => set({ round: d.id }, true)}>
                <span>{monthLabel(meta.months[d.m])}</span>
                <b>{d.series || d.type}</b>
                <i>
                  <u style={{ width: (100 * d.size) / max + "%" }} />
                </i>
                <strong>
                  {fmtCap(d.size)}
                  {d.est && <small>Estimated</small>}
                </strong>
              </button>
            ))}
          </div>
        </section>
      </div>
      <RoundEvidence p={props} d={r} />
      <CompanyContext p={props} d={r} />
      <section className="about">
        <h2>Company Profile</h2>
        {pairs({
          Headquarters: [deal.city, deal.country].filter(Boolean).join(", "),
          Founded: deal.founded,
          Industry: meta.branches.find((b) => b.id === leaf.branch)?.name,
          "Sub-Industry": leaf.name,
          ...(soft
            ? {
                Segment: segments.find((s) => s.id === rule.id)?.name,
                "Evidence Strength": evidence.strength,
              }
            : {}),
          Themes:
            tagEvidence(r)
              .map((t) => t.name + " (" + t.source + " · " + t.text + ")")
              .join(" · ") || "No matches",
          Website: website(deal.website),
        })}
      </section>
      <details className="source">
        <summary>Round Details and Classification</summary>
        <p>{r.synopsis}</p>
        <dl>
          {Object.entries({
            "PitchBook Deal": r.id,
            Company: r.companyId,
            Type: r.type,
            "Size ($M)": r.size,
            "Pre-Money ($M)": r.pre,
            "Raised to Date ($M, All Rounds)": r.raisedToDate,
            Code: r.code,
            Rule: meta.codeMap.find((c) => c.code === r.code)?.rule,
            Verticals: r.verticals,
            "Emerging Spaces": r.spaces,
            Keywords: r.keywords,
            "Segment Evidence": soft ? [rule.source, rule.term].filter(Boolean).join(" · ") : null,
          }).map(
            ([k, v]) =>
              v != null && (
                <Fragment key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </Fragment>
              ),
          )}
        </dl>
      </details>
    </>
  );
}
