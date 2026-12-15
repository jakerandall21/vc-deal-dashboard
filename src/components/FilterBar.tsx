import { useState } from "react";
import type { Meta } from "@/lib/types";
import { monthLabel } from "@/lib/query";
import { rangeText } from "./views/util";
import { themes } from "@/lib/classification";
import { clear, type Setter, type UrlState } from "./state";
import { Icon, Dialog } from "./Atlas";

type Controls = { meta: Meta; st: UrlState; set: Setter };
export function FilterBar(props: Controls) {
  const [kind, show] = useState<"Period" | "Filters" | null>(null);
  const { meta, st } = props,
    f = st.f;
  const active = [f.leaf || f.branch, f.stage, f.geo, f.band, st.theme, st.segment].filter(
    (x) => x !== null,
  ).length;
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
  const comparingThemes = st.view === "explore" && st.chart === "themes";
  const [theme, themeSet] = useState(st.theme ?? "");
  const dimensions = [stage && "Stage", geo && "Geography", band && "Deal Size"].filter(Boolean);
  const invalid = dates
    ? from > to
      ? "Start must be before or equal to the end month."
      : ""
    : industry && dimensions.length > 1
      ? "With Industry selected, keep just one filter from " +
        dimensions.join(", ") +
        ". Set the others to All."
      : theme && band && band !== "ge100"
        ? "For themes, set Deal Size to All or $100M+."
        : "";
  const last = meta.months.length - 1;
  const length = to - from + 1;
  const [lag, setLag] = useState(f.compareFrom == null ? 0 : f.from - f.compareFrom);
  const offset = lag >= length && lag <= from ? lag : length;
  const comparable = length > 0 && from >= length;
  const ytd = last - Number(meta.dataEnd.slice(5)) + 1;
  const presets: [string, number][] = [
    ["Latest Month", last],
    ["Last 3 Months", last - 2],
    ["Year to Date", ytd],
    ["Last 12 Months", last - 11],
    ["3 Years + YTD", ytd - 36],
    ["All Months", 0],
  ];
  // Several presets can span the same months, particularly in December.
  const [chosen, choosePreset] = useState("Last 12 Months");
  const matching = presets.filter(([, i]) => i === from && to === last);
  const pressed = matching.find(([name]) => name === chosen)?.[0] ?? matching[0]?.[0];
  const caption = offset === length ? "Previous Period" : offset === 12 ? "Year Ago" : "Custom Period";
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
        if (dates)
          set({
            from: meta.months[from],
            to: meta.months[to],
            compare: comparable && offset !== length ? meta.months[from - offset] : null,
          });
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
          <div className="presets" role="group" aria-label="Quick Ranges">
            {presets.map(([name, i]) => (
              <button
                key={name}
                type="button"
                disabled={i < 0}
                aria-pressed={pressed === name}
                onClick={() => {
                  choosePreset(name);
                  start(i);
                  end(last);
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="date-fields">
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
          </div>
          {comparable ? (
            <label>
              <span>Compare With · {caption}</span>
              <select
                aria-label="Compare With"
                value={offset}
                onChange={(e) => setLag(+e.target.value === length ? 0 : +e.target.value)}
              >
                {Array.from({ length: from - length + 1 }, (_, i) => {
                  const gap = length + i;
                  return (
                    <option key={gap} value={gap}>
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
          <label>
            Industry
            <select value={industry} onChange={(e) => choose(e.target.value)}>
              <option value="">All Industries</option>
              {meta.branches.map((b) => (
                <optgroup key={b.id} label={b.name}>
                  <option value={"b:" + b.id}>{b.name} (All)</option>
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
          {pick("Deal Size", meta.bands, band, bandSet)}
          {!comparingThemes && pick("Theme · Qualifying Rounds Only", themes, theme, themeSet)}
          {!invalid && (
            <p className="small">
              Combine Industry with one of Stage, Geography or Deal Size.{" "}
              {comparingThemes ? "Select a theme on the chart." : "Themes filter only $100M+ rounds."}
            </p>
          )}
        </>
      )}
      {invalid && (
        <p className="form-error" role="alert">
          {invalid}
        </p>
      )}
      <div className="row form-actions">
        {!dates && (
          <button
            type="button"
            className="txt"
            onClick={() => {
              set(clear);
              close();
            }}
          >
            Clear Filters
          </button>
        )}
        <button className="btn primary" disabled={!!invalid}>
          Apply {dates ? "Period" : "Filters"}
        </button>
      </div>
    </form>
  );
}
