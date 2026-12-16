import { useState, useMemo } from "react";
import { comparisonLabel, presets as ranges } from "@/lib/periods";
import { monthLabel, supported } from "@/lib/query";
import { study, source } from "@/lib/intelligence";
import { totalRows, rowScope, prior, unknownStage } from "@/lib/ledger";
import { rangeText } from "./views/util";
import { themes, segments, software } from "@/lib/classification";
import { lenses, lensLabels, project, type Lens } from "@/lib/surface";
import { clear, type Patch } from "./state";
import { Icon, Dialog, type Props } from "./Atlas";
import { Scope, describe, hasList, publicOnly } from "./Scope";
import s from "./Scope.module.css";

export type FilterFocus = "Period" | "Filters" | "Industry" | "Stage" | "Geography" | "Deal Size" | "Theme";
export function FilterBar({
  p,
  focus,
  show,
}: {
  p: Props;
  focus: FilterFocus | null;
  show: (key: FilterFocus | null) => void;
}) {
  const {
      st,
      data: { meta },
      set,
    } = p,
    { f } = st;
  const baseline = prior(f);
  const blockedLenses = useMemo(() => {
    const disabled = new Set<string>();
    if (f.stage === null || !p.data.deals) return disabled;
    const old = prior(f);
    for (const lens of Object.keys(lenses) as Lens[]) {
      const scenario = project(source(p.data), f, lens);
      if (unknownStage(scenario, f) || (old && unknownStage(scenario, old))) disabled.add(lens);
    }
    return disabled;
  }, [f, p.data]);
  const scope = <Scope p={p} edit={() => show("Theme")} />;
  if (publicOnly(p)) return scope;
  const path = [
    meta.branches.find((x) => x.id === f.branch)?.name,
    meta.leaves.find((x) => x.id === f.leaf)?.name,
  ]
    .filter(Boolean)
    .join(" / ");
  const fields: [FilterFocus, string | undefined, Patch][] = [
    ["Industry", path, { l: null, b: null, seg: null }],
    ["Geography", f.geo !== null ? meta.geos[f.geo].name : undefined, { geo: null }],
    ["Stage", f.stage !== null ? meta.stages[f.stage].name : undefined, { st: null }],
    ["Deal Size", f.band !== null ? meta.bands[f.band].name : undefined, { band: null }],
  ];
  const active =
    fields.filter(([, value]) => value).length +
    (st.lens === "all" ? 0 : 1) +
    Number(!!st.segment) +
    Number(!!st.theme && hasList(p));
  const breadth = st.view === "explore" && st.chart === "breadth";
  return (
    <>
      {(st.view !== "overview" || p.blocked) && (
        <>
          <div
            className={s.ribbon}
            id="market-filters"
            tabIndex={-1}
            role="region"
            aria-label="Market Filters"
          >
            <div className={s.controls}>
              <button className={s.period} aria-haspopup="dialog" onClick={() => show("Period")}>
                <Icon name="date" />
                <span>
                  <small className="sr-only">Period</small>
                  {monthLabel(meta.months[f.from])}
                  {f.from !== f.to && " – " + monthLabel(meta.months[f.to])}
                  {baseline && !(st.view === "explore" && st.chart === "compare") && (
                    <small>vs {rangeText(meta, baseline).replace(" to ", " – ")}</small>
                  )}
                </span>
                <Icon name="down" />
              </button>
              {!fields.some(([, value]) => value) && <span className={s.region}>Global VC</span>}
              {fields.map(
                ([key, value, patch]) =>
                  value && (
                    <div className={s.field} data-active key={key}>
                      <button onClick={() => show(key)} aria-haspopup="dialog">
                        <span>
                          <small>{key}</small>
                          {value}
                        </span>
                      </button>
                      <button
                        className={s.remove}
                        aria-label={"Remove " + key + " " + value}
                        onClick={() => set(patch)}
                      >
                        ×
                      </button>
                    </div>
                  ),
              )}
              {(st.lens !== "all" || st.view === "explore") && (
                <label className={s.lens} data-active={st.lens !== "all" || undefined}>
                  <span>
                    <small>{breadth ? "Dashboard Scenario" : "Round Selection"}</small>
                    {st.lens === "custom" ? "Custom · " + f.omit!.length : lensLabels[st.lens]}
                  </span>
                  <Icon name="down" />
                  <select
                    aria-label="Round Selection"
                    disabled={!p.data.deals || p.blocked}
                    value={st.lens}
                    onChange={(e) =>
                      e.target.value === "custom"
                        ? p.model()
                        : set({ ex: e.target.value === "all" ? null : e.target.value })
                    }
                  >
                    {Object.entries(lensLabels).map(([key, label]) => (
                      <option key={key} value={key} disabled={blockedLenses.has(key)}>
                        {label}
                        {blockedLenses.has(key) ? " · Clear Stage" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className={s.actions}>
                <button className={s.edit} aria-haspopup="dialog" onClick={() => show("Filters")}>
                  <Icon name="filters" />
                  Filters {!!active && <b>{active}</b>}
                </button>
                {!!active && (
                  <button
                    className={s.reset}
                    onClick={() => set({ ...clear, ex: null })}
                    aria-label="Clear All Filters"
                    title="Keep the period and clear filters and exclusions"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
          {scope}
        </>
      )}
      {focus && (
        <Dialog title={focus === "Period" ? "Period" : "Filters"} close={() => show(null)}>
          <Form p={p} focus={focus} close={() => show(null)} />
        </Dialog>
      )}
    </>
  );
}

function Form({ p, focus, close }: { p: Props; focus: FilterFocus; close: () => void }) {
  const {
      st,
      data: { meta },
      set,
    } = p,
    { f } = st;
  const dates = focus === "Period";
  const [from, start] = useState(f.from),
    [to, end] = useState(f.to);
  const [cut, update] = useState(f);
  const [lens, scenario] = useState(st.lens);
  const [theme, themeSet] = useState(st.theme ?? "");
  const [segment, segmentSet] = useState(st.segment ?? "");
  const last = meta.months.length - 1;
  const length = to - from + 1;
  const [lag, setLag] = useState(f.compareFrom == null ? 0 : f.from - f.compareFrom);
  const offset = lag >= length && lag <= from ? lag : length;
  const comparable = length > 0 && from >= length;
  const presets = ranges(meta);
  // Several presets can span the same months, particularly in December.
  const [chosen, choosePreset] = useState("Last 12 Months");
  const matching = presets.filter((x) => x.from === from && to === last);
  const pressed = matching.find((x) => x.label === chosen)?.label ?? matching[0]?.label;
  const caption = comparisonLabel({ from, to }, { from: from - offset, to: to - offset });
  const months = meta.months.map((m, i) => (
    <option value={i} key={m}>
      {monthLabel(m)}
    </option>
  ));

  const supportedCut = supported(cut);
  const monitor = st.view === "explore" && st.chart === "monitor";
  const breadth = st.view === "explore" && st.chart === "breadth";
  const restricted = monitor && from !== to;
  const below = cut.band !== null && meta.bands[cut.band].id !== "ge100";
  const showSegment = st.view === "deals" && software(meta, cut.leaf);
  const list = hasList(p);
  const appliedTheme = below ? "" : theme;
  const appliedSegment = !showSegment || below ? "" : segment;
  const comparison = comparable && offset !== length ? from - offset : undefined;
  const draft = useMemo(() => ({ ...cut, from, to, compareFrom: comparison }), [cut, from, to, comparison]);
  const result = useMemo(
    () => (from <= to && supportedCut ? study(p.data, draft, lens, p.gaps) : null),
    [p.data, draft, lens, p.gaps, from, to, supportedCut],
  );
  const book = result?.current;
  const invalid =
    from > to
      ? "Choose a start month before or equal to the end month."
      : !supportedCut
        ? "Industry supports only one of geography, stage or deal size. Choose which to keep."
        : restricted && dates
          ? "Monthly Changes uses one month. Choose the same start and end month."
          : p.data.deals || lens !== "all"
            ? result?.error
            : undefined;
  const dimensions = [
    ["geo", "Geography", meta.geos],
    ["stage", "Stage", meta.stages],
    ["band", "Deal Size", meta.bands],
  ] as const;
  const included = dimensions.filter(([key]) => cut[key] !== null);
  const preview =
    book && list && (appliedTheme || appliedSegment)
      ? totalRows(rowScope(book.rows, appliedTheme || null, appliedSegment || null))
      : book?.recorded;
  const lead = dates ? "Period" : "Filters";
  function clearDraft() {
    update({ ...f, branch: null, leaf: null, geo: null, stage: null, band: null });
    scenario("all");
    themeSet("");
    segmentSet("");
  }
  return (
    <form
      className={s.form}
      onSubmit={(e) => {
        e.preventDefault();
        if (invalid) return;
        if (dates)
          set({
            from: meta.months[from],
            to: meta.months[to],
            compare: comparison === undefined ? null : meta.months[comparison],
          });
        else
          set({
            b: cut.branch,
            l: cut.leaf,
            geo: cut.geo === null ? null : meta.geos[cut.geo].id,
            st: cut.stage === null ? null : meta.stages[cut.stage].id,
            band: cut.band === null ? null : meta.bands[cut.band].id,
            theme: appliedTheme,
            seg: appliedSegment,
            ex: lens === "all" ? null : lens,
          });
        close();
      }}
    >
      {dates ? (
        <>
          <div className="presets" role="group" aria-label="Quick Ranges">
            {presets
              .filter(({ key }) => !monitor || key === "1M")
              .map(({ label: name, from: i, compareFrom }) => (
                <button
                  key={name}
                  type="button"
                  disabled={i < 0}
                  aria-pressed={pressed === name}
                  onClick={() => {
                    choosePreset(name);
                    setLag(monitor || compareFrom === undefined ? 0 : i - compareFrom);
                    start(i);
                    end(last);
                  }}
                >
                  {name}
                </button>
              ))}
          </div>
          {monitor && <p>Monthly Changes uses one month. Either date sets both ends of the period.</p>}
          <div className="date-fields">
            <label>
              From
              <select
                value={from}
                onChange={(e) => {
                  start(+e.target.value);
                  if (monitor) end(+e.target.value);
                }}
              >
                {months}
              </select>
            </label>
            <label>
              Through
              <select
                value={to}
                onChange={(e) => {
                  end(+e.target.value);
                  if (monitor) start(+e.target.value);
                }}
              >
                {months}
              </select>
            </label>
          </div>
          {comparable ? (
            <label>
              <span>Compare With · {caption}</span>
              <select
                aria-label="Compare With"
                value={offset}
                onChange={(e) => setLag(+e.target.value === length ? 0 : +e.target.value)}
              >
                {Array.from({ length: from - length + 1 }, (_, i) => length + i)
                  .sort((a, b) => Number(b === 12) - Number(a === 12))
                  .map((gap) => {
                    return (
                      <option key={gap} value={gap}>
                        {gap === 12 || gap === length
                          ? comparisonLabel({ from, to }, { from: from - gap, to: to - gap }) + " · "
                          : ""}
                        {rangeText(meta, { ...f, from: from - gap, to: to - gap })}
                      </option>
                    );
                  })}
              </select>
            </label>
          ) : (
            !invalid && <p className="small">No earlier period of equal length is available.</p>
          )}
        </>
      ) : (
        <>
          <fieldset>
            <legend>Market</legend>
            <p>Applies to market totals and the underlying deal records.</p>
            <div className={s.grid}>
              <label>
                Industry
                <select
                  autoFocus={focus === "Industry"}
                  value={cut.branch ?? ""}
                  onChange={(e) => update({ ...cut, branch: e.target.value || null, leaf: null })}
                >
                  <option value="">All Industries</option>
                  {meta.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Sub-Industry
                <select
                  disabled={!cut.branch}
                  value={cut.leaf ?? ""}
                  onChange={(e) => update({ ...cut, leaf: e.target.value || null })}
                >
                  <option value="">{cut.branch ? "All Sub-Industries" : "Choose Industry First"}</option>
                  {meta.leaves
                    .filter((x) => x.branch === cut.branch)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                </select>
              </label>
              {dimensions.map(([key, label, items]) => (
                <label key={key}>
                  {label}
                  <select
                    autoFocus={focus === label}
                    value={cut[key] === null ? "" : items[cut[key]].id}
                    onChange={(e) =>
                      update({
                        ...cut,
                        [key]: e.target.value ? items.findIndex((x) => x.id === e.target.value) : null,
                      })
                    }
                  >
                    <option value="">
                      {key === "geo" ? "Worldwide" : key === "stage" ? "All Stages" : "All Sizes"}
                    </option>
                    {items.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <label>
                Worldwide Exclusions
                <select
                  value={lens}
                  disabled={!p.data.deals}
                  onChange={(e) => scenario(e.target.value as Lens)}
                >
                  {st.lens === "custom" && <option value="custom">Custom Scenario</option>}
                  {Object.entries(lenses).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {!supportedCut ? (
              <div className={s.conflict}>
                <p role="alert">{invalid}</p>
                {included.map(([key, label]) => (
                  <button
                    type="button"
                    key={key}
                    onClick={() => update({ ...cut, geo: null, stage: null, band: null, [key]: cut[key] })}
                  >
                    Keep {label}
                  </button>
                ))}
                <button type="button" onClick={() => update({ ...cut, branch: null, leaf: null })}>
                  Remove Industry
                </button>
              </div>
            ) : (
              <p>
                {cut.branch
                  ? "With an industry, choose one of geography, stage or size."
                  : included.length > 1
                    ? "Remove all but one dimension to add an industry."
                    : "Geography, stage and size can be combined across all industries."}
              </p>
            )}
            {lens !== "all" && <p>Ranked worldwide before market filters, separately for each period.</p>}
          </fieldset>
          {list && (
            <fieldset>
              <legend>Deal Records · $100M+</legend>
              <p>
                {below
                  ? "Only aggregate totals are available at this deal size."
                  : st.view === "deals"
                    ? "Narrows the records used in Deals. Market totals stay unchanged."
                    : "Narrows the largest rounds list and shows tagged subsets where available. Market totals stay unchanged."}
              </p>
              {!below && (
                <div className={s.grid}>
                  <label>
                    Theme
                    <select
                      autoFocus={focus === "Theme"}
                      value={theme}
                      onChange={(e) => themeSet(e.target.value)}
                    >
                      <option value="">All Themes</option>
                      {themes.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {showSegment && (
                    <label>
                      Software Segment
                      <select value={segment} onChange={(e) => segmentSet(e.target.value)}>
                        <option value="">All Segments</option>
                        {segments.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}
            </fieldset>
          )}
          {(theme !== appliedTheme || segment !== appliedSegment) && (
            <p className={s.notice}>
              Applying this selection clears the incompatible {theme !== appliedTheme ? "theme" : ""}
              {theme !== appliedTheme && segment !== appliedSegment ? " and " : ""}
              {segment !== appliedSegment ? "software segment" : ""}.
            </p>
          )}
        </>
      )}
      {invalid && supportedCut && (
        <p role="alert" className="form-error">
          {invalid}
        </p>
      )}
      <div className={s.dock}>
        {!invalid && book && !p.blocked && (
          <div className={s.preview} role="status" aria-label="Selection Preview">
            <small>Preview · {rangeText(meta, draft)}</small>
            {breadth && (
              <div>
                <span>All Rounds</span>
                <strong>{describe(book.rawSelected)}</strong>
              </div>
            )}
            {(!breadth || lens !== "all") && (
              <div>
                <span>
                  {breadth ? "Dashboard Scenario" : lens === "all" ? "Selected Market" : "Adjusted Market"}
                </span>
                <strong>{describe(book.cur.total)}</strong>
              </div>
            )}
            {dates && prior(draft) && result?.previous && (
              <div>
                <span>{caption}</span>
                <strong>{describe(breadth ? result.previous.rawSelected : result.previous.cur.total)}</strong>
              </div>
            )}
            {!breadth && preview && (
              <div>
                <span>
                  {below
                    ? "Aggregate Only"
                    : list && (appliedTheme || appliedSegment)
                      ? "Matching $100M+"
                      : "$100M+ Records"}
                </span>
                <strong>{below ? "No Individual Rounds" : describe(preview, "round")}</strong>
              </div>
            )}
            {book.stageGap.n > 0 && (
              <small>{book.stageGap.n} unmapped by stage · Included in the market only</small>
            )}
          </div>
        )}
        <div className={s.footer}>
          {!dates && (
            <button className="txt" type="button" onClick={clearDraft}>
              Clear Filters
            </button>
          )}
          {dates && (
            <button
              className="txt"
              type="button"
              onClick={() => {
                start(Math.max(0, last - (monitor ? 0 : 11)));
                end(last);
                setLag(0);
              }}
            >
              Reset Period
            </button>
          )}
          <button className="txt" type="button" onClick={close}>
            Cancel
          </button>
          <button className="btn primary" disabled={!!invalid}>
            Apply {lead}
          </button>
        </div>
      </div>
    </form>
  );
}
