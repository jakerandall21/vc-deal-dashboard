"use client";
import type { Data } from "../Dashboard";
import type { UrlState } from "../state";
import { query, seriesByPeriod, supported } from "@/lib/query";
import { fmtN, fmtCap } from "@/lib/format";
import { ChartFrame, Notice } from "../ChartFrame";
import { RankedBars } from "../charts/RankedBars";
import { SmallMultiples } from "../charts/SmallMultiples";
import { Heatmap } from "../charts/Heatmap";
import { Seg } from "../FilterBar";
import { BRANCH_COLOR } from "../colors";
import { fmtFor, rangeText, filterText, val, type Setter } from "./util";
import s from "../dash.module.css";

export function Industries({ data, st, set }: { data: Data; st: UrlState; set: Setter }) {
  const { meta, cubes } = data;
  const f = st.f;
  const m = f.measure;
  const fmt = fmtFor(m);
  const rt = rangeText(meta, f);
  // The tree view ignores the industry filter for its own breakdown, then highlights it.
  const base = { ...f, branch: null, leaf: null };
  if (!supported(base, "leaf"))
    return (
      <div className={s.section}>
        <Notice>
          The industry tree pairs with one other filter at a time (stage, geography or deal size). Clear one of the others to see industries.
        </Notice>
      </div>
    );
  const byLeaf = query(cubes, meta, base, "leaf")!;
  const total = val(byLeaf.total, m);
  const leafVal = (i: number) => val(byLeaf.byKey.get(i) ?? { n: 0, cap: 0 }, m);
  const branchVal = (b: string) => meta.leaves.reduce((a, l, i) => a + (l.branch === b ? leafVal(i) : 0), 0);
  const drill = f.branch;
  const segs = drill
    ? meta.leaves.map((l, i) => ({ l, i })).filter(({ l }) => l.branch === drill)
    : null;
  const items = drill
    ? segs!
        .map(({ l, i }) => ({ id: l.id, label: l.name, value: leafVal(i), color: BRANCH_COLOR[drill], muted: !!f.leaf && f.leaf !== l.id }))
        .sort((a, b) => b.value - a.value)
    : meta.branches
        .map((b) => ({ id: b.id, label: b.name, value: branchVal(b.id), color: BRANCH_COLOR[b.id], muted: false }))
        .sort((a, b) => (a.id === "U" ? 1 : b.id === "U" ? -1 : b.value - a.value));
  const denom = drill ? branchVal(drill) : total;
  const sumSegs = items.reduce((a, x) => a + x.value, 0);
  const diff = sumSegs - denom;
  const ok = Math.abs(diff) < (m === "cap" ? 0.01 : 0.5);
  const branchName = drill ? meta.branches.find((b) => b.id === drill)!.name : "";
  const scopeText = filterText(meta, base);

  // Small multiples over time per segment (shared scale).
  const labels: string[] = [];
  const multiples = items.filter((it) => it.id !== "U").map((it) => {
    const leafIdx = drill ? [meta.leaves.findIndex((l) => l.id === it.id)] : meta.leaves.map((l, i) => (l.branch === it.id ? i : -1)).filter((i) => i >= 0);
    const acc = new Map<number, { n: number; cap: number }>();
    for (const li of leafIdx) {
      const r = query(cubes, meta, { ...base, leaf: meta.leaves[li].id }, "m")!;
      r.byKey.forEach((v, k) => {
        const a = acc.get(k);
        if (a) {
          a.n += v.n;
          a.cap += v.cap;
        } else acc.set(k, { ...v });
      });
    }
    const ser = seriesByPeriod(meta, f, acc);
    if (!labels.length) ser.forEach((x) => labels.push(x.p.label));
    return { id: it.id, name: it.label, color: it.color, values: ser.map((x) => val(x.v, m)), total: it.value };
  });

  // Heatmap: leaf by calendar year (full history, independent of the period filter).
  const years = Array.from(new Set(meta.months.map((x) => x.slice(0, 4))));
  const heatLeaves = meta.leaves.map((l, i) => ({ l, i })).filter(({ l }) => !drill || l.branch === drill);
  const endMo = Number(meta.dataEnd.slice(5));
  const lastY = meta.dataEnd.slice(0, 4);
  // Per leaf: monthly values over full history, then yearly sums. Year-on-year change for the
  // latest (partial) year compares the same months of the prior year, so it is like for like.
  const monthly = heatLeaves.map(({ l }) => query(cubes, meta, { ...base, leaf: l.id, from: 0, to: meta.months.length - 1 }, "m")!.byKey);
  const sumYear = (k: number, y: string, maxMo: number) => {
    let a = 0;
    monthly[k].forEach((v, mi) => {
      const ym = meta.months[mi];
      if (ym.slice(0, 4) === y && Number(ym.slice(5)) <= maxMo) a += val(v, m);
    });
    return a;
  };
  const yearVals = heatLeaves.map((_, k) => years.map((y) => sumYear(k, y, 12)));
  const yoy = heatLeaves.map((_, k) =>
    years.map((y, j) => {
      if (j === 0) return null;
      const lim = y === lastY ? endMo : 12;
      const prevV = sumYear(k, years[j - 1], lim);
      return prevV ? sumYear(k, y, lim) / prevV - 1 : null;
    }),
  );
  const heatRows = heatLeaves.map(({ l }, k) => ({
    id: l.id,
    label: l.name,
    values: st.heat === "level" ? yearVals[k] : yoy[k],
  }));
  const lastYearPartial = meta.dataEnd.slice(5) !== "12";

  return (
    <>
      <div className={s.section}>
        <ChartFrame
          title={drill ? `${branchName}: leaves by ${m === "cap" ? "capital" : "deal count"}` : `Industry branches by ${m === "cap" ? "capital" : "deal count"}`}
          subtitle={`${scopeText}. ${rt}. Share of ${drill ? branchName : "total"}. ${drill ? "" : "Click a branch for its leaves."}`}
          actions={
            drill ? (
              <button className={s.reset} onClick={() => set({ b: null, l: null })}>
                All branches
              </button>
            ) : undefined
          }
          foot="Classification uses PitchBook's primary industry code, mapped to one leaf each (see Methods). Company attributes are current, not as of the deal date."
          table={{ columns: ["Segment", m === "cap" ? "Capital ($M)" : "Deals", "Share"], rows: items.map((x) => [x.label, m === "cap" ? x.value.toFixed(1) : fmtN(x.value), `${((x.value / (denom || 1)) * 100).toFixed(1)}%`]) }}
        >
          <p className={s.coverage} style={{ marginBottom: 10 }}>
            <span className={ok ? s.badge : `${s.badge} ${s.badgeFlag}`}>
              {ok ? "✓" : "!"} Reconciles: {items.length} segments sum to {fmt(sumSegs)}; {drill ? "branch" : "total"} {fmt(denom)}; difference {m === "cap" ? fmtCap(diff) : fmtN(diff)}
            </span>
          </p>
          <RankedBars
            items={items.map((x) => ({ ...x, share: x.value / (denom || 1) }))}
            fmt={fmt}
            onSelect={(id) => (drill ? set({ l: f.leaf === id ? null : id }) : set({ b: id, l: null }))}
            selectHint={drill ? "Click to filter to this leaf" : "Click to open this branch"}
          />
        </ChartFrame>
      </div>

      <div className={s.section}>
        <ChartFrame title={`${drill ? "Leaves" : "Branches"} over time`} subtitle={`${m === "cap" ? "Capital, $" : "Deals"} by ${f.gran}. Shared scale. ${rt}.`}>
          <SmallMultiples items={multiples} labels={labels} fmt={fmt} onSelect={(id) => (drill ? set({ l: id }) : set({ b: id }))} />
        </ChartFrame>
      </div>

      <div className={s.section}>
        <ChartFrame
          title={`${drill ? branchName + " leaves" : "All leaves"} by year`}
          subtitle={`${st.heat === "level" ? (m === "cap" ? "Capital invested" : "Deal count") : "Change against the prior calendar year"}. ${filterText(meta, base)}. All years since 2019.${lastYearPartial ? ` ${lastY} covers ${endMo} months${st.heat === "change" ? " and is compared with the same months of the prior year" : ""}.` : ""}`}
          actions={
            <Seg
              label="Show"
              value={st.heat}
              options={[
                ["level", "Level"],
                ["change", "Year-on-year change"],
              ]}
              onChange={(v) => set({ heat: v === "change" ? v : null })}
            />
          }
          table={{ columns: ["Leaf", ...years], rows: heatRows.map((r) => [r.label, ...r.values.map((v) => (v === null ? "" : st.heat === "change" ? `${(v * 100).toFixed(0)}%` : m === "cap" ? v.toFixed(0) : fmtN(v)))]) }}
        >
          <Heatmap rows={heatRows} cols={years} mode={st.heat} fmt={fmt} onSelectRow={(id) => set({ b: meta.leaves.find((l) => l.id === id)!.branch, l: id })} />
        </ChartFrame>
      </div>
    </>
  );
}
