import { useId, useRef, useState, type PointerEvent, type KeyboardEvent } from "react";
import { scaleLinear } from "d3-scale";
import { fmtMeasure, fmtMillions, fmtN } from "@/lib/format";
import { monthLabel, type Agg } from "@/lib/query";
import { Icon, share } from "../Atlas";
import { useWidth } from "../useSize";
import type { HistoryPlotProps, HistoryPoint } from "./history";
import s from "./HistoryPlot.module.css";

function range(points: HistoryPoint[], a: number, b: number) {
  const left = monthLabel(points[a].month),
    right = monthLabel(points[b].month);
  if (a === b) return left;
  return (left.slice(-4) === right.slice(-4) ? left.slice(0, -5) : left) + " – " + right;
}

function exact(value: Agg) {
  return "$" + fmtMillions(value.cap) + "M · " + fmtN(value.n) + (value.n === 1 ? " deal" : " deals");
}

// Center ticks inside calendar years. On compact screens preserve both ends
// rather than labelling a partial year as a full interval in the series.
function dates(points: HistoryPoint[], step: number) {
  const last = points.length - 1;
  const years: { name: string; first: number; last: number }[] = [];
  points.forEach(({ month }, i) => {
    const name = month.slice(0, 4),
      prev = years.at(-1);
    if (prev?.name === name) prev.last = i;
    else years.push({ name, first: i, last: i });
  });
  if (years.length <= 2) {
    const interval = Math.max(1, Math.ceil(86 / step));
    return points.flatMap((p, i) => (i % interval === 0 ? [{ i, text: monthLabel(p.month) }] : []));
  }
  const stride = Math.ceil(52 / (12 * step));
  return years.flatMap(({ name, first, last: end }, j) => {
    const i = (first + end) / 2;
    if (
      j === 0 ||
      j === years.length - 1 ||
      ((years.length - 1 - j) % stride === 0 &&
        (i - years[0].last / 2) * step >= 48 &&
        ((last + years.at(-1)!.first) / 2 - i) * step >= 48)
    )
      return [{ i, text: name }];
    return [];
  });
}

export function HistoryPlot(props: HistoryPlotProps) {
  const { points, from, to, measure, compare, company, select, table, preview, cancel } = props;
  const id = useId();
  const [container, width] = useWidth<HTMLDivElement>();
  const [cursor, inspect] = useState<number | null>(null);
  const [anchor, mark] = useState<number | null>(null);
  const tracking = useRef<number | null>(null);
  // Scrubbing a dense plot is an inspection gesture on touch screens. A separate
  // action changes the dashboard period, avoiding re-querying on every move.
  const [scrubbing, scrub] = useState(false);
  if (!points.length) return <p role="status">No monthly history available.</p>;
  const last = points.length - 1;
  const limit = (n: number) => Math.min(last, Math.max(0, n));
  const pos = limit(cursor ?? to),
    active = points[pos];
  const choosing = anchor !== null;
  const start = choosing ? Math.min(anchor, pos) : from,
    end = choosing ? Math.max(anchor, pos) : to;
  const label = (i: number) =>
    i >= start && i <= end
      ? "Selected"
      : !choosing && compare && i >= compare.from && i <= compare.to
        ? "Comparison"
        : "History";
  const cap = measure === "cap",
    small = width < 560;
  const amounts = points.map((p) => p.total?.[measure] ?? 0);
  const max = Math.max(...amounts);
  const axis = (v: number) =>
    cap
      ? v === 0
        ? "$0"
        : v >= 1000
          ? "$" + fmtMillions(v / 1000) + "B"
          : "$" + fmtMillions(v) + "M"
      : fmtN(v);
  const base = small ? 206 : 232;
  const y = scaleLinear()
    .domain([0, max || 1])
    .range([base, 36])
    .nice(4);
  const ticks = y.ticks(4).filter((n) => cap || Number.isInteger(n));
  const pad = Math.max(32, ...ticks.map((t) => axis(t).length * 8 + 20));
  const step = (width - pad) / points.length;
  const x = (i: number) => pad + i * step;
  const bar = Math.min(55, step * (step >= 6 ? 0.77 : 0.82));
  const peak = amounts.indexOf(max);
  const peakX = x(peak + 0.5),
    peakY = y(max);
  const annotate = max > 0 && amounts.lastIndexOf(max) === peak && cursor === null;
  const tickMarks = dates(points, step);
  const tip = Math.min(width - 4, company ? 266 : 218);
  const tipX = x(pos + 0.5);
  const left = Math.min(width - tip, Math.max(0, tipX < width * 0.5 ? tipX + 14 : tipX - tip - 14));
  const companyValue = company && active.total && active.company ? active.company : null;
  const portion =
    companyValue && active.total && active.total[measure]
      ? share(companyValue[measure], active.total[measure]) + " of Monthly " + (cap ? "Capital" : "Deals")
      : "";
  const state = monthLabel(active.month) + " · " + (active.preliminary ? "Preliminary · " : "") + label(pos);
  const value = active.total ? exact(active.total) : "Withheld";
  const description =
    state +
    " · " +
    value +
    (companyValue ? " · " + company + " · $100M+ · " + exact(companyValue) + " · " + portion : "") +
    (choosing ? " · Selecting " + range(points, start, end) : "");

  function at(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.floor((((e.clientX - box.left) * width) / box.width - pad) / step);
  }
  function update(next: number, begin: number) {
    inspect(next);
    mark(begin);
    preview(Math.min(begin, next), Math.max(begin, next));
  }
  function release(commit: boolean, finish = pos) {
    tracking.current = null;
    scrub(false);
    mark(null);
    inspect(null);
    if (commit) select(Math.min(anchor ?? finish, finish), Math.max(anchor ?? finish, finish));
    else if (choosing) cancel();
  }
  function keys(e: KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const targets: Record<string, number> = {
      ArrowLeft: pos - 1,
      ArrowDown: pos - 1,
      ArrowRight: pos + 1,
      ArrowUp: pos + 1,
      PageUp: pos + 12,
      PageDown: pos - 12,
      Home: 0,
      End: last,
    };
    if (e.key === "Escape") release(false);
    else if (e.key === "Enter" || e.key === " ") release(true);
    else if (Object.hasOwn(targets, e.key)) {
      const next = limit(targets[e.key]);
      if (e.shiftKey || choosing) update(next, anchor ?? pos);
      else inspect(next);
    } else return;
    e.preventDefault();
  }
  return (
    <div
      className={s.area}
      ref={container}
      onBlur={(e) => {
        if (scrubbing && !e.currentTarget.contains(e.relatedTarget)) release(false);
      }}
    >
      <span className={s.hidden} id={id + "-help"}>
        Use arrows to inspect months, Shift and arrows to select a range, Enter to apply and Escape to cancel.
      </span>
      <div
        className={s.plot}
        role="slider"
        tabIndex={0}
        aria-label="Inspect Monthly History"
        aria-describedby={id + "-help"}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={pos}
        aria-valuetext={description}
        onKeyDown={keys}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) inspect(to);
        }}
        onBlur={() => {
          if (!scrubbing) release(false);
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || at(e) < 0) return;
          e.preventDefault();
          e.currentTarget.focus({ preventScroll: true });
          e.currentTarget.setPointerCapture(e.pointerId);
          tracking.current = e.pointerId;
          const next = limit(at(e));
          const touch = e.pointerType === "touch";
          scrub(touch);
          if (touch) inspect(next);
          else update(next, e.shiftKey ? to : next);
        }}
        onPointerMove={(e) => {
          if (!e.isPrimary) return;
          const month = at(e);
          const next = limit(month);
          if (tracking.current === e.pointerId && e.pointerType === "touch") {
            inspect(next);
          } else if (tracking.current === e.pointerId && choosing) {
            if (next !== cursor) update(next, anchor);
          } else if (!choosing && e.pointerType !== "touch") inspect(month < 0 ? null : next);
        }}
        onPointerUp={(e) => {
          if (tracking.current !== e.pointerId) return;
          if (e.pointerType === "touch") {
            tracking.current = null;
            inspect(limit(at(e)));
          } else release(true, limit(at(e)));
        }}
        onPointerCancel={() => release(false)}
        onLostPointerCapture={(e) => {
          if (tracking.current === e.pointerId) release(false);
        }}
        onPointerLeave={() => {
          if (!choosing && !scrubbing) inspect(null);
        }}
      >
        <svg viewBox={"0 0 " + width + " " + (base + 38)} aria-hidden="true">
          <defs>
            <pattern id={id + "-hatch"} width={5} height={5} patternUnits="userSpaceOnUse">
              <path d="M-1 1L1 -1M0 5L5 0M4 6L6 4" stroke="white" strokeWidth={1.2} />
            </pattern>
          </defs>
          <rect x={x(start)} y={20} width={(end - start + 1) * step} height={base - 20} fill="#eaf1e9" />
          {ticks.map((v) => (
            <g key={v}>
              <line
                x1={pad}
                y1={y(v)}
                x2={width}
                y2={y(v)}
                stroke="var(--line)"
                strokeDasharray={v === 0 ? "" : "3 3"}
              />
              <text x={pad - 11} y={y(v) + 4} textAnchor="end">
                {axis(v)}
              </text>
            </g>
          ))}
          {points.map((p, i) => {
            const h = base - y(amounts[i]);
            const left = x(i + 0.5) - bar / 2;
            const portion = company && p.total && p.company ? Math.min(h, base - y(p.company[measure])) : 0;
            const current = label(i);
            const fill =
              current === "Selected" ? "var(--evergreen)" : current === "Comparison" ? "#337664" : "#7d958a";
            return (
              <g key={p.month}>
                {cursor === i && !choosing && (
                  <rect
                    data-no-export
                    x={x(i)}
                    y={18}
                    width={step}
                    height={base - 18}
                    fill="#0b392c"
                    opacity=".11"
                  />
                )}
                {p.total ? (
                  <>
                    <rect
                      x={left}
                      y={base - h}
                      width={bar}
                      height={h}
                      fill={fill}
                      rx={Math.min(1.6, bar * 0.18)}
                    />
                    {portion > 0 && (
                      <rect
                        x={left}
                        y={base - h}
                        width={bar}
                        height={portion}
                        fill="#e95735"
                        rx={Math.min(1.6, bar * 0.18)}
                      />
                    )}
                    {p.preliminary && (
                      <rect
                        x={left}
                        y={base - h}
                        width={bar}
                        height={h}
                        fill={"url(#" + id + "-hatch)"}
                        opacity=".5"
                      />
                    )}
                  </>
                ) : (
                  <path d={`M ${left} ${base - 4} l ${bar} -7`} stroke="var(--muted)" strokeWidth={1.8} />
                )}
              </g>
            );
          })}
          {compare && !choosing && (
            <line
              x1={x(compare.from)}
              x2={x(compare.to + 1)}
              y1={base + 5}
              y2={base + 5}
              stroke="#337664"
              strokeWidth={2}
              strokeDasharray="3 2"
            />
          )}
          <line
            x1={x(start)}
            x2={x(end + 1)}
            y1={base + 5}
            y2={base + 5}
            stroke="var(--evergreen)"
            strokeWidth={3}
          />
          {tickMarks.map(({ text, i }) => (
            <text
              key={i}
              x={Math.max(
                pad + (text.length > 4 ? 35 : 16),
                Math.min(width - (text.length > 4 ? 35 : 16), x(i + 0.5)),
              )}
              y={base + 28}
              textAnchor="middle"
            >
              {text}
            </text>
          ))}
          {annotate && (
            <g className={s.peak}>
              <text x={Math.max(pad + 69, Math.min(width - 69, peakX))} y={peakY - 19} textAnchor="middle">
                {monthLabel(points[peak].month)}
                <tspan dx="7" fill="var(--ink)" fontWeight="630">
                  {fmtMeasure(max, measure)}
                </tspan>
              </text>
              <circle
                cx={peakX}
                cy={peakY - 7}
                r={3.3}
                fill={company ? "var(--evergreen)" : "var(--coral)"}
              />
            </g>
          )}
          {cursor !== null && !choosing && (
            <g data-no-export>
              <line x1={tipX} x2={tipX} y1={18} y2={base} stroke="var(--ink)" strokeDasharray="3 3" />
              {active.total && (
                <circle
                  cx={tipX}
                  cy={y(amounts[pos])}
                  r={4}
                  stroke="white"
                  strokeWidth={2}
                  fill="var(--ink)"
                />
              )}
            </g>
          )}
        </svg>
        {cursor !== null && !choosing && (
          <div className={s.tip} data-no-export aria-hidden style={{ left, width: tip }}>
            <strong>{monthLabel(active.month)}</strong>
            <span>
              {label(pos)}
              {active.preliminary ? " · Preliminary" : ""}
            </span>
            <b>{value}</b>
            {companyValue && (
              <>
                <span className={s.highlight}>{company}</span>
                <b>{exact(companyValue)}</b>
                <span>{portion}</span>
              </>
            )}
          </div>
        )}
      </div>
      {scrubbing && cursor !== null && (
        <div
          className={s.scrub}
          data-no-export
          role="group"
          aria-label="Month Inspection"
          onMouseDown={(event) => event.preventDefault()}
        >
          <button aria-label="Previous Month" disabled={pos === 0} onClick={() => inspect(pos - 1)}>
            <Icon name="left" />
          </button>
          <button onClick={() => release(true)} disabled={!active.total}>
            Apply {monthLabel(active.month)}
          </button>
          <button aria-label="Next Month" disabled={pos === last} onClick={() => inspect(pos + 1)}>
            <Icon name="arrow" />
          </button>
          <button aria-label="Close Inspection" onClick={() => release(false)}>
            ×
          </button>
        </div>
      )}
      <div className={s.row}>
        <div className={s.key}>
          <span>
            <i />
            {range(points, start, end)}
          </span>
          {compare && !choosing && (
            <span>
              <i className={s.prev} />
              {range(points, compare.from, compare.to)}
            </span>
          )}
          {company && (
            <span>
              <i className={s.company} />
              {company} · $100M+
            </span>
          )}
          {points.some((p) => p.preliminary) && (
            <span>
              <i className={s.prelim} />
              Preliminary
            </span>
          )}
          {points.some((p) => !p.total) && (
            <span>
              <i className={s.withheld} />
              Withheld
            </span>
          )}
        </div>
        <span className={s.help} data-no-export>
          <span>{choosing ? "Release to apply" : "Drag to Select"}</span>
          <span>{choosing ? "Enter to apply · Esc to cancel" : "Shift + arrows to select"}</span>
        </span>
        {props.drivers && (
          <button
            data-no-export
            className={s.drivers}
            onClick={props.drivers}
            disabled={choosing}
            aria-haspopup="dialog"
            title="Explain Change in Ask Atlas"
          >
            Explain Change
            <Icon name="arrow" />
          </button>
        )}
        <button
          data-no-export
          className={s.table}
          onClick={props.calculation}
          aria-haspopup="dialog"
          aria-label="Calculation"
          title="Calculation"
        >
          <span>
            <Icon name="info" />
          </span>
          Calculation
        </button>
        <button
          data-no-export
          type="button"
          className={s.table}
          onClick={table}
          aria-haspopup="dialog"
          aria-label="View Data Table"
        >
          <span>
            <Icon name="table" />
          </span>
          Data Table
        </button>
      </div>
    </div>
  );
}
