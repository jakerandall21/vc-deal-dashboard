"use client";
import { useMemo, useState } from "react";
import { exact, sum, type Data, type auditCoverage } from "@/lib/ledger";
import { fmtMillions, fmtCap, fmtN } from "@/lib/format";
import { lensLabels, scenarioChecks } from "@/lib/surface";
import type { Filters } from "@/lib/types";
import { rangeText } from "./util";
import { monthLabel } from "@/lib/query";

import s from "../dash.module.css";
import { segments, themes, taxonomyVersion } from "@/lib/classification";

const STATUS: Record<string, [string, string]> = {
  pass: ["Pass", s.pass],
  flag: ["Flag", s.flagT],
  fail: ["Fail", s.failT],
};

const CUBE_NAME: Record<string, string> = {
  it: "Industry by Stage",
  ig: "Industry by Geography",
  is: "Industry by Size Band",
  tgs: "Stage by Geography by Band",
};

export function Methods({
  data,
  cubeIssues,
  coverage,
  f,
}: {
  f: Filters;
  data: Data;
  cubeIssues: number;
  coverage: ReturnType<typeof auditCoverage>;
}) {
  const { meta, deals } = data;
  const { issues, gaps } = coverage;
  const [q, setQ] = useState("");
  const leafName = useMemo(() => new Map(meta.leaves.map((l) => [l.id, l.name])), [meta.leaves]);
  const branchName = useMemo(() => new Map(meta.branches.map((b) => [b.id, b.name])), [meta.branches]);
  const codes = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return meta.codeMap
      .filter(
        (c) =>
          !needle ||
          c.code.toLowerCase().includes(needle) ||
          (leafName.get(c.leaf) ?? "").toLowerCase().includes(needle),
      )
      .sort((a, b) => b.cap - a.cap);
  }, [meta.codeMap, q, leafName]);
  const nPass = meta.checks.filter((c) => c.status === "pass").length;

  return (
    <div className={s.prose} style={{ maxWidth: "none" }}>
      <div style={{ maxWidth: 820 }}>
        <h3>Run</h3>
        <dl className={s.kv}>
          <dt>Source</dt>
          <dd>{meta.runId === "SYNTHETIC" ? "Synthetic Demo" : "PitchBook"}</dd>
          <dt>Run</dt>
          <dd>{meta.runId}</dd>
          <dt>Pulled On</dt>
          <dd>{meta.pulledOn}</dd>
          <dt>Data Through</dt>
          <dd>{monthLabel(meta.dataEnd)}</dd>
          <dt>Preliminary From</dt>
          <dd>{monthLabel(meta.preliminaryFrom)} · Recent months may change as PitchBook adds deals.</dd>
          <dt>Deal Rows</dt>
          <dd>
            {deals ? `${fmtN(deals.length)} deals` : (data.rowError ?? "loading")}, row threshold{" "}
            {fmtCap(meta.dealFloor)}
          </dd>
        </dl>

        <h3>Universe</h3>
        <p>{meta.universe}</p>

        <h3>Snapshot Checks</h3>
        <dl className={s.kv}>
          <dt>Monthly Cube Totals</dt>
          <dd>
            {cubeIssues
              ? fmtN(cubeIssues) + " discrepancies"
              : "Capital and deal counts agree across all four cubes."}
          </dd>
          <dt>$100M+ Coverage</dt>
          <dd>
            {!deals
              ? "Awaiting valid records"
              : issues.length
                ? fmtN(issues.length) + " unresolved discrepancies"
                : gaps.length
                  ? "Records agree by month and industry leaf. Stage differences are detailed below."
                  : "Records agree by month and leaf, and by month, stage and geography."}
          </dd>
        </dl>
        {gaps.length > 0 && (
          <>
            <h3>Missing Stages · {exact(sum(gaps.map((g) => g.difference)))}</h3>
            <p>
              These rounds count toward global and industry totals. In each month and region below, the amount
              and count without a mapped stage exactly match the shortfall in the indicated stage. Atlas keeps
              the cube total and leaves each deal’s stage unassigned.
            </p>
            <ul>
              {gaps.map((g) => (
                <li key={g.m + "/" + g.geo}>
                  {monthLabel(meta.months[g.m])} · {meta.geos[g.geo].name} · {meta.stages[g.stage].name}{" "}
                  shortfall · {exact(g.difference)}
                </li>
              ))}
            </ul>
          </>
        )}
        {deals && !cubeIssues && !issues.length && !meta.checks.some((c) => c.status === "fail") && (
          <Scenarios data={data} f={f} key={JSON.stringify(f)} />
        )}
        <h3>Source Checks</h3>
        <p>
          {meta.checks.length
            ? nPass + " of " + meta.checks.length + " checks pass."
            : "No source checks supplied."}
        </p>
        <ul className={s.checks}>
          {meta.checks.map((c) => (
            <li key={c.id}>
              <span className={STATUS[c.status][1]}>{STATUS[c.status][0]}</span>
              <span>
                <strong style={{ fontWeight: 600 }}>{c.name}.</strong> {c.detail}
              </span>
            </li>
          ))}
        </ul>

        <h3>How Totals Are Built</h3>
        <p>
          Market totals come from monthly PitchBook pivots. Each chart uses one cube that supports all its
          filters. Atlas checks monthly capital and counts across all four cubes and their shared dimensions.
          Where size is available, Atlas also checks the recorded rounds against the $100M+ band each month.
          An industry filtered by stage or geography has no size breakdown. Its remainder may include missing
          large rounds, so Atlas labels it unverified. Comparisons use equal-length, non-overlapping periods.
          The default is the immediately preceding period. In Overview, each bar compares the same number of
          months at the same position in each range. Partial quarters and years may start in different
          calendar months.
        </p>
        <ul>
          <li>
            Industry can be combined with one of stage, geography or size band at a time. Stage, geography and
            band can be combined freely when no industry is chosen.
          </li>
          <li>
            The filter form explains unsupported combinations before applying them. Missing intersections are
            never estimated.
          </li>
          <li>
            United States comes from a separate pivot filtered to US headquarters. Rest of world is all other
            regions outside Europe and Asia.
          </li>
          <li>
            The $25M to $50M and $50M to $100M bands are differences between pivots pulled in the same session
            with deal size floors of $50M and $100M.
          </li>
        </ul>
        <dl className={s.kv}>
          {Object.entries(meta.cubeTotals).map(([k, t]) => (
            <div key={k} style={{ display: "contents" }}>
              <dt>{CUBE_NAME[k] ?? k}</dt>
              <dd>
                {fmtN(t.n)} deals, {fmtCap(t.cap)}
              </dd>
            </div>
          ))}
        </dl>

        <h3>Market Analysis</h3>
        <p>
          The 1M, 3M, YTD and 12M presets compare the same months a year earlier when available.
          Longer ranges default to the preceding period of equal length. Choose a different base in
          Period. Monthly Changes opens on a single month. Period comparisons never share months.
        </p>
        <p>
          Rolling Trends compares each window with the same length and lag as the dashboard.
          The separate Monthly Roll-Forward explains the change since the previous endpoint.
          For a 12-month window, 11 months carry over. The oldest month leaves, the newest enters,
          and global exclusions can change which rounds remain. Historical rank and median use rolling
          windows, which can overlap.
        </p>
        <p>
          Market Map area shows each sub-industry’s share of selected capital or deals. Color shows the
          change in that share in percentage points. The largest round’s share always uses sub-industry
          capital. Counts under $100M come directly from the industry-by-size data.
        </p>
        <p>
          First $100M+ uses the earliest recorded date for each company ID since {monthLabel(meta.months[0])},
          before filters or exclusions. The company may have raised earlier. Ties on the first date and
          rounds without company IDs appear separately in First Round Details. Themes narrow the list only.
        </p>
        <p>
          Workspaces → Personal → Scenarios removes the union of selected company IDs and individual Deal IDs. Each round is
          counted once. Identifiable rounds begin at $100M. A company can have smaller financings that remain
          in the aggregates. Custom selections replace presets. Missing IDs stop the calculation.
        </p>
        <p>
          In Market Structure the concentration index uses identified $100M+ company capital. The
          concentration bar uses all selected capital. Its preview removes the same companies from both
          windows. The earlier financing for pricing and timing comes from the full recorded history.
          Quartiles interpolate adjacent ordered observations at (sample size − 1) × percentile.
        </p>
        <p>
          Exclusions apply worldwide before filters. Each period ranks its own $100M+ rounds by size, then
          latest date, then deal ID. Top 10 and 50 stop at the last available record. Thresholds include the
          stated amount. The source snapshot stays intact. Adjusted Global less the amount outside the
          selection equals the adjusted selection.
        </p>
        <p>
          Concentration divides the cumulative value of ranked records by all selected capital after
          exclusions. Company ranks group recorded rounds by company ID. Missing IDs stay separate. A curve
          stops at the last known record. Stages with missing mappings and cuts without a size breakdown
          cannot establish a complete ranking.
        </p>
        <p>
          Share Change is the selected share minus the prior share in percentage points. Relative Change is
          the selected share divided by the prior share, minus one. Growth uses the same formula for capital
          and deal count. A zero prior value has no growth rate. Aggregate remainders stay separate from
          classified companies.
        </p>
        <h3>Market Intelligence</h3>
        <p>
          Market Breadth begins with all rounds in the selected filters. Each benchmark independently removes
          its worldwide list. The monthly Top 10 Share is the portion of each month’s capital in the selection
          attributable to the ten largest recorded rounds of the entire window worldwide. Capital Growth pairs
          months by position. Sub-Industries Growing counts sub-industries with rising capital among those with
          positive prior capital.
        </p>
        <p>
          In Momentum, right means more deals and up means more capital. Circle area represents selected
          capital. The numbers identify categories ranked by current capital. The trail shifts both windows
          back one, two and three months, preserving the comparison lag and rebuilding worldwide exclusions.
          Missing bases and unavailable stages leave gaps.
        </p>
        <p>
          Compare Markets changes one dimension at a time. Markets can overlap. Date comparisons must have separate months. Each side reconciles separately.
          Dates align by month position. Differences are A minus B, with relative change measured against B.
          Shares use the worldwide total for the corresponding period and round selection.
        </p>
        <p>
          Search covers the full release. Company and investor quick views use all recorded $100M+ rounds.
          Industry quick views preserve the active period and compatible filters. Pins and recent selections
          stay in this browser for this site.
        </p>
        <h3>Software Segments and Themes</h3>
        <p>
          Atlas rules v{taxonomyVersion} use current company attributes. These are derived labels, separate
          from PitchBook’s industry codes. Each product rule searches verticals, emerging spaces, keywords and
          the company description. Specific structured product matches outrank broad labels. Vertical and
          emerging space evidence breaks ties ahead of keywords. Descriptions fill gaps. Equal top matches go
          to Needs Review. Reviews apply by company ID within this software leaf and stay in this browser for
          this release and taxonomy version. Records without company IDs remain separate. Select Automatic and
          apply to revert a review. A shared link carries a review fingerprint. Decisions stay on this site in
          this browser.
        </p>
        <p>
          Evidence strength describes the rule match. Strong uses one specific product rule supported by
          structured descriptors. Inferred relies on description text alone. Mixed has several specific
          matches. Limited covers generic software or no match. Reviewed reflects a manual choice. These
          labels are qualitative.
        </p>
        <p>
          Theme Intelligence uses verticals, emerging spaces and keywords. With and without a tag partition
          the rounds that have descriptors. Missing metadata and remaining aggregate capital stay separate.
          Theme shares divide by all recorded rounds in scope. Themes and recurring descriptors overlap. Each
          descriptor counts at most once per round.
        </p>
        <p>
          Investor overlap counts distinct shared rounds in the selected role. Diagonal cells show each name’s
          total. Coral intensity divides the shared count by the larger investor count. Investment Mix Overlap
          averages industry, geography and stage overlaps. Fixed dimensions are omitted. Each overlap sums the
          smaller of the two round shares in each category. Unmapped stage is separate. Repeat backing
          requires a common company ID.
        </p>
        <details>
          <summary>Matching Rules</summary>
          {[...segments, ...themes].map(
            (r) =>
              r.test && (
                <p key={r.id}>
                  <strong>{r.name}</strong> <code>{r.test.source}</code>
                </p>
              ),
          )}
        </details>
        <h3>Research Coverage</h3>
        <p>
          Attribution sums signed changes in mutually exclusive categories. A residual remains separate when
          individual records do not cover the full selection. Monthly Changes compares activity dates.
          Snapshot Revisions compares the worldwide source files before exclusions or filters.
        </p>
        <p>
          Investor rankings count distinct recorded rounds per reported name, including co-leads. Names are
          split at list separators. Spelling differences and punctuation can affect name matching. Round value
          is the total across associated financings. Investor commitments are unavailable.
        </p>
        <p>
          Company histories use PitchBook company IDs and include recorded rounds of $100M or more before
          exclusions. Without an ID a record stands alone. Rolling Trends uses every complete window through
          the selected end month, including overlapping periods. Rank includes the inspected window. The
          historical median, peak and percentile use earlier endpoints only, counting ties at half weight for
          percentile. Global exclusions are ranked independently in each window. Commitments, debt references
          and size estimates are overlapping signals on recorded financings. They never change the market
          total or establish when cash moved.
        </p>
        <h3>Industry Tree</h3>
        <p>
          Each deal is placed in one leaf by its PitchBook primary industry code, so leaves add up to branches
          and branches add up to the total. The tree has {meta.branches.filter((b) => b.id !== "U").length}{" "}
          branches and {meta.leaves.filter((l) => l.id !== "U").length} leaves, plus Unclassified for deals
          with no industry code. Themes such as AI or cybersecurity cut across the tree and are shown as
          overlays.
        </p>
      </div>

      <div className={s.tableTools} style={{ marginTop: 12 }}>
        <label className={s.sub}>
          Find a Code or Leaf
          <br />
          <input
            className={s.search}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="e.g. Biotechnology"
          />
        </label>
        <span className={s.sub}>{fmtN(codes.length)} codes</span>
      </div>
      <div className={s.tableWrap} role="region" aria-label="Industry Mapping" tabIndex={0}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>PitchBook Industry Code</th>
              <th>Leaf</th>
              <th>Branch</th>
              <th>Rule</th>
              <th style={{ textAlign: "right" }}>Deals</th>
              <th style={{ textAlign: "right" }}>Capital</th>
            </tr>
          </thead>
          <tbody>
            {codes.map((c) => {
              const leaf = meta.leaves.find((l) => l.id === c.leaf);
              return (
                <tr key={c.code}>
                  <td>{c.code}</td>
                  <td>{leafName.get(c.leaf) ?? c.leaf}</td>
                  <td>{leaf ? branchName.get(leaf.branch) : ""}</td>
                  <td className={s.sub}>{c.rule}</td>
                  <td style={{ textAlign: "right" }}>{fmtN(c.deals)}</td>
                  <td style={{ textAlign: "right" }}>{fmtCap(c.cap)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {meta.notes.length > 0 && (
        <div style={{ maxWidth: 820 }}>
          <h3>Notes</h3>
          <ul>
            {meta.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Scenarios({ data, f }: { data: Data; f: Filters }) {
  const [rows, setRows] = useState<ReturnType<typeof scenarioChecks>>();
  return (
    <>
      <h3>Exclusion Checks</h3>
      <p>
        Check every round selection against the worldwide total for each period. Tests cover monthly industry,
        geography, size and available stage breakdowns, software segments, and both concentration rankings.
      </p>
      {!rows ? (
        <button className="btn" onClick={() => setRows(scenarioChecks(data, f))}>
          Check All Exclusions
        </button>
      ) : (
        <>
          <p role="status">
            {rows.filter((r) => !r.issues.length).length} of {rows.length} scenarios reconcile.
          </p>
          <div className="wrap" tabIndex={0} role="region" aria-label="Scenario Checks">
            <table>
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th>Removed ($M)</th>
                  <th>Net ($M)</th>
                  <th>Net Deals</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ lens, window, removed, net, issues, stageMissing }) => (
                  <tr key={lens + window.from}>
                    <th scope="row">
                      {lensLabels[lens]}
                      <br />
                      {rangeText(data.meta, window)}
                    </th>
                    <td>{fmtMillions(removed.cap)}</td>
                    <td>{fmtMillions(net.cap)}</td>
                    <td>{fmtN(net.n)}</td>
                    <td>
                      {issues.length ? issues.join(", ") : stageMissing ? "Pass · stage unavailable" : "Pass"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
