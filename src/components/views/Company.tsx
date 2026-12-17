import { CompanyContext } from "./DataQuality";
import { companyLeadership, LeadershipProfile } from "./Leadership";
import { RoundEvidence } from "./Evidence";
import { companies, companyKey, parties, participants } from "@/lib/research";
import { useLibrary } from "../Library";
import { useTeam } from "../useTeam";
import { ProfileTools } from "./People";
import { Fragment, type ReactNode } from "react";
import { fmtCap, fmtDate } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import { segmentEvidence, segments, software, tagEvidence } from "@/lib/classification";
import type { Deal } from "@/lib/types";
import { totalRows } from "@/lib/ledger";
import { pages } from "../state";
import { Icon, Picker, type Props } from "../Atlas";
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
function jumpToSection(id: string) {
  if (!id) return;
  const section = document.getElementById(id);
  section?.focus({ preventScroll: true });
  section?.scrollIntoView({ block: "start" });
}

export function Company({ props, deal, list, all }: { props: Props; deal: Deal; list: Deal[]; all: Deal[] }) {
  const { data, st, set } = props,
    { meta } = data;
  const leadership = companyLeadership(props, deal);
  const same = (d: Deal) => (deal.companyId ? d.companyId === deal.companyId : d.id === deal.id);
  const history = (data.history ?? data.deals ?? [])
    .filter(same)
    .sort((a, b) => b.date.localeCompare(a.date));
  const inScope = all.filter(same),
    selectedIds = new Set(inScope.map((d) => d.id)),
    selected = totalRows(inScope);
  const r = history.find((d) => d.id === st.round) ?? deal;
  const outside = !selectedIds.has(r.id);
  const max = Math.max(...history.map((d) => d.size));
  const { watched } = useLibrary(props);
  const shared = st.desk === "watch" && !!st.space;
  const team = useTeam(shared);
  const space = team.data?.spaces.find((x) => x.id === st.space && !x.archived);
  const ids =
    st.desk === "compare" ? st.peers : shared ? (space?.watched ?? []) : st.desk === "watch" ? watched : null;
  // Comparison and watchlist buttons open the latest eligible row for each
  // selected ID. Navigation must follow those buttons in the same order.
  let navigation = list;
  if (ids) {
    const byID = new Map(companies(all).map((c) => [c.id, c.latest]));
    navigation = [...new Set(ids)].flatMap((id) => byID.get(id) ?? []);
  }
  const i = navigation.findIndex((d) =>
    ids || st.desk === "companies" ? companyKey(d) === companyKey(deal) : d.id === deal.id,
  );
  const prev =
    i > 0
      ? navigation
          .slice(0, i)
          .reverse()
          .find((d) => !same(d))
      : undefined;
  const next = i >= 0 ? navigation.slice(i + 1).find((d) => !same(d)) : undefined;
  const leads = parties(r.leads);
  const otherNames = participants(r).filter((name) => !leads.includes(name));
  const capped = leads.length >= 12 || parties(r.investors).length >= 40;
  const investorButtons = (items: string[]) =>
    items.length
      ? items.map((name, index) => (
          <Fragment key={name}>
            {index > 0 && " · "}
            <button className="txt" onClick={() => props.inspect({ kind: "investor", id: name })}>
              {name}
            </button>
          </Fragment>
        ))
      : null;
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
  const backLabel =
    back !== "deals"
      ? pages[back]
      : st.desk === "investors"
        ? st.investor || "Investors"
        : st.desk === "leadership"
          ? "Leadership"
          : st.desk === "watch"
            ? "Watchlist"
            : st.desk === "compare"
              ? "Comparison"
              : pages.deals;
  return (
    <>
      {shared && team.error && <p role="alert">{team.error}</p>}
      {shared && team.data && !ids?.includes(companyKey(deal)) && (
        <p role="status">This company is no longer on the team watchlist.</p>
      )}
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
                ? {
                    page:
                      ["rounds", "companies"].includes(st.desk) && i >= st.topN
                        ? Math.floor(i / st.topN) + 1
                        : null,
                  }
                : { v: back, ...(back === "overview" && st.backTheme ? { theme: st.backTheme } : {}) }),
            });
          }}
        >
          <Icon name="left" />
          Back to {backLabel}
        </button>
        <div>
          <div className={interior.jump}>
            <Picker
              label="Jump To Company Section"
              value=""
              choices={{
                "": "Jump To",
                "company-round": "Selected Round",
                "company-funding": "Funding History",
                ...(leadership ? { "company-leadership": "Leadership" } : {}),
                "company-evidence": "Round Evidence",
                "company-about": "Company Profile",
              }}
              onChange={jumpToSection}
            />
          </div>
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
          {!deal.companyId && <p>Company ID unavailable. Only this round can be linked.</p>}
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
            <h2 tabIndex={-1} id="company-round">
              {r.series || r.type}
            </h2>
            <span>{fmtDate(r.date)}</span>
          </div>
          <div className="amount">{fmtCap(r.size)}</div>
          {r.est && <p className="estimate">Estimated Round Size</p>}
          {outside && <div className="outside">Outside the Selected Scope</div>}
          {pairs({
            Stage: r.stage === null ? "Unmapped" : meta.stages[r.stage].name,
            "Post-Money": r.post != null && r.post > 0 ? fmtCap(r.post) : null,
            "Lead Investors": investorButtons(leads),
            "Other Named Investors": investorButtons(otherNames),
          })}
          {capped && (
            <p className="small">The reported investor list reached a source limit and may be incomplete.</p>
          )}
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
            <h2 tabIndex={-1} id="company-funding">
              Funding History
            </h2>
            <span>{fmtCap(totalRows(history).cap)} recorded</span>
          </div>
          <p>
            Recorded {fmtCap(meta.dealFloor)}+ rounds · {monthLabel(meta.months[0])} to{" "}
            {monthLabel(meta.dataEnd)} · before filters and exclusions
            <span className={interior.selected} data-no-export>
              <strong>
                {fmtCap(selected.cap)} in {selected.n} {selected.n === 1 ? "round" : "rounds"}
              </strong>{" "}
              in selection
              {st.desk === "companies" && st.find.trim() && " · Matching “" + st.find.trim() + "”"}
              {st.desk === "investors" && st.investor
                ? ` · ${st.role === "leads" ? "Led by" : "With"} ${st.investor}`
                : ""}
            </span>
          </p>
          {history.some((d) => !selectedIds.has(d.id)) && (
            <div className={interior.historyKey}>
              <span>In Selection</span>
              <span>Outside Selection</span>
            </div>
          )}
          <div className="events">
            {history.map((d) => (
              <button
                key={d.id}
                aria-pressed={d.id === r.id}
                data-outside={!selectedIds.has(d.id) || undefined}
                title={selectedIds.has(d.id) ? "In Selection" : "Outside Selection"}
                onClick={() => {
                  set({ round: d.id }, true);
                  if (window.matchMedia("(max-width: 640px)").matches) {
                    requestAnimationFrame(() => jumpToSection("company-round"));
                  }
                }}
              >
                <span title={fmtDate(d.date)}>
                  {monthLabel(meta.months[d.m])}
                  <small className="sr-only">
                    {selectedIds.has(d.id) ? "In Selection" : "Outside Selection"}
                  </small>
                </span>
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
      {leadership && <LeadershipProfile p={props} profile={leadership} />}
      <RoundEvidence p={props} d={r} />
      <CompanyContext p={props} d={r} />
      <section className="about">
        <h2 tabIndex={-1} id="company-about">
          Company Profile
        </h2>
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
            "Size Estimated": r.est ? "Yes" : "Not flagged",
            "Pre-Money ($M)": r.pre,
            "Post-Money ($M)": r.post,
            "Reported Raised to Date ($M)": r.raisedToDate,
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
