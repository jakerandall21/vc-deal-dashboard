"use client";
import type { Meta, Filters, Dim } from "@/lib/types";
import { combinable, monthLabel } from "@/lib/query";
import s from "./dash.module.css";

type Setter = (p: Record<string, string | number | null | undefined>) => void;

export function FilterBar({ meta, f, set }: { meta: Meta; f: Filters; set: Setter }) {
  const last = meta.months.length - 1;
  const endY = meta.dataEnd.slice(0, 4);
  const presets: { id: string; label: string; from: string; to: string }[] = [
    { id: "ytd", label: `Year to date (${endY})`, from: `${endY}-01`, to: meta.dataEnd },
    { id: "ttm", label: "Trailing 12 months", from: meta.months[Math.max(0, last - 11)], to: meta.dataEnd },
    { id: "3y", label: "Last 3 years + YTD", from: `${Number(endY) - 3}-01`, to: meta.dataEnd },
    { id: "all", label: "Since 2019", from: meta.months[0], to: meta.dataEnd },
  ];
  const cur = presets.find((p) => meta.months[f.from] === p.from && meta.months[f.to] === p.to)?.id ?? "custom";
  const dis = (d: Dim) => !combinable(f, d);
  const why = "PitchBook pivots pair industry with one other filter at a time. Clear one to use this.";
  const industryValue = f.leaf ? `l:${f.leaf}` : f.branch ? `b:${f.branch}` : "";
  return (
    <div className={s.filters} role="toolbar" aria-label="Filters">
      <label className={s.ctl}>
        <span>Period</span>
        <select
          value={cur}
          onChange={(e) => {
            const p = presets.find((x) => x.id === e.target.value);
            if (p) set({ from: p.from, to: p.to });
          }}
        >
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          <option value="custom" disabled>
            Custom range
          </option>
        </select>
      </label>
      <label className={s.ctl}>
        <span>From</span>
        <select value={meta.months[f.from]} onChange={(e) => set({ from: e.target.value })}>
          {meta.months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </select>
      </label>
      <label className={s.ctl}>
        <span>To</span>
        <select value={meta.months[f.to]} onChange={(e) => set({ to: e.target.value })}>
          {meta.months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </select>
      </label>
      <Seg
        label="Granularity"
        value={f.gran === "month" ? "m" : f.gran === "quarter" ? "q" : "y"}
        options={[
          ["m", "Month"],
          ["q", "Quarter"],
          ["y", "Year"],
        ]}
        onChange={(v) => set({ g: v === "y" ? null : v })}
      />
      <Seg
        label="Measure"
        value={f.measure}
        options={[
          ["cap", "Capital"],
          ["n", "Deals"],
        ]}
        onChange={(v) => set({ ms: v === "cap" ? null : v })}
      />
      <label className={s.ctl} title={dis("leaf") ? why : undefined}>
        <span>Industry</span>
        <select
          value={industryValue}
          disabled={dis("leaf") && !industryValue}
          onChange={(e) => {
            const v = e.target.value;
            if (!v) set({ b: null, l: null });
            else if (v.startsWith("b:")) set({ b: v.slice(2), l: null });
            else {
              const leaf = meta.leaves.find((x) => x.id === v.slice(2))!;
              set({ b: leaf.branch, l: leaf.id });
            }
          }}
        >
          <option value="">All industries</option>
          {meta.branches.map((b) => (
            <optgroup key={b.id} label={b.name}>
              <option value={`b:${b.id}`}>{b.name} (all)</option>
              {meta.leaves
                .filter((l) => l.branch === b.id && l.id !== b.id)
                .map((l) => (
                  <option key={l.id} value={`l:${l.id}`}>
                    {l.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      <Pick label="Stage" list={meta.stages} value={f.stage} k="st" set={set} disabled={dis("stage") && f.stage === null} title={dis("stage") ? why : undefined} all="All stages" />
      <Pick label="Geography" list={meta.geos} value={f.geo} k="geo" set={set} disabled={dis("geo") && f.geo === null} title={dis("geo") ? why : undefined} all="Global" />
      <Pick label="Deal size" list={meta.bands} value={f.band} k="band" set={set} disabled={dis("band") && f.band === null} title={dis("band") ? why : undefined} all="All sizes" />
      <button
        className={s.reset}
        onClick={() => set({ b: null, l: null, st: null, geo: null, band: null })}
        disabled={!f.branch && f.stage === null && f.geo === null && f.band === null}
      >
        Clear filters
      </button>
    </div>
  );
}

function Pick(props: {
  label: string;
  list: { id: string; name: string }[];
  value: number | null;
  k: string;
  set: Setter;
  disabled: boolean;
  title?: string;
  all: string;
}) {
  return (
    <label className={props.disabled ? `${s.ctl} ${s.ctlOff}` : s.ctl} title={props.title}>
      <span>{props.label}</span>
      <select
        value={props.value === null ? "" : props.list[props.value].id}
        disabled={props.disabled}
        onChange={(e) => props.set({ [props.k]: e.target.value || null })}
      >
        <option value="">{props.all}</option>
        {props.list.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Seg(props: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className={s.ctl} role="group" aria-label={props.label}>
      <span>{props.label}</span>
      <div className={s.seg}>
        {props.options.map(([v, l]) => (
          <button key={v} aria-pressed={props.value === v} className={props.value === v ? s.segOn : undefined} onClick={() => props.onChange(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
