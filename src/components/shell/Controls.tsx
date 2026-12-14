"use client";
import { useId } from "react";
import { monthLabel } from "@/lib/query";
import { DEFAULT_EXCLUDE, PRESETS, activePreset, presetRange, type Dataset, type GlobalState, type PresetId, type SplitDim } from "@/lib/v2";
import type { UrlState } from "./useGlobalState";
import s from "./controls.module.css";

/** Which controls a page shows. Controls a page ignores are left out rather than disabled. */
export interface ControlSet {
  period?: boolean;
  gran?: boolean;
  measure?: boolean;
  split?: boolean;
  filters?: boolean;
  exclude?: boolean;
}

export const ALL_CONTROLS: ControlSet = { period: true, gran: true, measure: true, split: true, filters: true, exclude: true };

const GRANS: [GlobalState["gran"], string][] = [
  ["month", "Month"],
  ["quarter", "Quarter"],
  ["year", "Year"],
];
const MEASURES: [GlobalState["measure"], string][] = [
  ["cap", "Capital"],
  ["n", "Deal count"],
];
const SPLITS: [SplitDim, string][] = [
  ["stage", "Stage"],
  ["geo", "Geography"],
  ["band", "Deal size"],
];

/** The split dimension a page uses when the URL names none. */
export const DEFAULT_SPLIT: SplitDim = "stage";

/** A labelled native select. The label points at the select with htmlFor so its name is exactly the label text. */
function SelectField({ label, value, onChange, children }: { label: string; value: string | number; onChange: (v: string) => void; children: React.ReactNode }) {
  const id = useId();
  return (
    <div className={s.field}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </div>
  );
}

function Radios<T extends string>(props: { legend: string; name: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset className={s.group}>
      <legend>{props.legend}</legend>
      <div className={s.seg}>
        {props.options.map(([v, label]) => (
          <label key={v}>
            <input type="radio" name={props.name} value={v} checked={props.value === v} onChange={() => props.onChange(v)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * The global controls bar: period presets and custom months, granularity, measure, split,
 * stage, geography and deal-size filters (with removable chips), and the "excluding the N
 * largest deals" switch. Every change goes to the URL; nothing is ever disabled.
 */
export function Controls({ ds, url, show, label = "Period and filters" }: { ds: Dataset; url: UrlState; show: ControlSet; label?: string }) {
  const { meta } = ds;
  const st = url.state!;
  const id = useId();
  const preset = activePreset(meta, st);
  const set = (patch: Partial<GlobalState>) => url.update(patch);

  const filters: { key: "stage" | "geo" | "band"; label: string; all: string; list: { id: string; name: string }[] }[] = [
    { key: "stage", label: "Stage", all: "All stages", list: meta.stages },
    { key: "geo", label: "Geography", all: "All regions", list: meta.geos },
    { key: "band", label: "Deal size", all: "All deal sizes", list: meta.bands },
  ];
  const active = filters.filter((f) => st[f.key] !== null);

  return (
    <form className={s.bar} aria-label={label} onSubmit={(e) => e.preventDefault()} data-print="hide">
      <div className={s.row}>
        {show.period && (
          <>
            <SelectField
              label="Period"
              value={preset ?? "custom"}
              onChange={(v) => {
                if (v === "custom") return;
                const [from, to] = presetRange(meta, v as PresetId);
                set({ from, to });
              }}
            >
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
              {!preset && <option value="custom">Custom range</option>}
            </SelectField>
            <SelectField label="From" value={st.from} onChange={(v) => set({ from: Number(v) })}>
              {meta.months.map((m, i) => (
                <option key={m} value={i}>
                  {monthLabel(m)}
                </option>
              ))}
            </SelectField>
            <SelectField label="To" value={st.to} onChange={(v) => set({ to: Number(v) })}>
              {meta.months.map((m, i) => (
                <option key={m} value={i}>
                  {monthLabel(m)}
                </option>
              ))}
            </SelectField>
          </>
        )}
        {show.gran && <Radios legend="Granularity" name={`${id}-g`} value={st.gran} options={GRANS} onChange={(gran) => set({ gran })} />}
        {show.measure && <Radios legend="Measure" name={`${id}-ms`} value={st.measure} options={MEASURES} onChange={(measure) => set({ measure })} />}
        {show.split && (
          <SelectField label="Split by" value={st.split ?? DEFAULT_SPLIT} onChange={(v) => set({ split: v as SplitDim })}>
            {SPLITS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      {(show.filters || show.exclude) && (
        <div className={s.row}>
          {show.filters &&
            filters.map((f) => {
              const v = st[f.key];
              return (
                <SelectField key={f.key} label={f.label} value={v === null ? "" : String(v)} onChange={(x) => set({ [f.key]: x === "" ? null : Number(x) })}>
                  <option value="">{f.all}</option>
                  {f.list.map((x, i) => (
                    <option key={x.id} value={i}>
                      {x.name}
                    </option>
                  ))}
                </SelectField>
              );
            })}
          {show.exclude && (
            <label className={s.switch}>
              <input
                type="checkbox"
                role="switch"
                checked={st.exclude !== null}
                onChange={(e) => set({ exclude: e.target.checked ? DEFAULT_EXCLUDE : null })}
              />
              Excluding the {st.exclude ?? DEFAULT_EXCLUDE} largest deals
            </label>
          )}
        </div>
      )}
      {show.filters && active.length > 0 && (
        <div className={s.row}>
          <ul className={s.chips} aria-label="Active filters">
            <li>Active filters:</li>
            {active.map((f) => {
              const name = f.list[st[f.key]!].name;
              return (
                <li key={f.key}>
                  <button type="button" className={s.chip} onClick={() => set({ [f.key]: null })}>
                    {f.label}: {name}
                    <span aria-hidden="true">×</span>
                    <span className="sr-only">, remove this filter</span>
                  </button>
                </li>
              );
            })}
            {active.length > 1 && (
              <li>
                <button type="button" className={s.clear} onClick={() => set({ stage: null, geo: null, band: null })}>
                  Clear all filters
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </form>
  );
}
