"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { auditCoverage, auditCubes, exact, ledger, prior, validateRows, type Data } from "@/lib/ledger";
import type { Meta, Deal, Cubes } from "@/lib/types";
import { monthLabel } from "@/lib/query";
import { themes, segments } from "@/lib/classification";
import { clear, pages, useUrlState, type Setter, type UrlState } from "./state";
import { FilterBar } from "./FilterBar";
import { Overview } from "./views/Overview";
import { Industries } from "./views/Industries";
import { Deals } from "./views/Deals";
import { Methods } from "./views/Methods";
import { Audit, Icon, download, type Props } from "./Atlas";
import { filterText } from "./views/util";
import { fmtCap, fmtDate, fmtN } from "@/lib/format";

async function load<T>(name: string): Promise<T> {
  const r = await fetch(`/api/data/${name}`, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  if (r.headers.get("x-data-gzip") === "1" && r.body) {
    return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).json();
  }
  return r.json();
}

export function Dashboard() {
  const [data, update] = useState<Data>(),
    [failure, fail] = useState(false);
  useEffect(() => {
    let current = true;
    async function start() {
      const [meta, cubes] = await Promise.all([load<Meta>("meta.json"), load<Cubes>("cubes.json")]);
      if (!current) return;
      update({ meta, cubes, deals: null });
      try {
        const deals = validateRows(meta, await load<Deal[]>("deals.json"));
        if (current) update({ meta, cubes, deals });
      } catch {
        if (current)
          update({
            meta,
            cubes,
            deals: null,
            rowError: "Deal records are unavailable or failed validation. Cube totals remain available.",
          });
      }
    }
    start().catch(() => {
      if (current) fail(true);
    });
    return () => {
      current = false;
    };
  }, []);
  const [st, set] = useUrlState(data?.meta);
  if (failure)
    return (
      <main role="alert">
        Could not load market data. <button onClick={() => location.reload()}>Retry</button>
      </main>
    );
  if (!data || !st) return <main role="status">Loading market data…</main>;
  if (st.errors.length)
    return (
      <main>
        <h1>Check this selection</h1>
        <p role="alert">{st.errors.join(" ")}</p>
        <Link href="/">Reset selection</Link>
      </main>
    );
  return <Market data={data} st={st} set={set} />;
}
function Market({ data, st, set }: { data: Data; st: UrlState; set: Setter }) {
  const { meta, cubes } = data;
  const run = useMemo(() => {
    try {
      return auditCubes({ meta, cubes });
    } catch {
      return null;
    }
  }, [meta, cubes]);
  if (!run) return <main role="alert">Malformed market data. Check the source files before continuing.</main>;
  return <Shell data={data} st={st} set={set} run={run} />;
}
function Shell({ data, st, set, run }: { data: Data; st: UrlState; set: Setter; run: string[] }) {
  const { meta } = data,
    { view, f } = st;
  const coverage = useMemo(() => auditCoverage(data), [data]);
  const l = useMemo(() => ledger(data, f, coverage.gaps), [data, f, coverage]);
  const before = prior(f);
  const previous = before ? ledger(data, before, coverage.gaps) : null;
  const props: Props = { data, st, set, l, previous };
  const chips = [
    f.branch || f.leaf || f.band !== null || f.stage !== null || f.geo !== null ? filterText(meta, f) : null,
    st.theme ? themes.find((t) => t.id === st.theme)?.name + " · list only" : null,
    segments.find((t) => t.id === st.segment)?.name,
  ].filter(Boolean);
  const demo = meta.runId === "SYNTHETIC";
  const warnings = [
    ...run,
    ...l.issues,
    ...coverage.issues,
    ...meta.checks.filter((c) => c.status === "fail").map((c) => c.name + " · " + c.detail),
  ];
  const prelim = meta.months[f.to] >= meta.preliminaryFrom;
  const exportTotals = () =>
    download(
      [
        ["Period", "Months", "Cube", "Capital ($M)", "Deal count", "Preliminary", "Partial", "Scope", "Run"],
        ...l.series.map(({ p, v }) => [
          p.label,
          p.months.map((i) => meta.months[i]).join(" "),
          l.cur.cube,
          v.cap,
          v.n,
          p.preliminary ? "yes" : "no",
          p.partial ? "yes" : "no",
          filterText(meta, f),
          meta.runId,
        ]),
      ],
      "vc-totals",
    );
  return (
    <>
      <a href="#content" className="skip">
        Skip to data
      </a>
      <header>
        <div className="bar">
          <button className="logo" onClick={() => set({ v: "overview" })}>
            <svg viewBox="0 0 36 36" aria-hidden>
              <circle cx="27" cy="8.8" r="8.7" fill="#ff7758" />
              <path fill="#005846" d="M0 17A17 17 0 0 1 17 0v17ZM0 19.5h36a18 16.5 0 0 1-36 0" />
            </svg>
            Global VC
          </button>
          <nav aria-label="Views">
            {Object.entries(pages).map(([v, title]) => (
              <button key={v} aria-current={v === view ? "page" : undefined} onClick={() => set({ v })}>
                {title}
              </button>
            ))}
          </nav>
          <FilterBar meta={meta} st={st} set={set} />
        </div>
      </header>
      <div className="scope">
        <button
          className={"provenance" + (demo ? " demo" : "")}
          onClick={() => set({ v: "methods" })}
          title="Source and reconciliation"
        >
          {demo ? "Synthetic demo" : "PitchBook · " + fmtDate(meta.pulledOn)}
        </button>
        {prelim && <small>Preliminary from {monthLabel(meta.preliminaryFrom)}</small>}
        {(!!chips.length || view !== "overview") && (
          <span>
            Global · {fmtCap(l.global.cap)} · {fmtN(l.global.n)} deals
          </span>
        )}
        {!!chips.length && (
          <div className="active-cut">
            <b>{chips.join(" · ")}</b>
            <button className="txt" onClick={() => set(clear)}>
              Clear ×
            </button>
          </div>
        )}
      </div>
      <main id="content" className={view === "deals" && st.deal ? "view-profile" : "view-" + view}>
        {l.stageGap.n > 0 && (
          <p className="warning">
            <strong>Stage difference · {exact(l.stageGap)}</strong>
            <br />
            The stage total includes this amount. The matching records lack a mapped stage and are excluded from
            the filtered list.{" "}
            {view !== "methods" && (
              <button className="txt" onClick={() => set({ v: "methods" })}>
                See Methods
              </button>
            )}
          </p>
        )}
        {warnings.length > 0 && (
          <details className="warning">
            <summary>Reconciliation warning · {warnings[0]}</summary>
            {warnings.slice(1, 21).map((t, i) => (
              <p key={i}>{t}</p>
            ))}
            {warnings.length > 21 && (
              <button
                className="txt"
                onClick={() =>
                  download([["Run", "Discrepancy"], ...warnings.map((w) => [meta.runId, w])], "vc-reconciliation")
                }
              >
                Export all {fmtN(warnings.length)} warnings
              </button>
            )}
            <Audit l={l} data={data} />
          </details>
        )}
        {view === "overview" && <Overview {...props} />}
        {view === "industries" && <Industries {...props} />}
        {view === "deals" && <Deals {...props} key={JSON.stringify([f, st.theme, st.segment])} />}
        {view === "methods" && (
          <>
            <h1>Methods</h1>
            <p>
              {filterText(meta, f)} · {meta.runId}
            </p>
            <Audit l={l} data={data} />
            <Methods data={data} cubeIssues={run.length} coverage={coverage} />
          </>
        )}
        <footer>
          <span>
            {demo ? "Synthetic demo" : "PitchBook Data, Inc."} · USD · Through {monthLabel(meta.dataEnd)} ·
            Internal use only
          </span>
          <button className="txt" onClick={exportTotals}>
            <Icon name="export" /> Export market totals
          </button>
        </footer>
      </main>
    </>
  );
}
