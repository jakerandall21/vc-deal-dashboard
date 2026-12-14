"use client";
import { useId, useMemo } from "react";
import {
  breadcrumb,
  capText,
  changeText,
  dealsText,
  headline,
  resolve,
  scopeHref,
  scopeName,
  themeResolve,
  topCompanies,
  topDeals,
  type By,
  type Dataset,
  type GlobalState,
  type Group,
  type Resolution,
  type Scope,
} from "@/lib/v2";
import { Breadcrumb, CoverageTag, ResultNotes, UnavailableNote } from "./Annotations";
import { ALL_CONTROLS, Controls, DEFAULT_SPLIT } from "./Controls";
import { AnnotationList, CompanySummaryTable, DealViewTable, GroupsTable, SeriesTable } from "./tables";
import type { UrlState } from "./useGlobalState";
import { MEASURE_NAME, cap, count, share } from "./fmt";
import p from "./page.module.css";

const SPLIT_NAME: Record<string, string> = { stage: "stage", geo: "geography", band: "deal size" };

const CHILD_LABEL: Record<Scope["kind"], { title: string; header: string }> = {
  all: { title: "Branches", header: "Branch" },
  branch: { title: "Leaves", header: "Leaf" },
  leaf: { title: "Segments", header: "Segment" },
  segment: { title: "Companies", header: "Company" },
  theme: { title: "Companies", header: "Company" },
  company: { title: "Rounds", header: "Round" },
};

/** Page-local URL key for the optional AI split lens at All VC and branch level. */
export const AI_LENS_KEY = "ai";

/** Panel ids; each panel's data sits in a wrapper with data-panel set to one of these, where charts are slotted in. */
export type PanelId = "trend" | "split" | "composition" | "companies" | "deals";

/** All data the Explore template shows for one scope and state. Each field is one lib call. */
export interface ScopeData {
  head: ReturnType<typeof headline>;
  trend: Resolution;
  split: Resolution;
  splitBy: By;
  composition: Resolution;
  aiSplit: Resolution | null;
  companies: ReturnType<typeof topCompanies>;
  deals: ReturnType<typeof topDeals>;
}

/**
 * The exact lib calls behind the Explore template. Theme scopes go through themeResolve
 * (same answer as resolve with a theme scope); everything else through resolve.
 */
export function scopeData(ds: Dataset, scope: Scope, state: GlobalState, aiLens: boolean, themeSlug?: string): ScopeData {
  const ask = (by: By | null): Resolution => (scope.kind === "theme" && themeSlug ? themeResolve(ds, themeSlug, state, by) : resolve(ds, { scope, state, by }));
  const splitBy: By = state.split ?? DEFAULT_SPLIT;
  const lensable = scope.kind === "all" || scope.kind === "branch";
  return {
    head: headline(ds, scope, state),
    trend: ask(null),
    split: ask(splitBy),
    splitBy,
    composition: ask("children"),
    aiSplit: lensable && aiLens ? resolve(ds, { scope, state, by: "segments" }) : null,
    companies: topCompanies(ds, scope, state, 10),
    deals: topDeals(ds, scope, state, 10),
  };
}

function Panel({ id, title, children }: { id: PanelId; title: string; children: React.ReactNode }) {
  const hid = useId();
  return (
    <section className={p.panel} aria-labelledby={hid} data-section={id}>
      <div className={p.panelHead}>
        <h2 id={hid}>{title}</h2>
      </div>
      {children}
    </section>
  );
}

/** Coverage, lens, warnings, notes and overlap of a resolve() result, or its unavailable reason. */
function ResultFrame({ r, children }: { r: Resolution; children: (ok: Extract<Resolution, { status: "ok" }>) => React.ReactNode }) {
  if (r.status !== "ok") return <UnavailableNote reason={r.reason} />;
  return (
    <>
      <CoverageTag coverage={r.coverage} mixed={r.mixedSources} />
      <ResultNotes lens={r.lens} warnings={r.warnings} notes={r.notes} overlap={r.overlap} />
      {children(r)}
    </>
  );
}

/**
 * The ONE Explore template: breadcrumb, h1, headline with stats, controls, then five panels
 * (trend, split by, composition, top companies, top deals). Used at every drill level and
 * for theme pages. Every panel renders its coverage tag and all notes; data sits in
 * [data-panel] wrappers as accessible tables until charts are slotted in.
 */
export function ScopeTemplate({ ds, url, scope, themeSlug, intro }: { ds: Dataset; url: UrlState; scope: Scope; themeSlug?: string; intro?: React.ReactNode }) {
  const state = url.state!;
  const aiOn = url.params.get(AI_LENS_KEY) === "1";
  const data = useMemo(() => scopeData(ds, scope, state, aiOn, themeSlug), [ds, scope, state, aiOn, themeSlug]);
  const name = scopeName(ds, scope);
  const crumbs = breadcrumb(ds, scope, state);
  const floor = capText(ds.meta.dealFloor);
  const m = state.measure;
  const companyHref = (companyId: string, hash?: string) => scopeHref(ds, { kind: "company", companyId }, state, hash);
  const groupHref = (g: Group): string | null => {
    if (!g.drill) return null;
    if (g.drill.scope) return scopeHref(ds, g.drill.scope, state, g.drill.hash);
    if (g.drill.filter) return url.patchHref(g.drill.filter);
    return null;
  };
  const child = CHILD_LABEL[scope.kind];
  const rangeOf = (r: Resolution) => (r.status === "ok" ? r.range : "");
  const lensable = scope.kind === "all" || scope.kind === "branch";

  return (
    <div className={p.grid}>
      <div className={p.pageHead}>
        <Breadcrumb crumbs={crumbs} />
        <h1>{name}</h1>
        {intro}
        {data.head.status === "ok" ? (
          <>
            <p className={p.lede} data-headline="">
              {data.head.sentence}
            </p>
            <dl className={p.stats}>
              <div>
                <dt>Capital</dt>
                <dd>{cap(data.head.stats.cap)}</dd>
              </div>
              <div>
                <dt>Deals</dt>
                <dd>{count(data.head.stats.n)}</dd>
              </div>
              {data.head.stats.shareOfParent && (
                <div>
                  <dt>Share of {data.head.stats.shareOfParent.parentName}</dt>
                  <dd>
                    {share(data.head.stats.shareOfParent.cap)} of capital
                    <span className={p.sub}>
                      {share(data.head.stats.shareOfParent.n)} of deals, parent from the {data.head.stats.shareOfParent.parentSource === "pivot" ? "pivot tables" : "deal rows"}
                    </span>
                  </dd>
                </div>
              )}
              {data.head.stats.change && (
                <div>
                  <dt>Change on the prior period</dt>
                  <dd>
                    Capital {data.head.stats.change.cap === null ? "not comparable" : changeText(data.head.stats.change.cap)}
                    <span className={p.sub}>
                      Deals {data.head.stats.change.n === null ? "not comparable" : changeText(data.head.stats.change.n)}. {data.head.stats.change.priorRange}: {capText(data.head.stats.change.prior.cap)} across{" "}
                      {dealsText(data.head.stats.change.prior.n)}
                    </span>
                  </dd>
                </div>
              )}
            </dl>
            <CoverageTag coverage={data.head.coverage} />
            <ResultNotes lens={data.head.lens} />
          </>
        ) : (
          <UnavailableNote reason={data.head.reason} />
        )}
      </div>

      <Controls ds={ds} url={url} show={ALL_CONTROLS} />

      <Panel id="trend" title="Trend">
        <ResultFrame r={data.trend}>
          {(r) => (
            <div data-panel="trend" className={p.slot}>
              <SeriesTable series={r.series} measure={m} caption={`${name}: capital and deal count by ${state.gran}, ${r.range}`} />
              <AnnotationList annotations={r.annotations} series={r.series} hrefOf={(a) => companyHref(a.deal.companyId, `deal-${a.deal.id}`)} />
            </div>
          )}
        </ResultFrame>
      </Panel>

      <div className={p.half}>
        <Panel id="split" title={`Split by ${SPLIT_NAME[data.splitBy] ?? data.splitBy}`}>
          <ResultFrame r={data.split}>
            {(r) => (
              <div data-panel="split" className={p.slot}>
                {r.groups && (
                  <GroupsTable
                    groups={r.groups}
                    measure={m}
                    caption={`${name} by ${SPLIT_NAME[data.splitBy] ?? data.splitBy}, ${r.range}${r.ranked ? `, ranked by ${MEASURE_NAME[m].toLowerCase()}` : ""}`}
                    nameHeader={SPLIT_NAME[data.splitBy] ? SPLIT_NAME[data.splitBy][0].toUpperCase() + SPLIT_NAME[data.splitBy].slice(1) : "Group"}
                    hrefOf={groupHref}
                  />
                )}
                {r.groups?.some((g) => g.drill?.filter) && <p className={p.status}>Each linked name sets that filter on this page.</p>}
              </div>
            )}
          </ResultFrame>
        </Panel>
      </div>

      <div className={p.half}>
        <Panel id="composition" title="Composition">
          <ResultFrame r={data.composition}>
            {(r) => (
              <div data-panel="composition" className={p.slot}>
                {r.groups && r.groups.length > 0 ? (
                  <GroupsTable
                    groups={r.groups}
                    measure={m}
                    caption={`${child.title} of ${name}, ${r.range}${r.ranked ? `, ranked by ${MEASURE_NAME[m].toLowerCase()}` : ""}`}
                    nameHeader={child.header}
                    hrefOf={groupHref}
                    showSource={r.mixedSources}
                    limit={scope.kind === "segment" || scope.kind === "theme" ? 25 : undefined}
                  />
                ) : (
                  <p className={p.status}>No {child.title.toLowerCase()} have deals in this period with these filters.</p>
                )}
              </div>
            )}
          </ResultFrame>
          {lensable && (
            <div className={p.slot}>
              <label className={p.toggle}>
                <input type="checkbox" checked={aiOn} onChange={(e) => url.update({}, { [AI_LENS_KEY]: e.target.checked ? "1" : null })} />
                Show the AI split ({floor} deals tagged AI and machine learning, other {floor} deals, and deals under {floor})
              </label>
              {data.aiSplit && (
                <ResultFrame r={data.aiSplit}>
                  {(r) =>
                    r.groups && (
                      <div data-panel="composition-ai" className={p.slot}>
                        <GroupsTable groups={r.groups} measure={m} caption={`AI split of ${name}, ${r.range}`} nameHeader="Segment" hrefOf={groupHref} showSource />
                      </div>
                    )
                  }
                </ResultFrame>
              )}
            </div>
          )}
        </Panel>
      </div>

      <div>
        <Panel id="companies" title="Top companies">
          {data.companies.status !== "ok" ? (
            <UnavailableNote reason={data.companies.reason} />
          ) : (
            <>
              <CoverageTag coverage={data.companies.coverage} />
              <div data-panel="companies" className={p.slot}>
                {data.companies.items.length ? (
                  <CompanySummaryTable
                    items={data.companies.items}
                    caption={`Top ${data.companies.items.length} of ${count(data.companies.count)} companies in ${name} by ${floor} capital raised, ${rangeOf(data.trend) || "this period"}`}
                    floorText={`${floor}+`}
                    hrefOf={(c) => companyHref(c.companyId)}
                  />
                ) : (
                  <p className={p.status}>No company raised a round of {floor} or more in this scope and period.</p>
                )}
              </div>
            </>
          )}
        </Panel>
      </div>

      <div>
        <Panel id="deals" title="Top deals">
          {data.deals.status !== "ok" ? (
            <UnavailableNote reason={`Top deals are hidden. ${data.deals.reason}`} />
          ) : (
            <>
              <CoverageTag coverage={data.deals.coverage} />
              {state.exclude !== null && <p className={p.status}>Deals marked as excluded by the lens are left out of the totals on this page.</p>}
              <div data-panel="deals" className={p.slot}>
                {data.deals.items.length ? (
                  <DealViewTable
                    items={data.deals.items}
                    caption={`Largest ${data.deals.items.length} of ${count(data.deals.count)} deals of ${floor} or more in ${name}, ${rangeOf(data.trend) || "this period"}`}
                    hrefOf={(v) => companyHref(v.deal.companyId, v.anchor)}
                  />
                ) : (
                  <p className={p.status}>No deals of {floor} or more in this scope and period.</p>
                )}
              </div>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
