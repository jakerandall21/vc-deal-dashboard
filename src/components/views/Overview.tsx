"use client";
import type { Data } from "../Dashboard";
import type { UrlState } from "../state";
import { query, seriesByPeriod, supported, combinable } from "@/lib/query";
import { fmtCap, fmtN, fmtPct, fmtDelta } from "@/lib/format";
import { ChartFrame, Notice } from "../ChartFrame";
import { TimeColumns } from "../charts/TimeColumns";
import { TimeLine } from "../charts/TimeLine";
import { StackedColumns } from "../charts/StackedColumns";
import { SmallMultiples } from "../charts/SmallMultiples";
import { RankedBars } from "../charts/RankedBars";
import { Seg } from "../FilterBar";
import { STAGE_COLOR, ACCENT, NEUTRAL } from "../colors";
import { timeSeries, fmtFor, axisFor, unitFor, rangeText, filterText, periodToRange, priorRange, val, type Setter } from "./util";
import s from "../dash.module.css";

export function Overview({ data, st, set }: { data: Data; st: UrlState; set: Setter }) {
  const { meta, cubes } = data;
  const f = st.f;
  const cur = query(cubes, meta, f, null)!;
  const pr = priorRange(f);
  const prev = pr ? query(cubes, meta, f, null, pr) : null;
  const ge100 = meta.bands.findIndex((b) => b.id === "ge100");
  const big = f.band === null && combinable(f, "band") ? query(cubes, meta, { ...f, band: ge100 }, null) : null;
  const bigPrev = big && pr ? query(cubes, meta, { ...f, band: ge100 }, null, pr) : null;
  const rt = rangeText(meta, f);
  const ft = filterText(meta, f);
  const capSeries = timeSeries(meta, cubes, f, "cap")!;
  const nSeries = timeSeries(meta, cubes, f, "n")!;
  const m = f.measure;
  const fmt = fmtFor(m);

  const tiles = [
    { label: "Deals", value: fmtN(cur.total.n), now: cur.total.n, before: prev?.total.n },
    { label: "Capital invested", value: fmtCap(cur.total.cap), now: cur.total.cap, before: prev?.total.cap },
    {
      label: "Average deal size",
      value: cur.total.n ? fmtCap(cur.total.cap / cur.total.n) : "n/a",
      now: cur.total.n ? cur.total.cap / cur.total.n : NaN,
      before: prev && prev.total.n ? prev.total.cap / prev.total.n : undefined,
    },
    {
      label: "Capital in $100M+ deals",
      value: big ? fmtPct(big.total.cap / (cur.total.cap || 1)) : "n/a",
      now: big ? big.total.cap / (cur.total.cap || 1) : NaN,
      before: bigPrev && prev ? bigPrev.total.cap / (prev.total.cap || 1) : undefined,
      pts: true,
    },
  ];

  const onPeriod = (key: string) => {
    const [a, b] = periodToRange(meta, key, f.gran);
    set({ from: a, to: b, g: f.gran === "year" ? "q" : f.gran === "quarter" ? "m" : "m" });
  };

  // Stage mix: one query per stage, grouped by month.
  const stageOk = supported(f, "stage");
  const stageData = stageOk
    ? (() => {
        const per = meta.stages.map((_, i) => seriesByPeriod(meta, f, query(cubes, meta, { ...f, stage: i }, "m")!.byKey));
        return per[0].map((pt, k) => ({
          key: pt.p.key,
          label: pt.p.label,
          partial: pt.p.partial,
          prelim: pt.p.preliminary,
          values: per.map((ser) => val(ser[k].v, m)),
        }));
      })()
    : null;

  const geoOk = supported(f, "geo");
  const geoItems = geoOk
    ? meta.geos.map((g, i) => {
        const ser = seriesByPeriod(meta, f, query(cubes, meta, { ...f, geo: i }, "m")!.byKey);
        return { id: g.id, name: g.name, color: ACCENT, values: ser.map((x) => val(x.v, m)), total: ser.reduce((a, x) => a + val(x.v, m), 0) };
      })
    : null;
  const geoLabels = capSeries.map((d) => d.label);

  const bandOk = supported(f, "band");
  const bandRes = bandOk ? query(cubes, meta, f, "band") : null;
  const bandTotal = bandRes ? val(bandRes.total, m) : 0;

  const capDelta = prev ? cur.total.cap / prev.total.cap - 1 : NaN;
  const lede = `${ft}: ${fmtCap(cur.total.cap)} across ${fmtN(cur.total.n)} deals, ${rt}.${
    prev ? ` Capital is ${fmtDelta(capDelta)} and deal count ${fmtDelta(cur.total.n / prev.total.n - 1)} against the prior period of equal length.` : ""
  }`;

  return (
    <>
      <p className={s.lede}>{lede}</p>
      <div className={s.tiles}>
        {tiles.map((t) => {
          const d = t.before !== undefined && isFinite(t.now) && t.before ? (t.pts ? t.now - t.before : t.now / t.before - 1) : NaN;
          return (
            <div key={t.label} className={s.tile}>
              <p className={s.tileLabel}>{t.label}</p>
              <div className={s.tileValue}>{t.value}</div>
              <div className={s.tileDelta}>
                {isFinite(d) ? (
                  <>
                    <span className={d > 0 ? s.up : d < 0 ? s.down : undefined}>
                      {t.pts ? `${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d * 100).toFixed(1)} pts` : fmtDelta(d)}
                    </span>{" "}
                    vs prior {f.to - f.from + 1} months
                  </>
                ) : t.label.startsWith("Capital in") && !big ? (
                  "Not available with this filter combination"
                ) : (
                  "No prior period in range"
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className={s.grid2}>
        <ChartFrame
          title={`Capital invested by ${f.gran}`}
          subtitle={`${ft}. $B. ${rt}.`}
          foot="Hatched columns are preliminary. * marks a partial period."
          table={{ columns: ["Period", "Capital ($M)"], rows: capSeries.map((d) => [d.label, d.value.toFixed(1)]) }}
          summary={`Capital by period: ${capSeries.map((d) => `${d.label} ${fmtCap(d.value)}`).join("; ")}`}
        >
          <TimeColumns id="cap" data={capSeries} color={ACCENT} fmt={fmtCap} axisFmt={axisFor("cap")} unit="$B" onSelect={onPeriod} />
        </ChartFrame>
        <ChartFrame
          title={`Deal count by ${f.gran}`}
          subtitle={`${ft}. Number of completed deals with a disclosed size. ${rt}.`}
          foot="Lighter line segment is preliminary. * marks a partial period."
          table={{ columns: ["Period", "Deals"], rows: nSeries.map((d) => [d.label, fmtN(d.value)]) }}
        >
          <TimeLine data={nSeries} color={NEUTRAL} fmt={fmtN} axisFmt={axisFor("n")} unit="Deals" />
        </ChartFrame>
      </div>

      <div className={s.section}>
        <ChartFrame
          title={`Stage mix, ${m === "cap" ? "capital" : "deal count"} by ${f.gran}`}
          subtitle={`${ft}. Stage is derived from PitchBook's deal type. ${rt}.`}
          actions={
            <Seg
              label="Scale"
              value={st.pct ? "pct" : "abs"}
              options={[
                ["abs", "Values"],
                ["pct", "100%"],
              ]}
              onChange={(v) => set({ pct: v === "pct" ? 1 : null })}
            />
          }
          table={
            stageData
              ? { columns: ["Period", ...meta.stages.map((x) => x.name)], rows: stageData.map((d) => [d.label, ...d.values.map((v) => (m === "cap" ? v.toFixed(1) : fmtN(v)))]) }
              : undefined
          }
        >
          {stageData ? (
            <StackedColumns
              series={meta.stages.map((x, i) => ({ id: x.id, name: x.name, color: STAGE_COLOR[i] }))}
              data={stageData}
              pct={st.pct}
              fmt={fmt}
              axisFmt={axisFor(m)}
              unit={m === "cap" ? "$B" : "Deals"}
              onSelectSeries={(i) => combinable(f, "stage") && set({ st: meta.stages[i].id })}
            />
          ) : (
            <Notice>Stage cannot be combined with the current industry and {f.geo !== null ? "geography" : "deal size"} filters. Clear one of them to see the stage mix.</Notice>
          )}
        </ChartFrame>
      </div>

      <div className={s.grid2}>
        <div className={s.section}>
          <ChartFrame title={`Geography, ${m === "cap" ? "capital" : "deals"} by ${f.gran}`} subtitle={`${ft}. HQ of the company. Shared scale. ${rt}.`}>
            {geoItems ? (
              <SmallMultiples items={geoItems} labels={geoLabels} fmt={fmt} onSelect={(id) => combinable(f, "geo") && set({ geo: id })} />
            ) : (
              <Notice>Geography cannot be combined with the current industry and stage or size filters.</Notice>
            )}
          </ChartFrame>
        </div>
        <div className={s.section}>
          <ChartFrame
            title={`Deal size bands, share of ${m === "cap" ? "capital" : "deals"}`}
            subtitle={`${ft}. ${rt}.`}
            table={bandRes ? { columns: ["Band", unitFor(m)], rows: meta.bands.map((b, i) => [b.name, fmt(val(bandRes.byKey.get(i) ?? { n: 0, cap: 0 }, m))]) } : undefined}
          >
            {bandRes ? (
              <RankedBars
                labelWidth={120}
                items={meta.bands.map((b, i) => {
                  const v = val(bandRes.byKey.get(i) ?? { n: 0, cap: 0 }, m);
                  return { id: b.id, label: b.name, value: v, share: v / (bandTotal || 1), color: ACCENT, muted: f.band !== null && f.band !== i };
                })}
                fmt={fmt}
                onSelect={(id) => set({ band: id })}
                selectHint="Click to filter to this band"
              />
            ) : (
              <Notice>Deal size cannot be combined with the current industry and stage or geography filters.</Notice>
            )}
          </ChartFrame>
        </div>
      </div>
    </>
  );
}
