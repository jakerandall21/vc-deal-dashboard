"use client";
import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { breadcrumb, capText, companyDeals, companyProfile, monthLabel, parseCompanyId, scopeHref, segmentInfo, type Coverage, type DealView, type Scope } from "@/lib/v2";
import { ChartFrame, TimeColumns, timeColumnsTable, type TimePoint } from "@/components/viz";
import { measureFormats } from "../charts";
import { useData } from "../DataProvider";
import { useGlobalState } from "../useGlobalState";
import { Breadcrumb, CoverageTag, TableScroll } from "../Annotations";
import { NotFound, Pending, useDocumentTitle } from "../common";
import { sizeText } from "../tables";
import { cap, count, dayLabel } from "../fmt";
import p from "../page.module.css";
import t from "../table.module.css";

const shortDate = (iso: string) => {
  const [y, m] = iso.split("-");
  return monthLabel(`${y}-${m}`);
};

/** Rounds in date order as columns sized by amount. Columns are rounds, not calendar periods; each label carries the date. */
function RoundsTimeline({ name, rounds, coverage, prelimFrom }: { name: string; rounds: DealView[]; coverage: Coverage; prelimFrom: number }) {
  const data: TimePoint[] = rounds.map((v) => ({
    key: v.deal.id,
    label: shortDate(v.deal.date),
    longLabel: `${dayLabel(v.deal.date)}, ${v.stageName}${v.deal.series ? ` ${v.deal.series}` : ""}${v.deal.est ? ", PitchBook estimate" : ""}`,
    value: v.deal.size,
    preliminary: prelimFrom >= 0 && v.deal.m >= prelimFrom,
  }));
  const f = measureFormats("cap", Math.max(0, ...data.map((d) => d.value)));
  let hi = 0;
  data.forEach((d, i) => d.value > data[hi].value && (hi = i));
  const n = rounds.length;
  const first = rounds[0].deal.date;
  const last = rounds[n - 1].deal.date;
  const title = n === 1 ? `One round of ${cap(data[0].value)} in ${shortDate(first)}` : `${count(n)} rounds from ${shortDate(first)} to ${shortDate(last)}, the largest ${cap(data[hi].value)} in ${shortDate(rounds[hi].deal.date)}`;
  const summary = `${name} raised ${data.map((d) => `${cap(d.value)} on ${d.longLabel}`).join("; ")}.`;
  return (
    <ChartFrame
      headingLevel={3}
      title={title}
      subtitle="Each column is one round in date order, USD. Column spacing does not show the time between rounds."
      coverage={<CoverageTag coverage={coverage} inline />}
      summary={summary}
      table={timeColumnsTable({ data, periodHeader: "Round", valueHeader: "Size", formatValue: cap })}
    >
      <TimeColumns data={data} label={`Rounds of ${name} by size`} valueName="Size" formatValue={cap} formatAxis={f.axis} axisUnit={f.unit} valueLabels="max-and-last" height={200} markNoun="rounds" />
    </ChartFrame>
  );
}

/** /company/[companyId]: profile, classification, $100M+ rounds (each row id="deal-<id>") and investors. */
export function CompanyView() {
  const d = useData();
  const ds = d.status === "ready" ? d.ds : null;
  const url = useGlobalState(ds);
  const params = useParams<{ companyId: string }>();
  const rawId = params?.companyId ?? "";
  const scope = useMemo(() => (ds ? parseCompanyId(ds, rawId) : null), [ds, rawId]);
  const companyId = scope && scope.kind === "company" ? scope.companyId : null;
  const profile = useMemo(() => (ds && companyId ? companyProfile(ds, companyId) : null), [ds, companyId]);
  const rounds = useMemo(() => (ds && companyId ? companyDeals(ds, companyId) : []), [ds, companyId]);
  useDocumentTitle(ds?.index ? (profile ? `${profile.name} | Company` : "Not found | Company") : null);

  // The page renders after the data loads, so the browser's own jump to #deal-<id> has
  // already happened against an empty page. Jump once the rounds table exists.
  useEffect(() => {
    if (!profile) return;
    const h = window.location.hash.slice(1);
    if (!h) return;
    const el = document.getElementById(decodeURIComponent(h));
    if (el) el.scrollIntoView({ block: "center" });
  }, [profile]);

  if (!ds || !url.state) return <Pending />;
  if (!ds.index) return <Pending title="Company" />;
  if (!scope || !profile)
    return <NotFound title="This company is not in the data" text={`No deal row of ${capText(ds.meta.dealFloor)} or more has the company ID "${rawId}".`} back={url.href("/companies")} backLabel="Go to Companies and deals" />;

  const state = url.state;
  const floor = capText(ds.meta.dealFloor);
  const crumbs = breadcrumb(ds, scope, state);
  const branchScope: Scope = { kind: "branch", branch: profile.branch.id };
  const leafScope: Scope = { kind: "leaf", leaf: profile.leaf.id };
  const seg = profile.segment ? segmentInfo(ds.meta.dealFloor)[profile.segment] : null;

  return (
    <div className={p.grid}>
      <div className={p.pageHead}>
        <Breadcrumb crumbs={crumbs} />
        <h1>{profile.name}</h1>
        {profile.desc && <p className={p.lede}>{profile.desc}</p>}
        <dl className={p.facts}>
          <dt>Headquarters</dt>
          <dd>{profile.hq ?? "Not known"}</dd>
          <dt>Founded</dt>
          <dd>{profile.founded ?? "Not known"}</dd>
          <dt>Website</dt>
          <dd>
            {profile.websiteHref ? (
              <a href={profile.websiteHref} rel="noreferrer" target="_blank">
                {profile.website}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : (
              "Not known"
            )}
          </dd>
          <dt>Raised in {floor}+ rounds</dt>
          <dd>
            {cap(profile.total.cap)} in {profile.total.n === 1 ? "1 round" : `${count(profile.total.n)} rounds`}
          </dd>
          <dt>Raised to date</dt>
          <dd>{profile.raisedToDate === null ? "Not reported" : `${cap(profile.raisedToDate)}, all round sizes, as PitchBook reports it on the latest round`}</dd>
        </dl>
      </div>

      <section className={`${p.panel} ${p.half}`} aria-labelledby="classification">
        <h2 id="classification">Classification</h2>
        <dl className={p.facts}>
          <dt>Branch</dt>
          <dd>
            <Link href={scopeHref(ds, branchScope, state)}>{profile.branch.name}</Link>
          </dd>
          <dt>Leaf</dt>
          <dd>
            <Link href={scopeHref(ds, leafScope, state)}>{profile.leaf.name}</Link>
          </dd>
          <dt>Segment</dt>
          <dd>
            {seg && profile.segment ? (
              <Link href={scopeHref(ds, { kind: "segment", leaf: profile.leaf.id, segment: profile.segment }, state)}>{seg.name}</Link>
            ) : (
              "Rounds fall in both segments: some carry the AI and machine learning vertical, some do not"
            )}
          </dd>
          <dt>PitchBook industry code</dt>
          <dd>
            {profile.code}
            {profile.codeRule ? <span className={t.flag}> ({profile.codeRule})</span> : null}
          </dd>
          <dt>Verticals</dt>
          <dd>
            {profile.verticals.length ? (
              <ul className={p.inlineList}>
                {profile.verticals.map((v) => (
                  <li key={v}>
                    <Link href={scopeHref(ds, { kind: "theme", vertical: v }, state)}>{v}</Link>
                  </li>
                ))}
              </ul>
            ) : (
              "None tagged"
            )}
          </dd>
          <dt>Keywords</dt>
          <dd>{profile.keywords.length ? profile.keywords.join(", ") : "None listed"}</dd>
        </dl>
      </section>

      <section className={`${p.panel} ${p.half}`} aria-labelledby="investors">
        <h2 id="investors">Investors</h2>
        {profile.investors.length ? (
          <TableScroll label="Investors across rounds" tall={profile.investors.length > 12}>
            <table className={`${t.table} ${t.sticky}`}>
              <caption>Investors in {profile.name}&rsquo;s rounds of {floor} or more, most rounds first</caption>
              <thead>
                <tr>
                  <th scope="col">Investor</th>
                  <th scope="col" className={t.n}>
                    Rounds
                  </th>
                  <th scope="col" className={t.n}>
                    Rounds led
                  </th>
                </tr>
              </thead>
              <tbody>
                {profile.investors.map((i) => (
                  <tr key={i.name}>
                    <th scope="row">{i.name}</th>
                    <td className={t.n}>{count(i.rounds)}</td>
                    <td className={t.n}>{count(i.led)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        ) : (
          <p className={p.status}>No investors are disclosed.</p>
        )}
      </section>

      <section className={p.panel} aria-labelledby="rounds">
        <h2 id="rounds">Rounds of {floor} or more</h2>
        <p className={p.status}>Rounds below {floor} are not in the data. All rounds are shown, whatever the period.</p>
        <div className={p.miniChart} data-chart-slot="company-timeline" data-panel="timeline">
          <RoundsTimeline name={profile.name} rounds={rounds} coverage={profile.coverage} prelimFrom={ds.meta.months.indexOf(ds.meta.preliminaryFrom)} />
        </div>
        <TableScroll label="Rounds table">
          <table className={t.table}>
            <caption>Rounds of {floor} or more, oldest first. Sizes marked estimate are PitchBook estimates.</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col" className={t.n}>
                  Size
                </th>
                <th scope="col">Stage and series</th>
                <th scope="col" className={t.n}>
                  Valuation
                </th>
                <th scope="col">Lead investors</th>
                <th scope="col">All investors</th>
              </tr>
            </thead>
            <tbody>
              {rounds.map((v) => (
                <tr key={v.deal.id} id={v.anchor} className={p.target}>
                  <th scope="row" className={t.nowrap}>
                    {dayLabel(v.deal.date)}
                  </th>
                  <td className={t.n}>{sizeText(v.deal)}</td>
                  <td>
                    {v.stageName}
                    {v.deal.series ? `, ${v.deal.series}` : ""}
                    <span className={t.flag}> ({v.deal.type})</span>
                  </td>
                  <td className={t.n}>
                    {v.deal.post !== null ? `${cap(v.deal.post)} post-money` : "Not disclosed"}
                    {v.deal.pre !== null ? <span className={t.flag}> ({cap(v.deal.pre)} pre-money)</span> : null}
                  </td>
                  <td className={t.wrap}>{v.deal.leads ?? "Not disclosed"}</td>
                  <td className={t.wrap}>{v.deal.investors ?? "Not disclosed"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </section>
    </div>
  );
}
