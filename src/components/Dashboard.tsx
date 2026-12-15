"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  auditCoverage,
  auditCubes,
  exact,
  ledger,
  unknownStage,
  prior,
  validateRows,
  type Data,
} from "@/lib/ledger";
import type { Meta, Deal, Cubes } from "@/lib/types";
import { monthLabel } from "@/lib/query";
import { themes, segments, reviewKey, software, taxonomyVersion } from "@/lib/classification";
import { clear, pages, useUrlState, type Patch, type Setter, type UrlState } from "./state";
import { FilterBar } from "./FilterBar";
import { Overview } from "./views/Overview";
import { Industries } from "./views/Industries";
import { Deals } from "./views/Deals";
import { Methods } from "./views/Methods";
import { Explore } from "./views/Explore";
import { lenses, project, auditProjection } from "@/lib/surface";
import { Audit, Icon, Picker, download, type Props } from "./Atlas";
import { filterText } from "./views/util";
import { categoryTitle, fmtCap, fmtDate, fmtN } from "@/lib/format";

import { load } from "./load";
import { Finder } from "./Finder";
import { Saved } from "./Library";
import { ChartExport } from "./ChartExport";

export function Dashboard() {
  const [data, update] = useState<Data>(),
    [failure, fail] = useState(false);
  useEffect(() => {
    let current = true;
    async function start() {
      const [source, cubes] = await Promise.all([load<Meta>("meta.json"), load<Cubes>("cubes.json")]);
      if (!current) return;
      const labels = <T extends { name: string }>(xs: T[]) =>
        xs.map((x) => ({ ...x, name: categoryTitle(x.name) }));
      const meta = {
        ...source,
        leaves: labels(source.leaves),
        branches: labels(source.branches),
        geos: labels(source.geos),
        stages: labels(source.stages),
      };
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
        <h1>Check This Selection</h1>
        <p role="alert">{st.errors.join(" ")}</p>
        <Link href="/">Reset Selection</Link>
      </main>
    );
  return <Market data={data} st={st} set={set} />;
}
function reviewStamp(run: string, decisions: Map<string, string>) {
  if (!decisions.size) return null;
  const label = JSON.stringify([taxonomyVersion, run, [...decisions].sort(([a], [b]) => a.localeCompare(b))]);
  let hash = 2166136261;
  for (const c of label) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(36);
}
function Market({ data, st, set }: { data: Data; st: UrlState; set: Setter }) {
  const { meta, cubes } = data;
  const storage = "atlas.reviews." + taxonomyVersion + "." + meta.runId;
  const [reviews, write] = useState<Map<string, string>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storage) ?? "[]");
      if (Array.isArray(saved))
        return new Map(
          saved.filter(
            (x) => Array.isArray(x) && typeof x[0] === "string" && segments.some((s) => s.id === x[1]),
          ),
        );
    } catch {}
    return new Map();
  });
  const stamp = reviewStamp(meta.runId, reviews);
  useEffect(() => {
    if (stamp && !st.reviewSet) set({ reviews: stamp }, true);
  }, [stamp, st.reviewSet, set]);
  const [localOnly, storageIssue] = useState(false);
  const coverage = useMemo(() => auditCoverage(data), [data]);
  const adjusted = useMemo(() => {
    const reviewed =
      reviews.size && data.deals
        ? {
            ...data,
            deals: data.deals.map((d) => {
              const id = reviews.get(reviewKey(d));
              return id && software(meta, meta.leaves[d.leaf].id) ? { ...d, reviewedSegment: id } : d;
            }),
          }
        : data;
    return project(reviewed, st.f, st.lens);
  }, [data, st, reviews, meta]);
  function review(key: string, id: string) {
    const next = new Map(reviews);
    if (id) next.set(key, id);
    else next.delete(key);
    try {
      localStorage.setItem(storage, JSON.stringify([...next]));
      storageIssue(false);
    } catch {
      storageIssue(true);
    }
    write(next);
    set({ reviews: reviewStamp(meta.runId, next) }, true);
  }
  const run = useMemo(() => {
    try {
      return auditCubes({ meta, cubes });
    } catch {
      return null;
    }
  }, [meta, cubes]);
  if (!run) return <main role="alert">Malformed market data. Check the source files before continuing.</main>;
  const before = prior(st.f);
  const stageBlocked =
    st.f.stage !== null && (unknownStage(adjusted, st.f) || (before && unknownStage(adjusted, before)));
  const locked = !!(run.length || coverage.issues.length || meta.checks.some((c) => c.status === "fail"));
  if (st.lens !== "all" && (stageBlocked || !data.deals || locked))
    return (
      <main>
        <h1>{lenses[st.lens]}</h1>
        <p role="status">
          {stageBlocked
            ? "An excluded round has no mapped stage in one of these periods. Clear Stage to keep this exclusion."
            : locked
              ? "Exclusions require a reconciled snapshot. Check Methods."
              : (data.rowError ?? "Checking individual rounds…")}
        </p>
        {stageBlocked && (
          <button className="btn primary" onClick={() => set({ st: null })}>
            Clear Stage
          </button>
        )}{" "}
        <button className="btn" onClick={() => set({ ex: null })}>
          Restore All Rounds
        </button>
      </main>
    );
  return (
    <>
      {st.reviewSet && st.reviewSet !== stamp && (
        <p role="alert">
          This link used a different set of local software classifications. Segment totals may differ.{" "}
          <button className="txt" onClick={() => set({ reviews: stamp }, true)}>
            Use This Browser’s Decisions
          </button>
        </p>
      )}
      {localOnly && <p role="alert">Browser storage unavailable. Changes last until reload.</p>}
      <Shell
        data={adjusted}
        original={data}
        coverage={coverage}
        review={review}
        reviews={reviews.size}
        st={st}
        set={set}
        run={run}
      />
    </>
  );
}
function Shell({
  data,
  original,
  coverage,
  review,
  reviews,
  st,
  set,
  run,
}: {
  data: Data;
  original: Data;
  coverage: ReturnType<typeof auditCoverage>;
  review: Props["review"];
  reviews: number;
  st: UrlState;
  set: Setter;
  run: string[];
}) {
  const { meta } = data,
    { view, f } = st;

  const l = useMemo(() => ledger(data, f, coverage.gaps), [data, f, coverage]);
  const before = prior(f);
  const previous = before ? ledger(data, before, coverage.gaps) : null;

  const chips: { label: string; clear: Patch }[] = [];
  const industry = f.leaf
    ? meta.leaves.find((x) => x.id === f.leaf)
    : meta.branches.find((x) => x.id === f.branch);
  if (industry) chips.push({ label: industry.name, clear: { l: null, b: null, seg: null } });
  if (f.stage !== null) chips.push({ label: meta.stages[f.stage].name, clear: { st: null } });
  if (f.geo !== null) chips.push({ label: meta.geos[f.geo].name, clear: { geo: null } });
  if (f.band !== null) chips.push({ label: meta.bands[f.band].name, clear: { band: null } });
  if (st.theme)
    chips.push({
      label: themes.find((t) => t.id === st.theme)!.name + " · Rounds Only",
      clear: { theme: null },
    });
  if (st.segment)
    chips.push({ label: segments.find((t) => t.id === st.segment)!.name, clear: { seg: null } });
  const demo = meta.runId === "SYNTHETIC";
  const warnings = [
    ...run,
    ...(data.deals ? auditProjection(l) : l.issues),
    ...(previous && data.deals ? auditProjection(previous).map((x) => "Comparison · " + x) : []),
    ...coverage.issues,
    ...meta.checks.filter((c) => c.status === "fail").map((c) => c.name + " · " + c.detail),
  ];
  const [target, inspect] = useState<Parameters<Props["inspect"]>[0] | null>(null);
  const props: Props = {
    gaps: coverage.gaps,
    inspect,
    data,
    st,
    set,
    l,
    previous,
    review,
    reviews,
    blocked: !!warnings.length,
  };
  if (st.lens !== "all" && warnings.length)
    return (
      <main role="alert">
        Adjusted totals withheld. {warnings[0]}{" "}
        <button className="txt" onClick={() => set({ ex: null, v: "methods" })}>
          See Source Checks
        </button>
      </main>
    );
  const prelim = meta.months[f.to] >= meta.preliminaryFrom;
  const exportTotals = () =>
    download(
      [
        [
          "Period",
          "Months",
          "Cube",
          "Capital ($M)",
          "Deal Count",
          "Preliminary",
          "Partial",
          "Scope",
          "Run",
          "Round Selection",
        ],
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
          lenses[st.lens],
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
              <button key={v} aria-current={v === view ? "page" : undefined} onClick={() => set(v==="explore" ? {v,chart:"review"} : { v })}>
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
          title="Source and Reconciliation"
        >
          {demo ? "Synthetic Demo" : "PitchBook · " + fmtDate(meta.pulledOn)}
        </button>
        {prelim && <small>Preliminary from {monthLabel(meta.preliminaryFrom)}</small>}
        <Finder p={props} target={target} change={inspect} />
        <Saved p={props} />
        <ChartExport p={props} />
        <Picker
          label="Round Selection"
          value={st.lens}
          choices={lenses}
          onChange={(ex) => set({ ex: ex === "all" ? null : ex })}
        />
        {reviews > 0 && <small>Manual Classifications · {reviews} local</small>}
        {(!!chips.length || view !== "overview") && (
          <span>
            {st.lens === "all" ? "Global" : "Adjusted Global"} · {fmtCap(l.global.cap)} · {fmtN(l.global.n)}{" "}
            deals
          </span>
        )}
        {st.lens !== "all" && (
          <div className="lensnote">
            <b>
              Global Exclusions · {fmtCap(l.removed.cap)} · {fmtN(l.removed.n)}{" "}
              {l.removed.n === 1 ? "round" : "rounds"}
            </b>
            <span>
              Selection · {fmtCap(l.rawSelected.cap)} before exclusions · {fmtCap(l.removedHere.cap)} excluded
            </span>
            <button className="txt" onClick={() => set({ v: "methods" })}>
              Reconciliation
            </button>
          </div>
        )}
        {!!chips.length && (
          <div className="active-cut">
            {chips.map(({ label, clear: patch }) => (
              <button
                key={Object.keys(patch)[0]}
                className="cut"
                aria-label={"Remove " + label}
                onClick={() => set(patch)}
              >
                {label}
                <i aria-hidden>×</i>
              </button>
            ))}
            {chips.length > 1 && (
              <button className="txt" onClick={() => set(clear)}>
                Clear All Filters
              </button>
            )}
          </div>
        )}
      </div>
      <main id="content" className={view === "deals" && st.deal ? "view-profile" : "view-" + view}>
        {l.stageGap.n > 0 && (
          <p className="warning">
            <strong>Stage Difference · {exact(l.stageGap)}</strong>
            <br />
            The stage total includes this amount. The matching records lack a mapped stage and are excluded
            from the filtered list.{" "}
            {view !== "methods" && (
              <button className="txt" onClick={() => set({ v: "methods" })}>
                See Methods
              </button>
            )}
          </p>
        )}
        {warnings.length > 0 && (
          <details className="warning">
            <summary>Reconciliation Warning · {warnings[0]}</summary>
            {warnings.slice(1, 21).map((t, i) => (
              <p key={i}>{t}</p>
            ))}
            {warnings.length > 21 && (
              <button
                className="txt"
                onClick={() =>
                  download(
                    [["Run", "Discrepancy"], ...warnings.map((w) => [meta.runId, w])],
                    "vc-reconciliation",
                  )
                }
              >
                Export all {fmtN(warnings.length)} warnings
              </button>
            )}
            <Audit l={l} data={data} />
          </details>
        )}
        {view === "explore" && <Explore {...props} />}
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
            {previous && (
              <details className="source">
                <summary>
                  Prior Period · {monthLabel(meta.months[before!.from])} –{" "}
                  {monthLabel(meta.months[before!.to])}
                </summary>
                <Audit l={previous} data={data} />
              </details>
            )}
            <Methods f={f} data={original} cubeIssues={run.length} coverage={coverage} />
          </>
        )}
        <footer>
          <span>
            {demo ? "Synthetic Demo" : "PitchBook Data, Inc."} · USD · Through {monthLabel(meta.dataEnd)} ·
            Internal use only
          </span>
          <button className="txt" onClick={exportTotals}>
            <Icon name="export" /> Export Market Totals
          </button>
        </footer>
      </main>
    </>
  );
}
