"use client";
import { useMemo, useState } from "react";
import type { Data } from "../Dashboard";
import type { UrlState } from "../state";
import type { Deal } from "@/lib/types";
import { fmtCap, fmtN } from "@/lib/format";
import { monthLabel, query } from "@/lib/query";
import { ChartFrame, Notice } from "../ChartFrame";
import { Seg } from "../FilterBar";
import { rangeText, filterText, type Setter } from "./util";
import s from "../dash.module.css";

export function Deals({ data, st, set }: { data: Data; st: UrlState; set: Setter }) {
  const { meta, deals } = data;
  const f = st.f;
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Deal | null>(null);
  const floor = meta.dealFloor;
  const bandId = f.band !== null ? meta.bands[f.band].id : null;
  const bandBelowFloor = bandId !== null && bandId !== "ge100";
  const leafIdx = useMemo(() => {
    if (f.leaf) return new Set([meta.leaves.findIndex((l) => l.id === f.leaf)]);
    if (f.branch) return new Set(meta.leaves.map((l, i) => (l.branch === f.branch ? i : -1)).filter((i) => i >= 0));
    return null;
  }, [f.leaf, f.branch, meta.leaves]);
  const rows = useMemo(() => {
    if (!deals) return [];
    const needle = q.trim().toLowerCase();
    return deals
      .filter(
        (d) =>
          d.m >= f.from &&
          d.m <= f.to &&
          (!leafIdx || leafIdx.has(d.leaf)) &&
          (f.stage === null || d.stage === f.stage) &&
          (f.geo === null || d.geo === f.geo) &&
          (!needle || d.company.toLowerCase().includes(needle) || (d.investors ?? "").toLowerCase().includes(needle)),
      )
      .sort((a, b) => b.size - a.size);
  }, [deals, f, leafIdx, q]);
  const shown = rows.slice(0, st.topN);
  // Coverage: capital held as rows against the cube total for the same cut (where the cube supports it).
  const cube = query(data.cubes, meta, { ...f, band: null }, null);
  const rowsCap = rows.reduce((a, d) => a + d.size, 0);
  const coverage = cube && !q ? rowsCap / (cube.total.cap || 1) : null;

  const exportCsv = () => {
    const head = ["Rank", "Company", "Deal date", "Deal size ($M)", "Size estimated", "Deal type", "Series", "Post-money ($M)", "Lead investors", "Leaf", "HQ country", "PitchBook deal ID"];
    const esc = (v: unknown) => {
      const t = v === null || v === undefined ? "" : String(v);
      return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const lines = [head, ...shown.map((d, i) => [i + 1, d.company, d.date, d.size, d.est ? "yes" : "", d.type, d.series, d.post, d.leads, meta.leaves[d.leaf].name, d.country, d.id])].map((r) => r.map(esc).join(","));
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `top-deals-${meta.runId}.csv`;
    a.click();
  };

  if (!deals) return <p className={s.loading}>Loading deal rows</p>;
  if (deals.length === 0) return <Notice>Deal rows are not loaded in this run. Totals in the other views are complete.</Notice>;
  return (
    <div className={s.section}>
      <ChartFrame
        title={`Top ${st.topN} deals by size`}
        subtitle={`${filterText(meta, { ...f, band: null })}. ${rangeText(meta, f)}.`}
        foot="Deal fields are PitchBook's. Sizes marked E are PitchBook estimates. Industry, HQ and description are current company attributes."
      >
        {bandBelowFloor ? (
          <Notice>
            Deal rows cover deals of ${fmtN(floor)}M and above. The {meta.bands[f.band!].name} band is below that floor, so no deal list is available for it yet.
          </Notice>
        ) : (
          <>
            <div className={s.tableTools}>
              <label className={s.ctl}>
                <span>Search company or investor</span>
                <input className={s.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Sequoia" />
              </label>
              <Seg label="Rows" value={String(st.topN)} options={["10", "25", "50", "100"].map((x) => [x, x])} onChange={(v) => set({ n: v === "25" ? null : v })} />
              <button className={s.reset} onClick={exportCsv}>
                Export visible rows (CSV)
              </button>
            </div>
            <p className={s.coverage}>
              Deal rows are complete down to ${fmtN(floor)}M. {fmtN(rows.length)} deals of ${fmtN(floor)}M or more match
              {coverage !== null ? `; they account for ${(coverage * 100).toFixed(0)}% of capital in this cut.` : "."}{" "}
              {rows.length < st.topN && !q ? "This cut has fewer deals above the floor than the rows requested." : ""}
            </p>
            <div style={{ overflowX: "auto" }}>
              <table className={s.deals}>
                <thead>
                  <tr>
                    <th className={s.r}>#</th>
                    <th>Company</th>
                    <th>Date</th>
                    <th className={s.r}>Size</th>
                    <th>Stage, series</th>
                    <th className={s.r}>Post-money</th>
                    <th>Lead investors</th>
                    <th>Industry leaf</th>
                    <th>HQ</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((d, i) => (
                    <tr key={d.id} onClick={() => setOpen(d)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpen(d)}>
                      <td className={`${s.r} num`}>{i + 1}</td>
                      <td>
                        <strong>{d.company}</strong>
                      </td>
                      <td className="num" style={{ whiteSpace: "nowrap" }}>{d.date}</td>
                      <td className={`${s.r} num`}>
                        {fmtCap(d.size)}
                        {d.est && <span className={s.est} title="PitchBook estimate">E</span>}
                      </td>
                      <td>
                        {d.stage == null ? "Other" : meta.stages[d.stage].name}
                        {d.series ? <span className={s.sub}>, {d.series}</span> : null}
                      </td>
                      <td className={`${s.r} num`}>{d.post ? fmtCap(d.post) : ""}</td>
                      <td className={s.sub}>{trim(d.leads, 60)}</td>
                      <td className={s.sub}>{meta.leaves[d.leaf].name}</td>
                      <td className={s.sub}>{d.country ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </ChartFrame>
      {open && <Drawer deal={open} data={data} onClose={() => setOpen(null)} />}
    </div>
  );
}

function trim(t: string | null, n: number) {
  if (!t) return "";
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}

function Drawer({ deal, data, onClose }: { deal: Deal; data: Data; onClose: () => void }) {
  const { meta } = data;
  const history = (data.deals ?? []).filter((d) => d.companyId === deal.companyId).sort((a, b) => a.date.localeCompare(b.date));
  const leaf = meta.leaves[deal.leaf];
  const branch = meta.branches.find((b) => b.id === leaf.branch)!;
  const code = meta.codeMap.find((c) => c.code === deal.code);
  return (
    <>
      <div className={s.scrim} onClick={onClose} />
      <aside className={s.drawer} role="dialog" aria-modal="true" aria-label={deal.company} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <button className={s.close} onClick={onClose} aria-label="Close" autoFocus>
          ×
        </button>
        <p className={s.kicker}>{leaf.name}</p>
        <h2>{deal.company}</h2>
        <p className={s.sub}>
          {[deal.city, deal.country].filter(Boolean).join(", ")}
          {deal.founded ? ` · Founded ${deal.founded}` : ""}
          {deal.website ? (
            <>
              {" · "}
              <a href={deal.website.startsWith("http") ? deal.website : `https://${deal.website}`} target="_blank" rel="noreferrer">
                {deal.website.replace(/^https?:\/\//, "")}
              </a>
            </>
          ) : null}
        </p>
        {deal.desc && (
          <>
            <h3 className={s.h3}>PitchBook description</h3>
            <p style={{ margin: 0 }}>{deal.desc}</p>
          </>
        )}
        <h3 className={s.h3}>This deal</h3>
        <dl className={s.dl}>
          <dt>Deal size</dt>
          <dd className="num">
            {fmtCap(deal.size)}
            {deal.est ? " (PitchBook estimate)" : ""}
          </dd>
          <dt>Date</dt>
          <dd className="num">{deal.date}</dd>
          <dt>Deal type</dt>
          <dd>
            {deal.type}
            {deal.series ? `, ${deal.series}` : ""}
          </dd>
          {deal.pre !== null && (
            <>
              <dt>Pre-money valuation</dt>
              <dd className="num">{fmtCap(deal.pre)}</dd>
            </>
          )}
          {deal.post !== null && (
            <>
              <dt>Post-money valuation</dt>
              <dd className="num">{fmtCap(deal.post)}</dd>
            </>
          )}
          {deal.leads && (
            <>
              <dt>Lead investors</dt>
              <dd>{deal.leads}</dd>
            </>
          )}
          {deal.investors && (
            <>
              <dt>All investors</dt>
              <dd>{deal.investors}</dd>
            </>
          )}
          {deal.raisedToDate !== null && (
            <>
              <dt>Raised to date</dt>
              <dd className="num">{fmtCap(deal.raisedToDate)} (PitchBook, all rounds)</dd>
            </>
          )}
        </dl>
        {deal.synopsis && <p className={s.sub}>{deal.synopsis}</p>}
        <h3 className={s.h3}>Rounds of ${fmtN(meta.dealFloor)}M or more since 2019</h3>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {history.map((h) => (
            <li key={h.id} className="num">
              {monthLabel(h.date.slice(0, 7))}: {fmtCap(h.size)} {h.series ? `(${h.series})` : ""}
            </li>
          ))}
        </ul>
        <h3 className={s.h3}>Classification</h3>
        <dl className={s.dl}>
          <dt>Branch, leaf</dt>
          <dd>
            {branch.name}, {leaf.name}
          </dd>
          <dt>PitchBook code</dt>
          <dd>{deal.code}</dd>
          <dt>Rule</dt>
          <dd>{code?.rule ?? "code lookup"}</dd>
          {deal.verticals && (
            <>
              <dt>Verticals</dt>
              <dd>{deal.verticals}</dd>
            </>
          )}
        </dl>
        <p className={s.sub} style={{ marginTop: 18 }}>
          PitchBook deal ID {deal.id}, company ID {deal.companyId}.
        </p>
      </aside>
    </>
  );
}
