import { useState } from "react";
import type { Meta } from "@/lib/types";
import { monthLabel } from "@/lib/query";
import { themes } from "@/lib/classification";
import { clear, type Setter, type UrlState } from "./state";
import { Icon, Dialog } from "./Atlas";

type Controls = { meta: Meta; st: UrlState; set: Setter };
export function FilterBar(props: Controls) {
  const [kind, show] = useState<"Period" | "Filters" | null>(null);
  const { meta, st } = props,
    f = st.f;
  const active = [f.leaf || f.branch, f.stage, f.geo, f.band, st.theme].filter((x) => x !== null).length;
  return (
    <div className="tools">
      <button className="period" onClick={() => show("Period")}>
        <Icon name="date" />
        {monthLabel(meta.months[f.from])}
        {f.from !== f.to && " – " + monthLabel(meta.months[f.to])}
        <Icon name="down" />
      </button>
      <button aria-label="Filters" className="filters" onClick={() => show("Filters")}>
        <Icon name="filters" />
        Filters{active ? " (" + active + ")" : ""}
      </button>
      {kind && (
        <Dialog title={kind} close={() => show(null)}>
          <Form {...props} dates={kind === "Period"} close={() => show(null)} />
        </Dialog>
      )}
    </div>
  );
}
function Form({ meta, st, set, dates, close }: Controls & { dates: boolean; close: () => void }) {
  const { f } = st;
  const [from, start] = useState(f.from),
    [to, end] = useState(f.to);
  const [industry, choose] = useState(f.leaf ? "l:" + f.leaf : f.branch ? "b:" + f.branch : "");
  const [stage, stageSet] = useState(f.stage === null ? "" : meta.stages[f.stage].id);
  const [geo, geoSet] = useState(f.geo === null ? "" : meta.geos[f.geo].id);
  const [band, bandSet] = useState(f.band === null ? "" : meta.bands[f.band].id);
  const [theme, themeSet] = useState(st.theme ?? "");
  const invalid = dates
    ? from > to
      ? "Start must be before or equal to the end month."
      : ""
    : industry && [stage, geo, band].filter(Boolean).length > 1
      ? "Keep only one of stage, geography and size with an industry."
      : theme && band && band !== "ge100"
        ? "Themes require a band with deal records."
        : "";
  const last = meta.months.length - 1;
  const months = meta.months.map((m, i) => (
    <option value={i} key={m}>
      {monthLabel(m)}
    </option>
  ));
  function pick(title: string, list: Meta["bands"], value: string, update: (v: string) => void) {
    return (
      <label>
        {title}
        <select value={value} onChange={(e) => update(e.target.value)}>
          <option value="">All</option>
          {list.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (invalid) return;
        const id = industry.slice(2),
          leaf = industry.startsWith("l:") ? meta.leaves.find((x) => x.id === id) : null;
        if (dates) set({ from: meta.months[from], to: meta.months[to] });
        else
          set({
            l: leaf?.id,
            b: leaf?.branch ?? id,
            st: stage,
            geo,
            band,
            theme,
            seg: leaf?.id === f.leaf && (!band || band === "ge100") ? st.segment : null,
          });
        close();
      }}
    >
      {dates ? (
        <>
          <label>
            Period
            <select
              defaultValue=""
              onChange={(e) => {
                start(+e.target.value);
                end(last);
                e.target.value = "";
              }}
            >
              <option value="" disabled>
                Custom range
              </option>
              <option value={Math.max(0, last - Number(meta.dataEnd.slice(5)) + 1)}>Year to date</option>
              <option value={Math.max(0, last - 11)}>Trailing 12 months</option>
              <option value={Math.max(0, last - Number(meta.dataEnd.slice(5)) - 35)}>Last 3 years + YTD</option>
              <option value={0}>All months</option>
            </select>
          </label>
          <label>
            From
            <select value={from} onChange={(e) => start(+e.target.value)}>
              {months}
            </select>
          </label>
          <label>
            Through
            <select value={to} onChange={(e) => end(+e.target.value)}>
              {months}
            </select>
          </label>
        </>
      ) : (
        <>
          <label>
            Industry
            <select value={industry} onChange={(e) => choose(e.target.value)}>
              <option value="">All industries</option>
              {meta.branches.map((b) => (
                <optgroup key={b.id} label={b.name}>
                  <option value={"b:" + b.id}>{b.name} (all)</option>
                  {meta.leaves
                    .filter((x) => x.branch === b.id)
                    .map((x) => (
                      <option key={x.id} value={"l:" + x.id}>
                        {x.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          {pick("Stage", meta.stages, stage, stageSet)}
          {pick("Geography", meta.geos, geo, geoSet)}
          {pick("Deal size", meta.bands, band, bandSet)}
          {pick("Theme · qualifying rounds only", themes, theme, themeSet)}
          <p className="small">
            Industry accepts one additional dimension. A theme filters only the list of qualifying rounds.
          </p>
        </>
      )}
      {invalid && <p role="alert">{invalid}</p>}
      <div className="row">
        {!dates && (
          <button
            type="button"
            className="txt"
            onClick={() => {
              set(clear);
              close();
            }}
          >
            Clear filters
          </button>
        )}
        <button className="btn primary" disabled={!!invalid}>
          Apply {dates ? "period" : "filters"}
        </button>
      </div>
    </form>
  );
}
