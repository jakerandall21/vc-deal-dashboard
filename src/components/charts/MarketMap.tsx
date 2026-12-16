import { useMemo, useState } from "react";
import { marketMap, type MapCell, type MapColumn } from "@/lib/marketMap";
import { exact, prior, rowScope } from "@/lib/ledger";
import { parties } from "@/lib/research";
import { fmtCap, fmtMeasure, fmtMillions, fmtN } from "@/lib/format";
import { Change, Dialog, Icon, share, download, type Props } from "../Atlas";
import { useWidth } from "../useSize";
import { rangeText, scoped, filterText } from "../views/util";
import s from "./MarketMap.module.css";

function shiftText(value: number | null) {
  if (value === null) return "—";
  if (Math.abs(value) < 1e-9) return "0.0 pp";
  if (Math.abs(value) < 0.005) return value > 0 ? "<+0.01 pp" : ">−0.01 pp";
  return (value > 0 ? "+" : "−") + Math.abs(value).toFixed(Math.abs(value) < 0.1 ? 2 : 1) + " pp";
}
function color(shift: number | null) {
  if (shift === null) return "unrated";
  if (shift >= 1) return "strong";
  if (shift <= -1) return "weak";
  return shift >= 0.05 ? "up" : shift <= -0.05 ? "down" : "flat";
}
function nameOf(c: MapCell) {
  return c.industry + " / " + c.name;
}

function MapTable({ p, cells, close }: { p: Props; cells: MapCell[]; close: () => void }) {
  const { meta } = p.data,
    { f } = p.st;
  const old = prior(f);
  const m = f.measure;
  const header = [
    "Industry",
    "Sub-Industry",
    "Capital ($M)",
    "Deals",
    "Prior Capital ($M)",
    "Prior Deals",
    "Under $100M ($M)",
    "Under $100M Deals",
    "Prior Under $100M Deals",
    "Share (%)",
    "Prior Share (%)",
    "Change (pp)",
    "Largest Recorded Round",
    "Round Size ($M)",
    "Round ID",
    "Size Estimated",
  ];
  // Keep the change and the two share denominators in view before the source columns.
  const order = [0, 1, 11, 9, 10, 2, 3, 4, 5, 6, 7, 8, 12, 13, 15, 14];
  const entries = cells.map((c) => {
    const d = c.now.largest,
      v = c.now.total,
      o = c.old?.total,
      lo = c.now.below;
    return [
      c.industry,
      c.name,
      v.cap,
      v.n,
      o?.cap ?? null,
      o?.n ?? null,
      lo?.cap ?? null,
      lo?.n ?? null,
      c.old?.below?.n ?? null,
      p.l.cur.total[m] ? (100 * v[m]) / p.l.cur.total[m] : null,
      p.previous?.cur.total[m] && o ? (100 * o[m]) / p.previous.cur.total[m] : null,
      c.shift,
      d?.company ?? null,
      d?.size ?? null,
      d?.id ?? null,
      d?.est == null ? null : d.est ? "Yes" : "No",
    ];
  });
  return (
    <Dialog title="Market Map" close={close}>
      <p>
        {filterText(meta, f)} · {rangeText(meta, f)}
        {old ? " vs " + rangeText(meta, old) : ""}
      </p>
      <p>
        Share of {m === "cap" ? "capital" : "deals"} in this market. Change in percentage points. A dash
        indicates an unavailable value.
      </p>
      <button
        className="txt"
        onClick={() =>
          download(
            scoped(
              [
                header.concat("Share Measure"),
                ...entries.map((r) => [...r, m === "cap" ? "Capital" : "Deals"]),
              ],
              p,
            ),
            "market-map",
          )
        }
      >
        <Icon name="export" /> Export Market Map
      </button>
      <div className={s.scroll} role="region" tabIndex={0} aria-label="Sub-Industry Values">
        <table>
          <thead>
            <tr>
              {order
                .map((i) => header[i])
                .map((x) => (
                  <th key={x} scope="col">
                    {x}
                  </th>
                ))}
            </tr>
          </thead>
          <tbody>
            {entries.map((row, i) => (
              <tr key={cells[i].id}>
                {order.map((j) => {
                  const x = row[j];
                  return j === 1 ? (
                    <th scope="row" key={j}>
                      <button
                        onClick={() => {
                          p.set({ cell: cells[i].id });
                          close();
                        }}
                      >
                        {x}
                      </button>
                    </th>
                  ) : (
                    <td key={j}>
                      {x == null
                        ? "—"
                        : typeof x === "number"
                          ? j === 11
                            ? shiftText(x)
                            : j === 9 || j === 10
                              ? x.toFixed(2)
                              : fmtMillions(x)
                          : x}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}

function Mosaic({ p, columns, cell }: { p: Props; columns: MapColumn[]; cell: MapCell }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const m = p.st.f.measure;
  const total = p.l.cur.total[m];
  const height = width < 490 ? 234 : 314;
  return (
    <div className={s.field} ref={ref} role="group" aria-label="Industry by Sub-Industry">
      {columns
        .filter((b) => b.total[m] > 0)
        .map((b) => {
          const w = b.total[m] / total;
          const pixels = width * w;
          return (
            <div className={s.column} key={b.id} style={{ width: 100 * w + "%" }}>
              <div className={s.label} title={b.name + " · " + exact(b.total)}>
                {pixels > 51 && (
                  <span>
                    {pixels < 220
                      ? b.name
                          .replace(/ Products (?:&|and) Services$/i, "")
                          .replace(/^Financial Services$/i, "Financials")
                          .replace(/^Health Care$/i, pixels < 86 ? "Health" : "Health Care")
                          .replace(/^Business$/i, pixels < 70 ? "B2B" : "Business")
                          .replace(/^Consumer$/i, pixels < 80 ? "B2C" : "Consumer")
                      : b.name}
                  </span>
                )}
                {pixels > 146 && <b>{share(b.total[m], total)}</b>}
              </div>
              <div style={{ height }} className={s.stack}>
                {b.cells
                  .filter((c) => c.now.total[m] > 0)
                  .map((c) => {
                    const h = c.now.total[m] / b.total[m];
                    const px = h * height;
                    const value = fmtMeasure(c.now.total[m], m);
                    const title =
                      nameOf(c) +
                      " · " +
                      exact(c.now.total) +
                      " · " +
                      share(c.now.total[m], total) +
                      " · " +
                      shiftText(c.shift);
                    const attrs = {
                      className: s.block,
                      style: { height: 100 * h + "%" },
                      "data-tone": color(c.shift),
                      "data-active": cell.id === c.id,
                      title,
                    };
                    // Every cell is selectable in the adjacent list, including zero
                    // share and tiny areas. Keep the actual geometry unexaggerated.
                    if (pixels < 24 || px < 24) return <div {...attrs} key={c.id} aria-hidden />;
                    const room = pixels > 145 && px > 113;
                    const nameVisible = pixels > 62 && px > 27;
                    const wrap = room || (nameVisible && px >= 48 && pixels < 210);
                    const valueVisible = pixels > 92 && px > (wrap ? 70 : 62);
                    return (
                      <button
                        {...attrs}
                        key={c.id}
                        aria-pressed={cell.id === c.id}
                        onClick={() => p.set({ cell: c.id })}
                      >
                        <span className={nameVisible ? s.text : s.sr} data-room={room} data-wrap={wrap}>
                          <span>{c.name}</span>{" "}
                          <strong className={valueVisible ? undefined : s.sr}>{value}</strong>{" "}
                          <small className={c.shift !== null && room ? undefined : s.sr}>
                            {shiftText(c.shift)}
                          </small>
                          <span className={s.sr}> · {b.name}</span>
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          );
        })}
    </div>
  );
}

function Facts({ p, cells, cell }: { p: Props; cells: MapCell[]; cell: MapCell }) {
  const {
    st: { f },
    set,
  } = p;
  const { now, old } = cell,
    m = f.measure;
  const d = now.largest;
  const leads = parties(d?.leads ?? null);
  const outsideTheme = d && p.st.theme && !rowScope([d], p.st.theme, null).length;
  const first = cells[0],
    last = cells[cells.length - 1];
  const rank =
    cell.shift && cells.length > 1 && Math.abs(cell.shift) >= 0.005
      ? cell.shift === first.shift && cell.shift > 0
        ? "Top Share Gain"
        : cell.shift === last.shift && cell.shift < 0
          ? "Top Share Loss"
          : null
      : null;
  const shift = shiftText(cell.shift);
  const jump = { b: cell.branch, l: cell.id };
  return (
    <div className={s.detail} aria-label="Sub-Industry Detail" role="region">
      <label className={s.choice}>
        <span>
          {cell.industry}
          {rank && <em> · {rank}</em>}
        </span>
        <b>
          {cell.name} <Icon name="down" />
        </b>
        <select
          aria-label="Inspect Sub-Industry"
          value={cell.id}
          onChange={(e) => set({ cell: e.target.value })}
        >
          {cells.map((c) => (
            <option key={c.id} value={c.id}>
              {c.shift === null ? "" : shiftText(c.shift) + " · "}
              {nameOf(c)}
            </option>
          ))}
        </select>
      </label>
      <dl aria-live="polite" aria-atomic="true">
        <div>
          <dt>{m === "cap" ? "Capital" : "Deal"} Share</dt>
          <dd>{share(now.total[m], p.l.cur.total[m])}</dd>
          <dd data-sign={color(cell.shift)}>{shift}</dd>
        </div>
        <div>
          <dt>Capital</dt>
          <dd title={exact(now.total)}>{fmtCap(now.total.cap)}</dd>
          <dd>
            <Change value={now.total.cap} old={old?.total.cap} />
          </dd>
        </div>
        <div>
          <dt>Deals</dt>
          <dd>{fmtN(now.total.n)}</dd>
          <dd>
            <Change value={now.total.n} old={old?.total.n} />
          </dd>
        </div>
        {now.below && f.band === null && (
          <div>
            <dt>Deals Under $100M</dt>
            <dd title={exact(now.below)}>{fmtN(now.below.n)}</dd>
            <dd>
              <Change value={now.below.n} old={old?.below?.n} />
            </dd>
          </div>
        )}
      </dl>
      {d ? (
        <div className={s.largest}>
          <span>Largest Recorded Round · {share(d.size, now.total.cap)} of Capital</span>
          <button
            onClick={() =>
              set({
                v: "deals",
                deal: d.id,
                origin: "overview",
                ...(outsideTheme ? { theme: null, backTheme: p.st.theme } : {}),
              })
            }
            title={d.company + " · $" + fmtMillions(d.size) + "M"}
          >
            <b>{d.company}</b>
            <strong>
              {d.est ? "Est. " : ""}
              {fmtCap(d.size)}
            </strong>{" "}
            <Icon name="right" />
          </button>
          {outsideTheme && <small>Outside the list theme</small>}
          <small title={leads.join(", ")}>
            {leads.length ? "Lead · " + leads.join(", ") : "Lead Undisclosed"}
          </small>
        </div>
      ) : (
        <p>
          {p.l.below
            ? "Aggregate Data Only"
            : !p.data.deals
              ? p.data.rowError || "Loading records…"
              : "No matching $100M+ rounds."}
        </p>
      )}
      <div className={s.actions}>
        <button className="txt" onClick={() => set({ v: "industries", ...jump })}>
          Open Sub-Industry <Icon name="arrow" />
        </button>
        <button
          className="txt"
          aria-haspopup="dialog"
          onClick={() => p.inspect({ kind: "leaf", id: cell.id })}
        >
          Quick View
        </button>
      </div>
    </div>
  );
}

export function MarketMap({ p }: { p: Props }) {
  const [open, show] = useState(false);
  const {
    data,
    l,
    previous,
    st: { f, cell },
  } = p;
  const result = useMemo(() => {
    if (f.leaf) return null;
    try {
      return marketMap(data, f, l, previous);
    } catch {
      return "error" as const;
    }
  }, [data, f, l, previous]);
  if (!result || !l.cur.total[f.measure]) return null;
  if (result === "error" || p.blocked)
    return <p role="alert">Market map withheld. Check the source totals in Methods.</p>;
  const cells = result
    .flatMap((b) => b.cells)
    .sort((a, b) => (b.shift ?? 0) - (a.shift ?? 0) || b.now.total[f.measure] - a.now.total[f.measure]);
  const focus = cells.find((c) => c.id === cell) ?? cells.find((c) => c.now.total[f.measure] > 0)!;
  const before = prior(f);
  const compared = focus.shift !== null && before;
  const caption =
    "Area by " +
    (f.measure === "cap" ? "Capital" : "Deals") +
    (compared ? " · Color by Share Change" : " · No Comparable Share");
  return (
    <section className={s.wrap} aria-label="Market Map">
      <div className={s.top}>
        <h2>Market Map</h2>
        <span>
          {caption}
          {compared && " vs " + rangeText(data.meta, before)}
        </span>
        <button onClick={() => show(true)} aria-haspopup="dialog">
          <Icon name="table" /> All Sub-Industries
        </button>
      </div>
      <div className={s.layout}>
        <div className={s.visual} data-chart="Market Map" data-scope={caption}>
          <Mosaic p={p} columns={result} cell={focus} />
          <div className={s.legend}>
            {compared ? (
              <>
                <span>Share Change</span>
                <span>
                  <i data-tone="weak" />≤ −1 pp
                </span>
                <span>
                  <i data-tone="down" />
                  Loss
                </span>
                <span>
                  <i data-tone="flat" />
                  Within ±0.05 pp
                </span>
                <span>
                  <i data-tone="up" />
                  Gain
                </span>
                <span>
                  <i data-tone="strong" />≥ +1 pp
                </span>
              </>
            ) : (
              <span>Industry Width × Sub-Industry Share</span>
            )}
          </div>
        </div>
        <Facts p={p} cells={cells} cell={focus} />
      </div>
      {open && <MapTable p={p} cells={cells} close={() => show(false)} />}
    </section>
  );
}
