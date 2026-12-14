import { useState } from "react";
import { scaleLinear } from "d3-scale";
import { fmtMeasure, fmtN } from "@/lib/format";
import { exact } from "@/lib/ledger";
import { monthLabel } from "@/lib/query";
import { useWidth } from "../useSize";
import { Dialog, Picker, Icon, type Props } from "../Atlas";

export function Funding({ data, st, set, l }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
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
  const h = width < 480 ? 169 : 236,
    left = width < 470 ? 43 : 57,
    dx = (width - left - 8) / n,
    bw = Math.min(82, dx * 0.69);
  const x = (i: number) => left + dx * (i + 0.5);
  const y = scaleLinear()
    .domain([0, peak || 1])
    .nice(4)
    .range([h + 31, 31]);
  const ticks = y.ticks(4).filter((v) => cap || Number.isInteger(v));
  const year = months[f.from].slice(0, 4) === months[f.to].slice(0, 4);
  const step = Math.ceil((year || f.gran === "year" ? 35 : 78) / dx);
  const flags = (i: number) =>
    [series[i].p.partial ? "Partial" : "", series[i].p.preliminary ? "Preliminary" : ""]
      .filter(Boolean)
      .join(" · ");
  function drill(i: number) {
    const selected = series[i].p.months;
    set({
      from: months[selected[0]],
      to: months[selected[selected.length - 1]],
      g: f.gran === "year" ? "q" : "m",
    });
  }
  return (
    <div ref={ref} className="time">
      <div className="charthead">
        <h2>{cap ? "Capital by period" : "Deals by period"}</h2>
        <div className="tools">
          <Picker
            label="Time grouping"
            value={f.gran[0]}
            choices={{ m: "Monthly", q: "Quarterly", y: "Yearly" }}
            onChange={(g) => set({ g })}
          />
          <button className="grid" aria-label="View data table" onClick={() => open(true)}>
            <Icon name="table" />
          </button>
        </div>
      </div>
      <div id="graph">
        <svg
          viewBox={`0 0 ${width} ${h + 66}`}
          role="group"
          aria-label="Explore periods with the arrow keys. Enter to drill down."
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
                {cap ? (peak >= 1000 ? `$${+(v / 1000).toFixed(3)}B` : `$${v}M`) : fmtN(v)}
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
                <rect {...shape} fill={i === idx ? "#f87958" : "#005846"} />
                {p.preliminary && <rect {...shape} fill="url(#hatching)" />}
                {i % step === 0 && (
                  <text x={Math.min(width - (year ? 16 : 34), x(i))} y={h + 56} textAnchor="middle">
                    {year ? p.label.split(" ")[0] : p.label}
                    {p.partial ? "*" : ""}
                  </text>
                )}
                <rect
                  className="hit"
                  x={x(i) - dx / 2}
                  y={12}
                  width={dx}
                  height={h + 19}
                  role="button"
                  aria-label={`${p.label} ${exact(series[i].v)} ${flags(i)}`}
                  tabIndex={i === 0 ? 0 : -1}
                  onPointerEnter={() => show(i)}
                  onPointerLeave={() => show(null)}
                  onFocus={() => show(i)}
                  onBlur={() => show(null)}
                  onClick={() => drill(i)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") show(null);
                    if (["Enter", " "].includes(e.key)) {
                      e.preventDefault();
                      drill(i);
                    }
                    const j = (
                      { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: n - 1 } as Record<string, number>
                    )[e.key];
                    if (j !== undefined) {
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
              y={y(peak) - 10}
            >
              {width > 470 ? "Peak · " : ""}
              {fmtMeasure(peak, f.measure)}
            </text>
          )}
        </svg>
        {hover !== null && series[hover] && (
          <div className="readout" role="status">
            {series[hover].p.label} · {exact(series[hover].v)} {flags(hover)}
          </div>
        )}
      </div>
      <small>
        {series.some((d) => d.p.partial) && "* Partial period. "}
        {series.some((d) => d.p.preliminary) && "Hatched bars · Preliminary data"}
      </small>
      {table && (
        <Dialog title="Capital and deal count" close={() => open(false)}>
          <div className="wrap" role="region" tabIndex={0} aria-label="Funding by period">
            <table>
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Capital ($M)</th>
                  <th>Deals</th>
                </tr>
              </thead>
              <tbody>
                {series.map(({ p, v }, i) => (
                  <tr key={p.key}>
                    <th scope="row">
                      <button
                        onClick={() => {
                          open(false);
                          drill(i);
                        }}
                      >
                        {p.label}
                      </button>
                      <small>
                        {monthLabel(months[p.months[0]])} to {monthLabel(months[p.months[p.months.length - 1]])}{" "}
                        {flags(i)}
                      </small>
                    </th>
                    <td>{+v.cap.toFixed(9)}</td>
                    <td>{fmtN(v.n)}</td>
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
