"use client";
import { useId, useMemo, useState } from "react";
import { capText, segmentInfo } from "@/lib/v2";
import { monthLabel } from "@/lib/query";
import { useData } from "../DataProvider";
import { TableScroll } from "../Annotations";
import { Pending } from "../common";
import { cap, count } from "../fmt";
import p from "../page.module.css";
import t from "../table.module.css";

const STATUS: Record<string, string> = { pass: "Pass", flag: "Flag", fail: "Fail" };

const CUBE_NAME: Record<string, string> = {
  it: "Industry by stage",
  ig: "Industry by geography",
  is: "Industry by size band",
  tgs: "Stage by geography by band",
};

/** /methods: v1's methods content plus the segment rule, the query-resolution rule and coverage by level. */
export function MethodsView() {
  const d = useData();
  const ds = d.status === "ready" ? d.ds : null;
  const [q, setQ] = useState("");
  const searchId = useId();
  const meta = ds?.meta ?? null;
  const codes = useMemo(() => {
    if (!meta) return [];
    const leafName = new Map(meta.leaves.map((l) => [l.id, l.name]));
    const needle = q.trim().toLowerCase();
    return meta.codeMap
      .filter((c) => !needle || c.code.toLowerCase().includes(needle) || (leafName.get(c.leaf) ?? "").toLowerCase().includes(needle))
      .sort((a, b) => b.cap - a.cap);
  }, [meta, q]);

  if (!ds || !meta) return <Pending title="Methods" />;
  const floor = capText(meta.dealFloor);
  const seg = segmentInfo(meta.dealFloor);
  const nPass = meta.checks.filter((c) => c.status === "pass").length;
  const leafName = (id: string) => meta.leaves.find((l) => l.id === id)?.name ?? id;
  const branchOf = (id: string) => {
    const l = meta.leaves.find((x) => x.id === id);
    return l ? (meta.branches.find((b) => b.id === l.branch)?.name ?? "") : "";
  };
  const levels: [string, string, string, string][] = [
    ["All VC", "/explore", "Pivot tables", "All deals"],
    ["Branch", "/explore/[branch]", "Pivot tables", "All deals"],
    ["Leaf", "/explore/[branch]/[leaf]", "Pivot tables", "All deals"],
    ["Segment", "/explore/[branch]/[leaf]/[segment]", "Deal rows", `${floor}+ deals`],
    ["Company", "/company/[company]", "Deal rows", `${floor}+ deals`],
    ["Deal", "/company/[company]#deal-[deal]", "Deal rows", `${floor}+ deals`],
    ["Theme", "/themes/[vertical]", "Deal rows", `${floor}+ deals`],
  ];

  return (
    <div className={p.grid}>
      <div className={p.pageHead}>
        <h1>Methods</h1>
        <p className={p.kicker}>Where the numbers come from, how each question is answered, and what each level of the drill tree covers.</p>
      </div>

      <section className={`${p.panel} ${p.prose}`} aria-labelledby="m-run">
        <h2 id="m-run">Run</h2>
        <dl className={p.facts}>
          <dt>Source</dt>
          <dd>PitchBook, working copy &ldquo;Dashboard Deals - Claude&rdquo;</dd>
          <dt>Run</dt>
          <dd>{meta.runId}</dd>
          <dt>Pulled on</dt>
          <dd>{meta.pulledOn}</dd>
          <dt>Data through</dt>
          <dd>{monthLabel(meta.dataEnd)}</dd>
          <dt>Preliminary from</dt>
          <dd>{monthLabel(meta.preliminaryFrom)} (marked in charts and tables; PitchBook keeps adding deals to recent months)</dd>
          <dt>Deal rows</dt>
          <dd>
            {ds.deals ? `${count(ds.deals.length)} deals` : d.status === "ready" && d.rows === "error" ? "could not be loaded" : "still loading"}, complete at or above {floor}
          </dd>
        </dl>
      </section>

      <section className={`${p.panel} ${p.prose}`} aria-labelledby="m-universe">
        <h2 id="m-universe">Universe</h2>
        <p>{meta.universe}</p>
      </section>

      <section className={`${p.panel} ${p.prose}`} aria-labelledby="m-levels">
        <h2 id="m-levels">Coverage of each level</h2>
        <p>
          Explore is a drill tree. The top three levels are answered from the pivot tables and cover all deals. Below a leaf, answers come from deal rows, which exist only for deals of {floor} or more.
          Every panel carries a coverage tag that says which applies.
        </p>
        <TableScroll label="Coverage by level">
          <table className={t.table}>
            <caption>Drill levels, their addresses, sources and coverage</caption>
            <thead>
              <tr>
                <th scope="col">Level</th>
                <th scope="col">Address</th>
                <th scope="col">Source</th>
                <th scope="col">Coverage label</th>
              </tr>
            </thead>
            <tbody>
              {levels.map(([level, url, src, cov]) => (
                <tr key={level}>
                  <th scope="row">{level}</th>
                  <td>
                    <code>{url}</code>
                  </td>
                  <td>{src}</td>
                  <td>{cov}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
        <p>Children at each level: All VC has branches, a branch has leaves, a leaf has segments, a segment has companies ranked by capital in the period, and a company has its deals.</p>
      </section>

      <section className={`${p.panel} ${p.prose}`} aria-labelledby="m-segments">
        <h2 id="m-segments">Segment rule</h2>
        <p>
          A leaf&rsquo;s deals of {floor} or more are split by PitchBook&rsquo;s own vertical tag &ldquo;Artificial Intelligence &amp; Machine Learning&rdquo;. The rule is deliberately judgement free.
        </p>
        <ul>
          <li>
            <strong>{seg.ai.name}:</strong> deal rows whose verticals include that tag.
          </li>
          <li>
            <strong>{seg.other.name}:</strong> all other deal rows of {floor} or more.
          </li>
          <li>
            <strong>{seg["under-floor"].name}:</strong> the leaf&rsquo;s pivot total minus the sum of its deal rows, month by month. It cannot be drilled into and is drawn as an outlined, hatched bar.
          </li>
        </ul>
        <p>
          The three always add up to the leaf&rsquo;s pivot total. If the residual would be negative by more than rounding (0.05 $M or 0.5 deals) in any month, the page shows a data warning; values are never clamped. The same three-way split is
          offered at All VC and branch level as the optional AI split.
        </p>
      </section>

      <section className={`${p.panel} ${p.prose}`} aria-labelledby="m-resolution">
        <h2 id="m-resolution">How each question is answered</h2>
        <p>One rule decides how every number on a page is computed, and the answer carries its source.</p>
        <ul>
          <li>
            <strong>Pivot tables first.</strong> When the scope is All VC, a branch or a leaf and the request uses at most one other dimension (as a filter or as the split), or when no industry is chosen and any mix of stage, geography and deal size
            is used, the exact pivot tables answer. Coverage: all deals.
          </li>
          <li>
            <strong>Deal rows as the fallback.</strong> Any other combination, and every segment, company and theme, is answered from deal rows of {floor} or more. Nothing is disabled; instead the coverage tag says{" "}
            &ldquo;{floor}+ deals&rdquo; and gives the share of capital those rows hold against the nearest total the pivot tables can give.
          </li>
          <li>
            <strong>Excluding the largest deals.</strong> The lens subtracts the N largest deals in the current scope, period and filters (10 by default) from the months they fall in. This is exact because deal rows are a subset of the pivot
            totals. If fewer deals exist, those that exist are excluded and the page says how many.
          </li>
          <li>No panel mixes sources without saying so.</li>
        </ul>
      </section>

      <section className={`${p.panel} ${p.prose}`} aria-labelledby="m-checks">
        <h2 id="m-checks">Checks</h2>
        <p>
          {nPass} of {meta.checks.length} checks pass. A flag is reported, never corrected by editing data.
        </p>
        <ul>
          {meta.checks.map((c) => (
            <li key={c.id}>
              <strong>
                {STATUS[c.status] ?? c.status}: {c.name}.
              </strong>{" "}
              {c.detail}
            </li>
          ))}
        </ul>
      </section>

      <section className={`${p.panel} ${p.prose}`} aria-labelledby="m-totals">
        <h2 id="m-totals">How totals are built</h2>
        <p>
          Every total comes from PitchBook pivot tables at month grain, not from summing deal rows. PitchBook limits how many cells one pivot can return, so the data is held as four exact cubes rather than one: industry by stage, industry by
          geography, industry by deal size band, and stage by geography by band. Each answer reads the one cube that holds all of its dimensions.
        </p>
        <ul>
          <li>Industry can be combined with one of stage, geography or size band at a time from the pivots. Stage, geography and band can be combined freely when no industry is chosen. Other combinations fall back to deal rows, as above.</li>
          <li>United States comes from a separate pivot filtered to US headquarters. Rest of world is all other regions outside Europe and Asia.</li>
          <li>The $25M to $50M and $50M to $100M bands are differences between pivots pulled in the same session with deal size floors of $50M and $100M.</li>
        </ul>
        <dl className={p.facts}>
          {Object.entries(meta.cubeTotals).map(([k, v]) => (
            <div key={k} className={p.contents}>
              <dt>{CUBE_NAME[k] ?? k}</dt>
              <dd>
                {count(v.n)} deals, {cap(v.cap)}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={`${p.panel} ${p.prose}`} aria-labelledby="m-tree">
        <h2 id="m-tree">Industry tree</h2>
        <p>
          Each deal is placed in one leaf by its PitchBook primary industry code, so leaves add up to branches and branches add up to the total. The tree has {meta.branches.filter((b) => b.id !== "U").length} branches and{" "}
          {meta.leaves.filter((l) => l.id !== "U").length} leaves, plus Unclassified for deals with no industry code. Themes, which are PitchBook verticals such as AI or cybersecurity, cut across the tree; they have their own pages and cover deals
          of {floor} or more only.
        </p>
      </section>

      <section className={p.panel} aria-labelledby="m-codes">
        <h2 id="m-codes">Industry codes</h2>
        <div className={p.toolbar}>
          <div className={p.field}>
            <label htmlFor={searchId}>Find a code or leaf</label>
            <input id={searchId} type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
          </div>
          <p className={p.status} role="status">
            {count(codes.length)} codes
          </p>
        </div>
        <TableScroll label="Industry codes table" tall>
          <table className={`${t.table} ${t.sticky}`}>
            <caption>PitchBook industry codes and the leaf each maps to, largest capital first</caption>
            <thead>
              <tr>
                <th scope="col">PitchBook industry code</th>
                <th scope="col">Leaf</th>
                <th scope="col">Branch</th>
                <th scope="col">Rule</th>
                <th scope="col" className={t.n}>
                  Deals
                </th>
                <th scope="col" className={t.n}>
                  Capital
                </th>
              </tr>
            </thead>
            <tbody>
              {codes.map((c) => (
                <tr key={c.code}>
                  <th scope="row">{c.code}</th>
                  <td>{leafName(c.leaf)}</td>
                  <td>{branchOf(c.leaf)}</td>
                  <td className={t.muted}>{c.rule}</td>
                  <td className={t.n}>{count(c.deals)}</td>
                  <td className={t.n}>{cap(c.cap)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </section>

      {meta.notes.length > 0 && (
        <section className={`${p.panel} ${p.prose}`} aria-labelledby="m-notes">
          <h2 id="m-notes">Notes</h2>
          <ul>
            {meta.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
