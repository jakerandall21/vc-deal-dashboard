import { useEffect, useMemo, useRef, useState } from "react";
import { leafMap, marketMap, type MapColumn, type LeafCell as Tile } from "@/lib/marketMap";
import { exact, prior, rowScope } from "@/lib/ledger";
import { parties } from "@/lib/research";
import { fmtCap, fmtMeasure, fmtMillions, fmtN } from "@/lib/format";
import { Audit, RowStatus, Change, Dialog, Icon, share, download, type Props } from "../Atlas";
import { MarketTiles, color, shiftText } from "./MarketTiles";
import { software } from "@/lib/classification";
import { rangeText, scoped, filterText } from "../views/util";
import s from "./MarketMap.module.css";

function nameOf(c: Tile) {
  return c.industry + " / " + c.name;
}

type MapActions = {
  p: Props;
  cells: Tile[];
  level: string;
  drill: (c: Tile) => void;
};
function MapTable({
  p,
  cells,
  level,
  close,
  drill,
  openBranch,
}: MapActions & { close: () => void; openBranch: (id: string) => void }) {
  const { meta } = p.data,
    { f } = p.st;
  const old = prior(f);
  const m = f.measure;
  const header = [
    f.leaf ? "Sub-Industry" : "Industry",
    level,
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
  const order = [0, 1, 11, 9, 10, 2, 3, 4, 5, ...(f.leaf ? [] : [6, 7, 8]), 12, 13, 15, 14];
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
                order.map((j) => header[j]).concat("Share Measure"),
                ...entries.map((r) => [...order.map((j) => r[j]), m === "cap" ? "Capital" : "Deals"]),
              ],
              p,
            ),
            "market-map",
          )
        }
      >
        <Icon name="export" /> Export Market Map
      </button>
      <div className={s.scroll} role="region" tabIndex={0} aria-label={level + " Values"}>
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
                      {f.leaf && !cells[i].now.total.n ? (
                        x
                      ) : (
                        <button
                          aria-haspopup={cells[i].residual ? "dialog" : undefined}
                          onClick={() => {
                            close();
                            drill(cells[i]);
                          }}
                        >
                          {x}
                        </button>
                      )}
                    </th>
                  ) : (
                    <td key={j}>
                      {j === 0 && !f.branch ? (
                        <button
                          onClick={() => {
                            close();
                            openBranch(cells[i].branch);
                          }}
                        >
                          {x}
                        </button>
                      ) : x == null ? (
                        "—"
                      ) : typeof x === "number" ? (
                        j === 11 ? (
                          shiftText(x)
                        ) : j === 9 || j === 10 ? (
                          x.toFixed(2)
                        ) : (
                          fmtMillions(x)
                        )
                      ) : (
                        x
                      )}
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

function Facts({
  p,
  cells,
  cell,
  level,
  drill,
  select,
}: MapActions & { cell: Tile; select: (id: string) => void }) {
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

  return (
    <div className={s.detail} aria-label={level + " Detail"} role="region">
      <label className={s.choice}>
        <span>
          {cell.industry}
          {rank && <em> · {rank}</em>}
        </span>
        <b>
          {cell.name} <Icon name="down" />
        </b>
        <select aria-label={"Inspect " + level} value={cell.id} onChange={(e) => select(e.target.value)}>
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
        {!f.leaf && now.below && f.band === null && (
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
                cell: f.leaf ? "segment:" + cell.id : cell.id,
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
          {cell.residual
            ? p.l.low
              ? "Aggregate only. Individual records start at $100M."
              : "This slice cannot be verified by deal size."
            : p.l.below
              ? "Aggregate Data Only"
              : !p.data.deals
                ? p.data.rowError || "Loading records…"
                : "No matching $100M+ rounds."}
        </p>
      )}
      <div className={s.actions}>
        {(!f.leaf || cell.residual || now.total.n > 0) && (
          <button
            className="txt"
            aria-haspopup={cell.residual ? "dialog" : undefined}
            onClick={() => drill(cell)}
          >
            {cell.residual ? "Reconcile Total" : f.leaf ? "View Rounds" : "Open Sub-Industry"}{" "}
            <Icon name="arrow" />
          </button>
        )}
        <button
          className="txt"
          aria-haspopup="dialog"
          onClick={() => p.inspect({ kind: "leaf", id: f.leaf ?? cell.id })}
        >
          {f.leaf ? "Sub-Industry Profile" : "Quick View"}
        </button>
      </div>
    </div>
  );
}

type MapData = { columns: MapColumn[] | null; cells: Tile[] };

function Trail({
  p,
  columns,
  openBranch,
}: {
  p: Props;
  columns: MapColumn[] | null;
  openBranch: (id: string) => void;
}) {
  const {
    data: { meta },
    st: { f, theme },
    set,
    l,
  } = p;
  const branch = meta.branches.find((b) => b.id === f.branch);
  const leaf = meta.leaves.find((c) => c.id === f.leaf);
  const context = [
    f.geo !== null && meta.geos[f.geo].name,
    f.stage !== null && meta.stages[f.stage].name,
    f.band !== null && meta.bands[f.band].name,
    p.data.removed && "Exclusions Applied",
    theme && "All Themes",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className={s.trail} role="group" aria-label="Market Map Path">
      {branch ? (
        <>
          <button onClick={() => set({ b: null, l: null, cell: "branch:" + branch.id })}>
            All Industries
          </button>
          <Icon name="right" />
          {leaf ? (
            <>
              <button onClick={() => set({ b: branch.id, l: null, cell: leaf.id })}>{branch.name}</button>
              <Icon name="right" />
              <b aria-current="location">{leaf.name}</b>
            </>
          ) : (
            <b aria-current="location">{branch.name}</b>
          )}
        </>
      ) : (
        <label className={s.picker}>
          All Industries <Icon name="down" />
          <select
            aria-label="All Industries"
            value=""
            onChange={(e) => {
              if (e.target.value) openBranch(e.target.value);
            }}
          >
            <option value="">All Industries</option>
            {columns?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} · {fmtMeasure(b.total[f.measure], f.measure)} ·{" "}
                {share(b.total[f.measure], l.cur.total[f.measure])}
              </option>
            ))}
          </select>
        </label>
      )}
      <span title={exact(l.cur.total)}>
        {fmtMeasure(l.cur.total[f.measure], f.measure)}
        {f.measure === "n" ? " Deals" : ""}
        {context && " · " + context}
      </span>
    </div>
  );
}

function MapContent({ p, columns, cells }: MapData & { p: Props }) {
  const {
    data,
    st: { f, cell },
    set,
    l,
  } = p;
  const [dialog, setDialog] = useState<"table" | "remainder" | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  function show(value: typeof dialog) {
    if (value && !dialog && document.activeElement instanceof HTMLElement)
      opener.current = document.activeElement;
    setDialog(value);
  }
  useEffect(() => {
    if (!dialog && opener.current) {
      opener.current.focus({ preventScroll: true });
      opener.current = null;
    }
  }, [dialog]);
  const [preview, highlight] = useState<string | null>(null);
  const wrap = useRef<HTMLElement>(null);
  const level = f.leaf ? (software(data.meta, f.leaf) ? "Segment" : "Coverage") : "Sub-Industry";
  const before = prior(f);
  const saved = f.leaf ? cell?.replace(/^segment:/, "") : cell;
  const focus =
    cells.find((c) => c.id === (preview ?? saved)) ??
    cells.reduce<Tile | undefined>(
      (top, c) => (!top || c.now.total[f.measure] > top.now.total[f.measure] ? c : top),
      undefined,
    );
  const compared = !!(before && focus && focus.shift !== null);
  const caption =
    "Area by " +
    (f.measure === "cap" ? "Capital" : "Deals") +
    (compared ? " · Color by Share Change" : " · No Comparable Share");
  const residual = cells.find((c) => c.residual);
  // Only explicit map navigation should move the viewport. On Back, restore
  // the tile that initiated the drill, even after a visit to a company.
  const [entry] = useState(cell);
  useEffect(() => {
    if (!entry) return;
    const frame = requestAnimationFrame(() => {
      const section = wrap.current;
      if (!section) return;
      const target = [
        ...section.querySelectorAll<HTMLButtonElement>("button[data-branch], button[data-tile]"),
      ].find((n) =>
        n.dataset.branch
          ? "branch:" + n.dataset.branch === entry
          : n.dataset.tile === entry.replace(/^segment:/, ""),
      );
      section.scrollIntoView({ block: "start", behavior: "instant" });
      (target ?? section.querySelector("h2"))?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [entry]);

  function remember(id: string) {
    if (id !== cell) set({ cell: id }, true);
  }
  function openBranch(id: string) {
    remember("branch:" + id);
    set({ b: id, l: null, cell: "branch:" + id });
  }
  function drill(c: Tile) {
    if (c.residual) {
      highlight(c.id);
      show("remainder");
      return;
    }
    if (!f.leaf) {
      remember(c.id);
      set({ b: c.branch, l: c.id, cell: "segment:" });
      return;
    }
    if (!c.now.total.n) return;
    const id = "segment:" + c.id;
    remember(id);
    // The map describes the whole market, including rounds outside a list
    // theme. Return to that theme when leaving the segment's round list.
    set({ v: "deals", seg: c.id === "all" ? null : c.id, cell: id, theme: null, backTheme: p.st.theme });
  }
  const actions = { p, cells, level, drill };
  return (
    <section ref={wrap} className={s.wrap} aria-label="Market Map">
      <div className={s.top}>
        <h2 tabIndex={-1}>Market Map</h2>
        <span>
          {caption}
          {compared && before && " vs " + rangeText(data.meta, before)}
        </span>
        {cells.length > 0 && (
          <button onClick={() => show("table")} aria-haspopup="dialog">
            <Icon name="table" />{" "}
            {f.leaf ? (level === "Segment" ? "All Segments" : "Coverage Table") : "All Sub-Industries"}
          </button>
        )}
      </div>
      <Trail p={p} columns={columns} openBranch={openBranch} />
      {!focus ? (
        <RowStatus data={data} l={l} />
      ) : !l.cur.total[f.measure] ? (
        <p role="status">
          No {f.measure === "cap" ? "capital" : "deals"} in this selection. Choose another period or return to
          the parent market.
        </p>
      ) : (
        <div className={s.layout}>
          <div className={s.visual} data-chart="Market Map" data-scope={caption}>
            <MarketTiles
              columns={columns}
              cells={cells}
              selected={focus.id}
              total={l.cur.total[f.measure]}
              measure={f.measure}
              label={f.leaf ? level + " by Sub-Industry" : "Industry by Sub-Industry"}
              preview={highlight}
              drill={drill}
              openBranch={openBranch}
            />
            <div className={s.legend}>
              {compared && (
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
              )}
              {residual && residual.now.total[f.measure] > 0 && (
                <span>
                  <i data-residual />
                  {l.low ? "Aggregate Only" : "Unverified Remainder"}
                </span>
              )}
            </div>
            <p className={s.hint}>
              {!f.branch
                ? "Select an industry heading or a tile to drill down."
                : !f.leaf
                  ? "Select a sub-industry to see its breakdown."
                  : !l.recorded.n
                    ? "Only aggregate totals are available for this selection."
                    : level === "Segment"
                      ? "Segments cover recorded $100M+ rounds. Select one to see its deals."
                      : "Select recorded $100M+ rounds to see individual deals."}
            </p>
          </div>
          <Facts
            {...actions}
            cell={focus}
            select={(id) => {
              highlight(id);
              remember(f.leaf ? "segment:" + id : id);
            }}
          />
        </div>
      )}
      {dialog === "table" && <MapTable {...actions} openBranch={openBranch} close={() => show(null)} />}
      {dialog === "remainder" && residual && (
        <Dialog title={residual.name} close={() => show(null)}>
          <p>
            {filterText(data.meta, f)} · {rangeText(data.meta, f)}
          </p>
          <p>
            <strong>{exact(residual.now.total)}</strong>
          </p>
          <p>
            {l.low
              ? "The size-band totals include these deals. Individual records start at $100M, so this amount cannot be assigned to companies or segments."
              : "This amount is the market total less recorded $100M+ rounds. Industry with stage or geography has no independent size split. The remainder may include unmatched large rounds."}
          </p>
          <Audit l={l} data={data} />
        </Dialog>
      )}
    </section>
  );
}

export function MarketMap({ p }: { p: Props }) {
  const {
    data,
    l,
    previous,
    st: { f },
  } = p;
  const result = useMemo(() => {
    try {
      if (f.leaf) return { columns: null, cells: leafMap(data, f, l, previous) ?? [] };
      const columns = marketMap(data, f, l, previous);
      return columns ? { columns: f.branch ? null : columns, cells: columns.flatMap((b) => b.cells) } : null;
    } catch {
      return "error" as const;
    }
  }, [data, f, l, previous]);
  if (!result || (!f.branch && !l.cur.total[f.measure])) return null;
  if (result === "error" || p.blocked)
    return <p role="alert">Market map withheld. Check the source totals in Methods.</p>;
  const cells = [...result.cells].sort(
    (a, b) => (b.shift ?? 0) - (a.shift ?? 0) || b.now.total[f.measure] - a.now.total[f.measure],
  );
  return <MapContent key={JSON.stringify([f.branch, f.leaf])} p={p} columns={result.columns} cells={cells} />;
}
