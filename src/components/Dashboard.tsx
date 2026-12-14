"use client";
import { useEffect, useMemo, useState } from "react";
import type { Cubes, Deal, Meta } from "@/lib/types";
import { useUrlState, type View } from "./state";
import { FilterBar } from "./FilterBar";
import { Overview } from "./views/Overview";
import { Industries } from "./views/Industries";
import { Deals } from "./views/Deals";
import { Methods } from "./views/Methods";
import { monthLabel } from "@/lib/query";
import s from "./dash.module.css";

export interface Data {
  meta: Meta;
  cubes: Cubes;
  deals: Deal[] | null;
}

async function load<T>(name: string): Promise<T> {
  const r = await fetch(`/api/data/${name}`, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  if (r.headers.get("x-data-gzip") === "1" && r.body) {
    return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).json();
  }
  return r.json();
}

export function Dashboard() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([load<Meta>("meta.json"), load<Cubes>("cubes.json")])
      .then(([meta, cubes]) => {
        setData({ meta, cubes, deals: null });
        load<Deal[]>("deals.json")
          .then((deals) => setData((d) => (d ? { ...d, deals } : d)))
          .catch(() => setData((d) => (d ? { ...d, deals: [] } : d)));
      })
      .catch((e) => setErr(String(e)));
  }, []);
  const [st, set] = useUrlState(data?.meta ?? null);
  const chips = useMemo(() => {
    if (!data || !st) return [];
    const m = data.meta;
    const out: { k: string[]; label: string }[] = [];
    if (st.f.leaf) out.push({ k: ["l", "b"], label: m.leaves.find((l) => l.id === st.f.leaf)!.name });
    else if (st.f.branch) out.push({ k: ["b"], label: m.branches.find((b) => b.id === st.f.branch)!.name });
    if (st.f.stage !== null) out.push({ k: ["st"], label: m.stages[st.f.stage].name });
    if (st.f.geo !== null) out.push({ k: ["geo"], label: m.geos[st.f.geo].name });
    if (st.f.band !== null) out.push({ k: ["band"], label: m.bands[st.f.band].name });
    return out;
  }, [data, st]);

  if (err) return <div className={s.page}><p className={s.loading}>Could not load data ({err}).</p></div>;
  if (!data || !st) return <div className={s.page}><p className={s.loading}>Loading PitchBook data</p></div>;
  const { meta } = data;
  const tabs: [View, string][] = [
    ["overview", "Overview"],
    ["industries", "Industries"],
    ["deals", "Deals"],
    ["methods", "Methods"],
  ];
  return (
    <div className={s.page}>
      <header className={s.mast}>
        <div>
          <p className={s.kicker}>Global venture capital</p>
          <h1 className={s.h1}>Venture deal activity</h1>
        </div>
        <p className={s.source}>
          Source: PitchBook Data, Inc. Data through {monthLabel(meta.dataEnd)}, pulled {meta.pulledOn}. Completed VC deals with a disclosed size.
        </p>
      </header>
      <nav className={s.nav} aria-label="Views">
        {tabs.map(([v, l]) => (
          <button key={v} aria-current={st.view === v ? "page" : undefined} onClick={() => set({ v: v === "overview" ? null : v })}>
            {l}
          </button>
        ))}
      </nav>
      {st.view !== "methods" && <FilterBar meta={meta} f={st.f} set={set} />}
      {st.view !== "methods" && chips.length > 0 && (
        <div className={s.chips} aria-label="Active filters">
          {chips.map((c) => (
            <span key={c.label} className={s.chip}>
              {c.label}
              <button aria-label={`Remove ${c.label}`} onClick={() => set(Object.fromEntries(c.k.map((k) => [k, null])))}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <main>
        {st.view === "overview" && <Overview data={data} st={st} set={set} />}
        {st.view === "industries" && <Industries data={data} st={st} set={set} />}
        {st.view === "deals" && <Deals data={data} st={st} set={set} />}
        {st.view === "methods" && <Methods data={data} />}
      </main>
      <footer className={s.foot}>
        Source: PitchBook Data, Inc. Universe: {meta.universe} Run {meta.runId}. Months from {monthLabel(meta.preliminaryFrom)} are preliminary. Internal use only.
      </footer>
    </div>
  );
}
