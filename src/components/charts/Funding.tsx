import { useState } from "react";
import { scaleLinear } from "d3-scale";
import { fmtMeasure, fmtN, fmtMillions } from "@/lib/format";
import { comparisonSeries, exact } from "@/lib/ledger";
import { monthLabel } from "@/lib/query";
import { useWidth } from "../useSize";
import { Change, Dialog, Picker, Icon, type Props } from "../Atlas";

export function Funding({ data, st, set, l, previous, explain }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [pin, select] = useState<number | null>(null);
  const [compare, toggle] = useState(false);
  const [hover, show] = useState<number | null>(null),
    [table, open] = useState(false);
  const { f } = st,
    cap = f.measure === "cap",
    months = data.meta.months;
  const series = l.series,
    values = series.map((d) => d.v[f.measure]);
  const peak = Math.max(...values),
    idx = values.indexOf(peak),
    n = series.length;
  const old = comparisonSeries(f, series, previous);
  const active = pin ?? hover ?? n - 1;
  const current = series[active],
    baseline = old[active];
  const ceiling = compare ? Math.max(peak, ...old.map((d) => d.v[f.measure])) : peak;
  const h = width < 480 ? 155 : 205,
    left = width < 470 ? 43 : 57,
    dx = (width - left - 8) / n,
    bw = Math.min(82, dx * 0.69);
  const x = (i: number) => left + dx * (i + 0.5);
  const y = scaleLinear()
    .domain([0, ceiling || 1])
    .nice(4)
    .range([h + 31, 31]);
  const ticks = y.ticks(4).filter((v) => cap || Number.isInteger(v));
  const year = months[f.from].slice(0, 4) === months[f.to].slice(0, 4);
  const step = Math.ceil((year || f.gran === "year" ? 35 : 78) / dx);
  const flags = (i: number) =>
    [series[i].p.partial ? "Partial" : "", series[i].p.preliminary ? "Preliminary" : ""]
      .filter(Boolean)
      .join(" · ");
  const rerank = (st.lens === "top10" || st.lens === "top50") && n > 1;
  const warning = rerank && (
    <small>Opening a period recalculates the global top {st.lens.slice(3)} for that range.</small>
  );
  const range = (a: number, b: number) =>
    monthLabel(months[a]) + (a === b ? "" : " – " + monthLabel(months[b]));
  const label = (i: number) => {
    const m = series[i].p.months;
    return range(m[0], m[m.length - 1]);
  };
  const action =
    n > 1
      ? "Open " + (f.gran === "year" ? "Year" : f.gran === "quarter" ? "Quarter" : "Month")
      : f.gran === "year"
        ? "View Quarters"
        : "View Months";
  const canDrill = n > 1 || f.gran !== "month";
  function drill(i: number) {
    const selected = series[i].p.months;
    set({
      from: months[selected[0]],
      to: months[selected[selected.length - 1]],
      compare: old[i] ? months[old[i].from] : null,
      g: f.gran === "year" ? "q" : "m",
    });
  }
  return (
    <div ref={ref} className="time">
      <div className="charthead">
        <h2>{cap ? "Capital by Period" : "Deals by Period"}</h2>
        <div className="tools">
          <Picker
            label="Time Grouping"
            value={f.gran[0]}
            choices={{ m: "Monthly", q: "Quarterly", y: "Yearly" }}
            onChange={(g) => set({ g })}
          />
          <button className="grid" aria-label="View Data Table" onClick={() => open(true)}>
            <Icon name="table" />
          </button>
        </div>
      </div>
      <div className="chart-key">
        {old.length > 0 && (
          <button type="button" aria-pressed={compare} onClick={() => toggle(!compare)}>
            <i aria-hidden>{compare ? "✓" : ""}</i>Prior Period
          </button>
        )}
        {series.some((d) => d.p.preliminary) && (
          <span>
            <i aria-hidden />
            Preliminary
          </span>
        )}
        {series.some((d) => d.p.partial) && <span>* Partial Period</span>}
      </div>
      <div id="graph">
        <svg
          viewBox={`0 0 ${width} ${h + 66}`}
          role="group"
          aria-label="Use arrow keys to inspect periods. Enter pins a period. Escape releases it."
        >
          <defs>
            <pattern
              id="hatching"
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(35)"
            >
              <path stroke="white" strokeWidth="2" d="M0 0 V7" />
            </pattern>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <path d={`M${left} ${y(v)}H${width - 8}`} stroke="#d9dfd9" />
              <text x={left - 9} y={y(v) + 4} textAnchor="end">
                {cap ? (ceiling >= 1000 ? `$${+(v / 1000).toFixed(3)}B` : `$${v}M`) : fmtN(v)}
              </text>
            </g>
          ))}
          {series.map(({ p }, i) => {
            const shape = {
              x: x(i) - bw / 2,
              y: y(values[i]),
              width: bw,
              height: y(0) - y(values[i]),
              rx: Math.min(5, bw * 0.15),
            };
            return (
              <g key={p.key}>
                {active === i && (
                  <rect
                    x={x(i) - Math.min(dx, 106) / 2}
                    y={24}
                    width={Math.min(dx, 106)}
                    height={h + 7}
                    rx={4}
                    fill="#e2ede5"
                  />
                )}
                <rect {...shape} fill={i === idx ? "#f87958" : "#005846"} />
                {p.preliminary && <rect {...shape} fill="url(#hatching)" />}
                {compare && old[i] && (
                  <g transform={`translate(${x(i)}, ${y(old[i].v[f.measure])})`} aria-hidden>
                    <path d={`M${-bw / 2},0h${bw}`} stroke="#fafbf6" strokeWidth="5" />
                    <path d={`M${-bw / 2},0h${bw}`} stroke="#102c24" strokeWidth="2" />
                  </g>
                )}
                {i % step === 0 && (
                  <text x={Math.min(width - (year ? 16 : 34), x(i))} y={h + 56} textAnchor="middle">
                    {year ? p.label.split(" ")[0] : p.label}
                    {p.partial ? "*" : ""}
                  </text>
                )}
                <rect
                  className="hit"
                  fill="transparent"
                  aria-pressed={pin === i}
                  x={x(i) - dx / 2}
                  y={12}
                  width={dx}
                  height={h + 19}
                  role="button"
                  aria-label={
                    label(i) +
                    " · " +
                    exact(series[i].v) +
                    " " +
                    flags(i) +
                    (old[i] ? " vs " + range(old[i].from, old[i].to) + " · " + exact(old[i].v) : "")
                  }
                  tabIndex={i === (pin ?? n - 1) ? 0 : -1}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== "touch") show(i);
                  }}
                  onPointerLeave={() => show(null)}
                  onFocus={() => show(i)}
                  onBlur={() => show(null)}
                  onClick={() => select(pin === i ? null : i)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") select(null);
                    if (["Enter", " "].includes(e.key)) {
                      e.preventDefault();
                      select(pin === i ? null : i);
                    }
                    const j = (
                      { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: n - 1 } as Record<string, number>
                    )[e.key];
                    if (j !== undefined && j >= 0 && j < n) {
                      select(j);
                      e.preventDefault();
                      e.currentTarget.ownerSVGElement?.querySelectorAll<SVGRectElement>(".hit")[j]?.focus();
                    }
                  }}
                />
              </g>
            );
          })}
          {peak > 0 && (
            <text
              className="peak"
              pointerEvents="none"
              textAnchor="middle"
              x={Math.min(width - 52, Math.max(left + 42, x(idx)))}
              y={
                Math.min(
                  y(peak),
                  ...(compare
                    ? old.filter((_, i) => Math.abs(x(i) - x(idx)) < 110).map((d) => y(d.v[f.measure]))
                    : []),
                ) - 10
              }
            >
              Peak · {fmtMeasure(peak, f.measure)}
            </text>
          )}
        </svg>
      </div>
      <div className="inspect">
        <div role="status">
          <strong>{label(active)}</strong>
          <b>
            <button className="metricTap" title="Explain Period" onClick={() => explain("period/" + active)}>
              {fmtMeasure(current.v[f.measure], f.measure)}
            </button>
          </b>
          <span>
            {cap
              ? fmtN(current.v.n) + (current.v.n === 1 ? " deal" : " deals")
              : fmtMeasure(current.v.cap, "cap")}
          </span>
          {baseline && <Change value={values[active]} old={baseline.v[f.measure]} />}
          <small>
            {baseline &&
              "vs " +
                range(baseline.from, baseline.to) +
                " · " +
                fmtMeasure(baseline.v[f.measure], f.measure)}
            {baseline && flags(active) && " · "}
            {flags(active)}
          </small>
        </div>
        <div className="inspect-actions">
          {pin !== null && (
            <button className="txt" onClick={() => select(null)}>
              Unpin
            </button>
          )}
          {canDrill &&
            (pin !== null || n === 1 ? (
              <button className="txt inspect-open" onClick={() => drill(active)}>
                {action}
                <Icon name="arrow" />
              </button>
            ) : (
              <small>Select a Bar to Pin</small>
            ))}
        </div>
      </div>
      {warning}
      {table && (
        <Dialog title="Capital and Deal Count" close={() => open(false)}>
          {warning}
          <div className="wrap" role="region" tabIndex={0} aria-label="Funding by Period">
            <table className="period-table">
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Capital ($M)</th>
                  <th>Deals</th>
                  {!!old.length && (
                    <>
                      <th>Prior Period</th>
                      <th>Prior ($M)</th>
                      <th>Prior Deals</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {series.map(({ p, v }, i) => (
                  <tr key={p.key}>
                    <th scope="row">
                      <button
                        disabled={!canDrill}
                        onClick={() => {
                          open(false);
                          drill(i);
                        }}
                      >
                        {p.label}
                      </button>
                      {p.months.length > 1 && <small>{label(i)}</small>}
                      {flags(i) && <small>{flags(i)}</small>}
                    </th>
                    <td>{fmtMillions(v.cap)}</td>
                    <td>{fmtN(v.n)}</td>
                    {old[i] && (
                      <>
                        <td>{range(old[i].from, old[i].to)}</td>
                        <td>{fmtMillions(old[i].v.cap)}</td>
                        <td>{fmtN(old[i].v.n)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Dialog>
      )}
    </div>
  );
}
