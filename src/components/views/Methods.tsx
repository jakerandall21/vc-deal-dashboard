"use client";
import { useMemo, useState } from "react";
import type { Data } from "../Dashboard";
import { fmtCap, fmtN } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import u from "../ui.module.css";
import s from "../dash.module.css";

const STATUS: Record<string, [string, string]> = {
  pass: ["Pass", s.pass],
  flag: ["Flag", s.flagT],
  fail: ["Fail", s.failT],
};

const CUBE_NAME: Record<string, string> = {
  it: "Industry by stage",
  ig: "Industry by geography",
  is: "Industry by size band",
  tgs: "Stage by geography by band",
};

export function Methods({ data }: { data: Data }) {
  const { meta, deals } = data;
  const [q, setQ] = useState("");
  const leafName = useMemo(() => new Map(meta.leaves.map((l) => [l.id, l.name])), [meta.leaves]);
  const branchName = useMemo(() => new Map(meta.branches.map((b) => [b.id, b.name])), [meta.branches]);
  const codes = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return meta.codeMap
      .filter((c) => !needle || c.code.toLowerCase().includes(needle) || (leafName.get(c.leaf) ?? "").toLowerCase().includes(needle))
      .sort((a, b) => b.cap - a.cap);
  }, [meta.codeMap, q, leafName]);
  const nPass = meta.checks.filter((c) => c.status === "pass").length;

  return (
    <div className={s.prose} style={{ maxWidth: "none" }}>
      <div style={{ maxWidth: 820 }}>
        <h3>Run</h3>
        <dl className={s.kv}>
          <dt>Source</dt>
          <dd>PitchBook, working copy &ldquo;Dashboard Deals - Claude&rdquo;</dd>
          <dt>Run</dt>
          <dd>{meta.runId}</dd>
          <dt>Pulled on</dt>
          <dd>{meta.pulledOn}</dd>
          <dt>Data through</dt>
          <dd>{monthLabel(meta.dataEnd)}</dd>
          <dt>Preliminary from</dt>
          <dd>{monthLabel(meta.preliminaryFrom)} (hatched in charts; PitchBook keeps adding deals to recent months)</dd>
          <dt>Deal rows</dt>
          <dd>
            {deals ? `${fmtN(deals.length)} deals` : "loading"}, complete at or above {fmtCap(meta.dealFloor)}
          </dd>
        </dl>

        <h3>Universe</h3>
        <p>{meta.universe}</p>

        <h3>Checks</h3>
        <p>
          {nPass} of {meta.checks.length} checks pass. A flag is reported, never corrected by editing data.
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

        <h3>How totals are built</h3>
        <p>
          Every total comes from PitchBook pivot tables at month grain, not from summing deal rows. PitchBook limits how many
          cells one pivot can return, so the data is held as four exact cubes rather than one: industry by stage, industry by
          geography, industry by deal size band, and stage by geography by band. Each chart reads the one cube that holds all
          of its active filters.
        </p>
        <ul>
          <li>Industry can be combined with one of stage, geography or size band at a time. Stage, geography and band can be combined freely when no industry is chosen.</li>
          <li>Filters that cannot be combined are disabled, with the reason on hover. Nothing is estimated to fill the gap.</li>
          <li>United States comes from a separate pivot filtered to US headquarters. Rest of world is all other regions outside Europe and Asia.</li>
          <li>The $25M to $50M and $50M to $100M bands are differences between pivots pulled in the same session with deal size floors of $50M and $100M.</li>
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

        <h3>Industry tree</h3>
        <p>
          Each deal is placed in one leaf by its PitchBook primary industry code, so leaves add up to branches and branches add
          up to the total. The tree has {meta.branches.filter((b) => b.id !== "U").length} branches and{" "}
          {meta.leaves.filter((l) => l.id !== "U").length} leaves, plus Unclassified for deals with no industry code.
          Themes such as AI or cybersecurity cut across the tree and are shown as overlays, not leaves.
        </p>
      </div>

      <div className={s.tableTools} style={{ marginTop: 12 }}>
        <label className={s.sub}>
          Find a code or leaf
          <br />
          <input className={s.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Biotechnology" />
        </label>
        <span className={s.sub}>{fmtN(codes.length)} codes</span>
      </div>
      <div className={u.tableWrap}>
        <table className={u.table}>
          <thead>
            <tr>
              <th>PitchBook industry code</th>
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
