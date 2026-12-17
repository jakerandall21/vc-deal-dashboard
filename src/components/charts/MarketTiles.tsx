import { useId, type CSSProperties, type KeyboardEvent } from "react";
import type { LeafCell as Tile, MapColumn } from "@/lib/marketMap";
import type { Measure } from "@/lib/types";
import { fmtMeasure } from "@/lib/format";
import { exact } from "@/lib/ledger";
import { Icon, share } from "../Atlas";
import { useWidth } from "../useSize";
import s from "./MarketMap.module.css";

export function shiftText(value: number | null) {
  if (value === null) return "—";
  if (Math.abs(value) < 1e-9) return "0.0 pp";
  if (Math.abs(value) < 0.005) return value > 0 ? "<+0.01 pp" : ">−0.01 pp";
  return (value > 0 ? "+" : "−") + Math.abs(value).toFixed(Math.abs(value) < 0.1 ? 2 : 1) + " pp";
}
export function color(shift: number | null) {
  if (shift === null) return "unrated";
  if (shift >= 1) return "strong";
  if (shift <= -1) return "weak";
  return shift >= 0.05 ? "up" : shift <= -0.05 ? "down" : "flat";
}

type Rect = { x: number; y: number; w: number; h: number };

// The global chart uses industry width × sub-industry height. Inside one
// industry, bisect the longer edge by actual weights to make narrow slices
// readable. Never give a minimum area to a small or missing category.
function pack(items: Tile[], m: Measure, box: Rect): { cell: Tile; box: Rect }[] {
  if (!items.length) return [];
  if (items.length === 1) return [{ cell: items[0], box }];
  const weight = items.reduce((sum, c) => sum + c.now.total[m], 0);
  let k = 1,
    first = items[0].now.total[m];
  while (k < items.length - 1 && 2 * first + items[k].now.total[m] < weight) {
    first += items[k++].now.total[m];
  }
  const a = { ...box },
    b = { ...box };
  if (box.w >= box.h) {
    a.w = (box.w * first) / weight;
    b.x += a.w;
    b.w -= a.w;
  } else {
    a.h = (box.h * first) / weight;
    b.y += a.h;
    b.h -= a.h;
  }
  return [...pack(items.slice(0, k), m, a), ...pack(items.slice(k), m, b)];
}

// Choose the nearest tile along the pressed axis, favoring adjacent tiles
// that overlap on the other axis. Tab and the complete table remain available.
function move(e: KeyboardEvent<HTMLDivElement>) {
  if (
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)
  )
    return;
  const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
  const target = e.target;
  if (!(target instanceof HTMLButtonElement)) return;
  e.preventDefault();
  if (e.key === "End" || e.key === "Home") return buttons[e.key === "End" ? buttons.length - 1 : 0]?.focus();
  const a = target.getBoundingClientRect();
  const horizontal = e.key === "ArrowLeft" || e.key === "ArrowRight";
  const sign = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1;
  let best: HTMLButtonElement | undefined,
    nearest = Infinity;
  for (const item of buttons) {
    const b = item.getBoundingClientRect();
    const delta = horizontal
      ? sign > 0
        ? b.left - a.right
        : a.left - b.right
      : sign > 0
        ? b.top - a.bottom
        : a.top - b.bottom;
    if (delta < -1) continue;
    const miss = horizontal
      ? Math.max(a.top - b.bottom, b.top - a.bottom)
      : Math.max(a.left - b.right, b.left - a.right);
    const span = horizontal
      ? Math.abs(b.top + b.bottom - (a.top + a.bottom))
      : Math.abs(b.left + b.right - (a.left + a.right));
    const score = delta + span * 0.1 + (miss >= 0 ? 10000 + miss : 0);
    if (score < nearest) {
      best = item;
      nearest = score;
    }
  }
  best?.focus();
}

type TileProps = {
  columns: MapColumn[] | null;
  cells: Tile[];
  selected: string;
  total: number;
  measure: Measure;
  label: string;
  preview: (id: string) => void;
  drill: (cell: Tile) => void;
  openBranch: (id: string) => void;
};
export function MarketTiles({
  columns,
  cells,
  selected,
  total,
  measure: m,
  label,
  preview,
  drill,
  openBranch,
}: TileProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const prefix = useId();
  const height = width < 490 ? (columns ? 244 : 290) : 320;
  function tile(c: Tile, px: number, py: number, style: CSSProperties) {
    const value = fmtMeasure(c.now.total[m], m);
    const title = [
      c.industry,
      c.name,
      exact(c.now.total),
      share(c.now.total[m], total),
      c.shift !== null ? shiftText(c.shift) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const attrs = {
      className: s.block,
      style,
      "data-tone": color(c.shift),
      "data-active": selected === c.id,
      "data-residual": c.residual || undefined,
      "data-tile": c.id,
    };
    if (px < 24 || py < 24) return <div {...attrs} key={c.id} aria-hidden />;
    const room = px >= 144 && py >= 115;
    const visible = px >= 88 && py >= 29;
    const strip = px >= 255 && py >= 29 && py < 65;
    const short =
      px >= 155
        ? c.name
        : c.name.replace(/Pharmaceuticals/gi, "Pharma").replace(/Biotechnology/gi, "Biotech");
    const wrap = room || (visible && py >= 51 && px < 214);
    const amount = strip || (px >= 92 && py >= (wrap ? 80 : 63));
    return (
      <button
        key={c.id}
        {...attrs}
        aria-label={visible ? undefined : c.name}
        aria-describedby={prefix + "-tile-" + c.id}
        aria-haspopup={c.residual ? "dialog" : undefined}
        onPointerMove={(e) => {
          if (e.pointerType !== "touch") preview(c.id);
        }}
        onFocus={() => preview(c.id)}
        onClick={() => drill(c)}
      >
        <span hidden id={prefix + "-tile-" + c.id}>
          {(c.residual ? "Explain remainder · " : "Open · ") + title}
        </span>
        {visible && (
          <span className={s.text} data-room={room} data-wrap={wrap} data-strip={strip}>
            <span>{short}</span>
            {amount && <strong>{value}</strong>}
            {room && (
              <small>
                {share(c.now.total[m], total)}
                {c.shift !== null && px > 170 ? " · " + shiftText(c.shift) : ""}
              </small>
            )}
          </span>
        )}
      </button>
    );
  }
  return (
    <div className={s.field} ref={ref} role="group" aria-label={label} onKeyDown={move}>
      {columns ? (
        columns
          .filter((b) => b.total[m] > 0)
          .map((b) => {
            const w = b.total[m] / total;
            const px = width * w;
            const title = b.name + " · " + exact(b.total);
            const short =
              px >= 220
                ? b.name
                : b.name
                    .replace(/ Products (?:&|and) Services$/i, "")
                    .replace(/^Financial Services$/i, px < 95 ? "Fin" : "Financials")
                    .replace(/^Materials (?:&|and) Resources$/i, px < 88 ? "Mat" : "Materials")
                    .replace(/^Technology$/i, px < 97 ? "Tech" : "Technology")
                    .replace(/^Energy$/i, px < 68 ? "En" : "Energy")
                    .replace(/^Health ?Care$/i, px < 68 ? "HC" : px < 100 ? "Health" : "Health Care")
                    .replace(/^Business$/i, px < 88 ? "B2B" : "Business")
                    .replace(/^Consumer$/i, px < 94 ? "B2C" : "Consumer");
            return (
              <div className={s.column} key={b.id} style={{ width: 100 * w + "%" }}>
                {px >= 24 ? (
                  <button
                    className={s.label}
                    data-narrow={px <= 53}
                    data-branch={b.id}
                    title={title}
                    aria-describedby={prefix + "-branch-" + b.id}
                    onClick={() => openBranch(b.id)}
                  >
                    <span>{short}</span>
                    <span id={prefix + "-branch-" + b.id} hidden>
                      {"Open Industry · " + title}
                    </span>
                    {px > 156 && <b>{share(b.total[m], total)}</b>}
                    {px > 53 && <Icon name="right" />}
                  </button>
                ) : (
                  <div className={s.label} aria-hidden />
                )}
                <div style={{ height }} className={s.stack}>
                  {b.cells
                    .filter((c) => c.now.total[m] > 0)
                    .map((c) => {
                      const h = c.now.total[m] / b.total[m];
                      return tile(c, px, h * height, { height: 100 * h + "%" });
                    })}
                </div>
              </div>
            );
          })
      ) : (
        <div className={s.packed} style={{ height }}>
          {pack(
            cells.filter((c) => c.now.total[m] > 0).sort((a, b) => b.now.total[m] - a.now.total[m]),
            m,
            { x: 0, y: 0, w: width, h: height },
          ).map(({ cell, box }) =>
            tile(cell, box.w, box.h, {
              left: (100 * box.x) / width + "%",
              top: (100 * box.y) / height + "%",
              width: (100 * box.w) / width + "%",
              height: (100 * box.h) / height + "%",
            }),
          )}
        </div>
      )}
    </div>
  );
}
