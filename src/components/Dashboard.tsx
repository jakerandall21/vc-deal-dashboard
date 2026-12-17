"use client";
import { validBook, topCompanies, type LeadershipBook } from "@/lib/leadership";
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
import { segments, reviewKey, software, taxonomyVersion } from "@/lib/classification";
import { pages, useUrlState, type Setter, type UrlState } from "./state";
import { FilterBar, type FilterFocus } from "./FilterBar";
import { publicOnly } from "./Scope";
import s from "./Scope.module.css";
import { Overview } from "./views/Overview";
import { Industries } from "./views/Industries";
import { Deals } from "./views/Deals";
import { Methods } from "./views/Methods";
import { Explore } from "./views/Explore";
import { lensLabels, project, missingKeys, auditProjection } from "@/lib/surface";
import { Audit, Icon, download, type Props } from "./Atlas";
import { filterText, rangeText, scoped } from "./views/util";
import { comparisonSeries } from "@/lib/ledger";
import { categoryTitle, fmtN } from "@/lib/format";

import { load } from "./load";
import { Finder } from "./Finder";
import { Workspaces } from "./Workspaces";
import { Scenario, Receipt, ScenarioLine } from "./Scenario";
import { AnalysisNav } from "./AnalysisNav";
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
        if (!current) return;
        update({ meta, cubes, deals });
        if (process.env.NEXT_PUBLIC_ATLAS_LEADERSHIP === "1") {
          const book = await load<LeadershipBook>("leadership.json").catch(() => undefined);
          if (current && book && validBook(book, meta.runId, topCompanies(deals), deals))
            update({ meta, cubes, deals, leadership: book });
        }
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
  if (st.f.omit && data.deals && missingKeys(data.deals, st.f.omit).length)
    return (
      <main>
        <h1>Scenario Unavailable</h1>
        <p role="alert">Some IDs are absent in this release. No partial scenario has been applied.</p>
        <button className="btn" onClick={() => set({ ex: null, asof: null })}>
          Restore All Rounds
        </button>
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
  const team = st.reviewSet === "team";
  const stamp = reviewStamp(meta.runId, reviews);
  useEffect(() => {
    if (stamp && !st.reviewSet) set({ reviews: stamp }, true);
  }, [stamp, st.reviewSet, set]);
  const [localOnly, storageIssue] = useState(false);
  const coverage = useMemo(() => auditCoverage(data), [data]);
  const adjusted = useMemo(() => {
    const reviewed =
      !team && reviews.size && data.deals
        ? {
            ...data,
            deals: data.deals.map((d) => {
              const id = reviews.get(reviewKey(d));
              return id && software(meta, meta.leaves[d.leaf].id) ? { ...d, reviewedSegment: id } : d;
            }),
          }
        : data;
    return project(reviewed, st.f, st.lens);
  }, [data, st.f, st.lens, reviews, meta, team]);
  function review(key: string, id: string) {
    const next = new Map(reviews);
    if (id) next.set(key, id);
    else next.delete(key);
    try {
      const logKey = storage + ".history";
      const log = JSON.parse(localStorage.getItem(logKey) ?? "[]");
      const entry = { at: new Date().toISOString(), key, from: reviews.get(key) ?? "", to: id };
      localStorage.setItem(storage, JSON.stringify([...next]));
      localStorage.setItem(logKey, JSON.stringify([entry, ...(Array.isArray(log) ? log : [])]));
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
        <h1>{lensLabels[st.lens]}</h1>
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
      {team && reviews.size > 0 && (
        <p className="warning">
          Team View · Standard Taxonomy.{" "}
          <button className="txt" onClick={() => set({ reviews: stamp }, true)}>
            Apply Personal Decisions
          </button>
        </p>
      )}
      {!team && st.reviewSet && st.reviewSet !== stamp && (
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
        reviews={team ? 0 : reviews.size}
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
  const previous = useMemo(() => {
    const cut = prior(f);
    return cut ? ledger(data, cut, coverage.gaps) : null;
  }, [data, f, coverage]);

  const demo = meta.runId === "SYNTHETIC";
  const warnings = [
    ...run,
    ...(data.deals ? auditProjection(l) : l.issues),
    ...(previous && data.deals ? auditProjection(previous).map((x) => "Comparison · " + x) : []),
    ...coverage.issues,
    ...meta.checks.filter((c) => c.status === "fail").map((c) => c.name + " · " + c.detail),
  ];
  const [target, inspect] = useState<Parameters<Props["inspect"]>[0] | null>(null);
  const [focus, show] = useState<FilterFocus | null>(null);
  const [panel, showPanel] = useState<{ model?: boolean; key?: string } | null>(null);
  const props: Props = {
    model: (key) => showPanel({ model: true, key }),
    explain: (key) => showPanel({ key }),
    editFilters: () => show("Filters"),
    editPeriod: () => show("Period"),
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
  const exportTotals = () => {
    const paired = comparisonSeries(f, l.series, previous);
    download(
      scoped(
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
            "Paired Months",
            "Paired Capital ($M)",
            "Paired Deal Count",
            "Paired Preliminary",
          ],
          ...l.series.map(({ p, v }, i) => [
            p.label,
            p.months.map((i) => meta.months[i]).join(" "),
            l.cur.cube,
            v.cap,
            v.n,
            p.preliminary ? "yes" : "no",
            p.partial ? "yes" : "no",
            filterText(meta, f),
            meta.runId,
            lensLabels[st.lens] + (f.omit ? " · " + f.omit.join(" ") : ""),
            paired[i] ? rangeText(meta, { ...f, ...paired[i] }) : null,
            paired[i]?.v.cap ?? null,
            paired[i]?.v.n ?? null,
            paired[i] ? (meta.months[paired[i].to] >= meta.preliminaryFrom ? "yes" : "no") : null,
          ]),
        ],
        props,
      ),
      "vc-totals",
    );
  };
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
            Atlas
          </button>
          <nav aria-label="Views">
            {(["overview", "industries", "deals", "investors"] as const).map((v) => (
              <button
                key={v}
                aria-current={
                  v === (view === "deals" && st.desk === "investors" ? "investors" : view)
                    ? "page"
                    : undefined
                }
                onClick={() =>
                  set(
                    v === "investors"
                      ? { v: "deals", desk: "investors" }
                      : v === "deals"
                        ? { v, desk: "companies" }
                        : { v },
                  )
                }
              >
                <Icon name={v} />
                {v === "investors" ? "Investors" : pages[v]}
              </button>
            ))}
          </nav>
          <div className={s.utilities}>
            {!props.blocked && <Finder p={props} target={target} change={inspect} />}
            <AnalysisNav p={props} launcher />
            {!props.blocked && <Workspaces p={props} />}
            <ChartExport p={props} />
          </div>
        </div>
      </header>
      {st.asof && st.asof !== meta.runId && (
        <div role="alert" className="warning">
          This link was created for a different release. Viewing {meta.runId}.{" "}
          <button className="txt" onClick={() => set({ asof: null }, true)}>
            Use This Release
          </button>
        </div>
      )}
      {panel &&
        (panel.model ? (
          <Scenario p={props} initial={panel.key} close={() => showPanel(null)} />
        ) : (
          <Receipt p={props} metric={panel.key} close={() => showPanel(null)} />
        ))}
      <FilterBar p={props} focus={focus} show={show} />
      <main id="content" className={view === "deals" && st.deal ? "view-profile" : "view-" + view}>
        {view !== "overview" && !publicOnly(props) && st.lens !== "all" && <ScenarioLine p={props} />}
        {!publicOnly(props) && l.stageGap.n > 0 && (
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
        {warnings.length > 0 && view !== "methods" && !publicOnly(props) ? (
          <p role="alert">
            Market figures withheld until the source checks reconcile.{" "}
            <button className="txt" onClick={() => set({ v: "methods" })}>
              See Methods
            </button>
          </p>
        ) : (
          <>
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
                    <summary>Comparison · {rangeText(meta, before!)}</summary>
                    <Audit l={previous} data={data} />
                  </details>
                )}
                <Methods f={f} data={original} cubeIssues={run.length} coverage={coverage} />
              </>
            )}
          </>
        )}
        {!publicOnly(props) && (
          <footer>
            <span>
              {demo ? "Synthetic Demo" : "PitchBook Data, Inc."} · USD · Through {monthLabel(meta.dataEnd)} ·
              Internal use only
            </span>
            <button className="txt" onClick={() => set({ v: "methods" })}>
              Methods
            </button>
            <button className="txt" disabled={props.blocked} onClick={exportTotals}>
              <Icon name="export" /> Export Market Totals
            </button>
          </footer>
        )}
      </main>
    </>
  );
}
