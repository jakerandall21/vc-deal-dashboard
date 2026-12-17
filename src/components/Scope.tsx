import { useState, useRef, useEffect } from "react";
import { fmtCap, fmtDate, fmtN } from "@/lib/format";
import { monthLabel, type Agg } from "@/lib/query";
import { comparisonLabel, windowEnding } from "@/lib/periods";
import { rowScope, totalRows, prior, minus } from "@/lib/ledger";
import { themes, segments } from "@/lib/classification";
import { pages } from "./state";
import { lensLabels } from "@/lib/surface";
import { Dialog, Icon, type Props } from "./Atlas";
import { analysisLocation } from "./AnalysisNav";
import { filterText, rangeText } from "./views/util";
import s from "./Scope.module.css";

export const hasList = ({ st }: Props) =>
  st.view === "overview" || st.view === "industries" || st.view === "deals";
export const publicOnly = ({ st }: Props) => st.view === "explore" && st.chart === "research";
export const describe = (v: Agg, unit = "deal") =>
  fmtCap(v.cap) + " · " + fmtN(v.n) + " " + unit + (v.n === 1 ? "" : "s");

export function Scope({ p, edit }: { p: Props; edit: () => void }) {
  const { data, st, l, set, blocked } = p,
    { meta } = data,
    { f } = st;
  const [opened, open] = useState(false);
  const anchor = useRef<HTMLElement>(null);
  const [pinned, pin] = useState(false);
  const compact = st.view === "overview" && !blocked;
  const standalone = publicOnly(p);
  useEffect(() => {
    if (standalone || !anchor.current) return;
    const observer = new IntersectionObserver(([entry]) => pin(entry.boundingClientRect.bottom <= 0));
    observer.observe(anchor.current);
    return () => observer.disconnect();
  }, [standalone]);
  const theme = themes.find((x) => x.id === st.theme)?.name;
  const segment = segments.find((x) => x.id === st.segment)?.name;
  const list = hasList(p),
    narrowed = list && !!(theme || segment);
  const ready = !!data.deals && !l.below;
  const recorded = ready && narrowed ? totalRows(rowScope(l.rows, st.theme, st.segment)) : l.recorded;
  const demo = meta.runId === "SYNTHETIC";
  const breadth = st.view === "explore" && st.chart === "breadth";
  const compare = st.view === "explore" && st.chart === "compare";
  const before = prior(f);
  const inspecting = st.view === "explore" && st.chart === "rolling" && st.inspected !== f.to;
  const marketLabel = compare
    ? "Market A"
    : breadth
      ? "All Rounds"
      : st.lens !== "all"
        ? "Adjusted Market"
        : "Selected Market";
  const market = breadth ? l.rawSelected : l.cur.total;
  const release = (
    <button
      className={s.source}
      onClick={() => set({ v: "methods" })}
      title={"Source and reconciliation · " + fmtDate(meta.pulledOn)}
    >
      {demo ? (
        "Synthetic Demo"
      ) : (
        <>
          PitchBook<span className={s.asOf}> · Through {monthLabel(meta.dataEnd)}</span>
        </>
      )}
    </button>
  );
  if (standalone)
    return (
      <section aria-label="Data Scope" className={s.public}>
        <div>
          <strong>Public Sources</strong> <span>All dates and markets. Your market filters are paused.</span>
        </div>
        <div>
          {demo && release}
          <button className="txt" onClick={() => set({ chart: "review" })}>
            Return to Market Review <Icon name="arrow" />
          </button>
        </div>
      </section>
    );
  return (
    <>
      {pinned && (
        <div className={s.pinned}>
          <button
            onClick={() => {
              window.scrollTo(0, 0);
              document.getElementById("market-filters")?.focus({ preventScroll: true });
            }}
            title="Back to Market Filters"
          >
            <b>{st.view === "explore" ? analysisLocation(st.chart).report[1] : pages[st.view]}</b>
            <span>
              {inspecting
                ? "Inspecting " + rangeText(meta, windowEnding(f, st.inspected))
                : rangeText(meta, f)}
              {!inspecting && before && !compare && (
                <small className={s.against}>vs {rangeText(meta, before)}</small>
              )}
            </span>
            <span>
              {[
                st.view === "deals" && ready
                  ? fmtN(recorded.n) + (recorded.n === 1 ? " round" : " rounds") + " of $100M+"
                  : null,
                filterText(meta, f),
                breadth ? "All Rounds" : st.lens !== "all" ? lensLabels[st.lens] : null,
                list && theme ? "Records · " + theme : null,
                segment,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <strong>
              <Icon name="filters" />
              Filters ↑
            </strong>
          </button>
          <button className={s.direct} onClick={p.editFilters} aria-haspopup="dialog">
            <Icon name="filters" /> Filters
          </button>
        </div>
      )}
      <section ref={anchor} aria-label="Data Scope" className={compact ? s.compact : s.scope}>
        {compact ? (
          <span className={s.summary} aria-live="polite">
            {marketLabel} · {describe(market)} ·{" "}
            {l.below
              ? "Aggregate Only"
              : (narrowed ? "Matching " : "") +
                "$100M+ Records · " +
                (ready ? describe(recorded, "round") : "Unavailable")}
          </span>
        ) : (
          <div className={s.totals} aria-live="polite" aria-atomic="true">
            {blocked ? (
              <span>Check reconciliation in Methods.</span>
            ) : (
              <>
                <div>
                  <span>{marketLabel}</span>{" "}
                  {breadth ? (
                    <b>{describe(market)}</b>
                  ) : (
                    <button className="metricTap" title="Explain Market Total" onClick={() => p.explain()}>
                      <b>{describe(market)}</b>
                    </button>
                  )}
                </div>
                {breadth && st.lens !== "all" && (
                  <div>
                    <span>Dashboard Scenario</span> <b>{describe(l.cur.total)}</b>
                  </div>
                )}
                {!breadth && (
                  <>
                    <Icon name="right" />
                    <div data-focus={st.view === "deals" || undefined}>
                      <span>
                        {l.below ? "Aggregate Only" : narrowed ? "Matching $100M+" : "$100M+ Records"}
                      </span>
                      <b>
                        {l.below
                          ? "No Individual Rounds"
                          : ready
                            ? describe(recorded, "round")
                            : data.rowError
                              ? "Unavailable"
                              : "Loading…"}
                      </b>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}
        <div className={s.end}>
          {release}
          {meta.months[f.to] >= meta.preliminaryFrom && (
            <span className={s.prelim}>
              <span>
                Prelim<span className={s.fullWord}>inary</span> from {monthLabel(meta.preliminaryFrom)}
              </span>
            </span>
          )}
          <button className={s.info} onClick={() => open(true)} disabled={blocked} aria-haspopup="dialog">
            <Icon name="info" />
            Data Scope
          </button>
        </div>
      </section>
      {(!compact || !!theme || !!segment) &&
        (theme || segment || (breadth && st.lens !== "all") || p.reviews > 0) && (
          <div className={s.notes}>
            {st.lens !== "all" && breadth && (
              <span>
                {breadth ? (
                  "Benchmarks use separate exclusions"
                ) : (
                  <>
                    {fmtN(l.removedHere.n)} excluded here · {fmtN(l.removed.n)} worldwide
                  </>
                )}
              </span>
            )}
            {(theme || segment) && (
              <div className={s.chips}>
                <span>
                  {!list
                    ? "Paused on This Page"
                    : st.view === "deals"
                      ? "Record Filters"
                      : "$100M+ Lists Only"}
                </span>
                {segment && (
                  <button aria-label={"Remove Segment " + segment} onClick={() => set({ seg: null })}>
                    Segment · {segment} <i aria-hidden>×</i>
                  </button>
                )}
                {theme && (
                  <button aria-label={"Remove Theme " + theme} onClick={() => set({ theme: null })}>
                    Theme · {theme} <i aria-hidden>×</i>
                  </button>
                )}
                {list && (
                  <button className="txt" onClick={edit}>
                    Edit
                  </button>
                )}
                <span>
                  {list ? "Market totals stay unchanged." : "Applies when you return to deal lists."}
                </span>
              </div>
            )}
            {!!p.reviews && <span>{fmtN(p.reviews)} local classifications</span>}
          </div>
        )}
      {opened && (
        <Dialog title="Data Scope" close={() => open(false)}>
          <div className={s.audit}>
            <p>
              {rangeText(meta, f)} · {filterText(meta, f)} · {lensLabels[st.lens]}
            </p>
            {before && p.previous && !compare && (
              <p>
                {comparisonLabel(f, before)} · {rangeText(meta, before)} ·{" "}
                {describe(breadth ? p.previous.rawSelected : p.previous.cur.total)}
                {meta.months[before.to] >= meta.preliminaryFrom ? " · Preliminary" : ""}
              </p>
            )}
            {breadth && (
              <p>
                Breadth starts with all rounds. Each benchmark applies a separate exclusion to this market.
              </p>
            )}
            {compare && (
              <p>These figures describe Market A. Market B changes the dimension chosen in Compare.</p>
            )}
            <h3>Market Selection</h3>
            <dl>
              <Line label="Worldwide" value={l.rawGlobal} />
              <Line label="Outside Market" value={minus(l.rawGlobal, l.rawSelected)} subtract />
              <Line label={breadth ? "All Rounds" : "Selected Market"} value={l.rawSelected} total />
              {st.lens !== "all" && (
                <>
                  <Line label="Excluded in Market" value={l.removedHere} subtract />
                  <Line
                    label={breadth ? "Dashboard Scenario" : "Adjusted Market"}
                    value={l.cur.total}
                    total
                  />
                </>
              )}
            </dl>
            <h3>{st.lens === "all" ? "Record Coverage" : "Record Coverage After Exclusions"}</h3>
            {l.below ? (
              <p>Only aggregate totals are available at this size.</p>
            ) : data.deals ? (
              <dl>
                <Line label={st.lens === "all" ? "Market Total" : "Adjusted Market"} value={l.cur.total} />
                {l.low ? (
                  <Line label="Under $100M" value={l.low} subtract />
                ) : (
                  <Line label="Unverified Remainder" value={minus(l.cur.total, l.recorded)} subtract />
                )}
                {l.stageGap.n > 0 && <Line label="Unmapped Stage" value={l.stageGap} subtract />}
                <Line label="$100M+ Records" value={l.recorded} total={!narrowed} />
                {narrowed && (
                  <>
                    <Line label="Outside Record Filters" value={minus(l.recorded, recorded)} subtract />
                    <Line label="Matching Records" value={recorded} total />
                  </>
                )}
              </dl>
            ) : (
              <p>{data.rowError ?? "Loading deal records…"}</p>
            )}
            {narrowed && (
              <p>
                Matching records use {[theme, segment].filter(Boolean).join(" and ")} within the $100M+ rows.
                These filters leave the market total intact.
              </p>
            )}
            {!l.low && (
              <p>
                The source cannot verify the size split with this combination. The remainder includes all
                capital without matching records.
              </p>
            )}
            {l.stageGap.n > 0 && (
              <p>
                The market includes unmapped rounds that cannot be assigned to this stage in the deal list.
              </p>
            )}
            {st.lens !== "all" && (
              <p>
                Atlas ranks exclusions worldwide before applying market filters. This period excludes{" "}
                {describe(l.removed)} worldwide, including {describe(l.removedHere)} in this market.
              </p>
            )}
            <p>
              {demo ? "Synthetic Demo" : "PitchBook"} · Pulled {fmtDate(meta.pulledOn)} · USD · Through{" "}
              {monthLabel(meta.dataEnd)}
            </p>
            <button
              className="txt"
              onClick={() => {
                open(false);
                set({ v: "methods" });
              }}
            >
              Full Reconciliation <Icon name="arrow" />
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function Line({
  label,
  value,
  subtract,
  total,
}: {
  label: string;
  value: Agg;
  subtract?: boolean;
  total?: boolean;
}) {
  return (
    <div data-total={total || undefined}>
      <dt>
        {subtract && <span>Less · </span>}
        {label}
      </dt>
      <dd>{describe(value)}</dd>
    </div>
  );
}
