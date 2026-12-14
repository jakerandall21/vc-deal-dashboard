"use client";
import { useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import s from "./SegmentTable.module.css";
import { Sparkline } from "./Sparkline";
import { Delta } from "./Delta";
import type { Formatter } from "./types";

export type SegmentColumn<R> =
  | {
      kind: "number";
      key: string;
      label: string;
      value: (row: R) => number | null;
      format: Formatter;
      /** Draw an inline bar behind the number, scaled to the column maximum. */
      bar?: boolean;
    }
  | {
      kind: "delta";
      key: string;
      label: string;
      value: (row: R) => number | null;
      /** Formats the magnitude; Delta adds sign and arrow. */
      format: Formatter;
    }
  | {
      kind: "spark";
      key: string;
      label: string;
      values: (row: R) => number[];
      /** Formats first and last values for the hidden text description. */
      format: Formatter;
      /** Period names of the first and last points, for the hidden description. */
      range?: [string, string];
    };

export interface SegmentTableProps<R> {
  rows: R[];
  rowKey: (row: R) => string;
  rowLabel: (row: R) => string;
  /** Optional link for the row label (rendered with next/link). */
  rowHref?: (row: R) => string | undefined;
  labelHeader: string;
  columns: SegmentColumn<R>[];
  caption: string;
  /** Hide the caption visually (still read by assistive tech) when a ChartFrame already titles it. */
  captionHidden?: boolean;
  initialSort?: { key: string; direction: "ascending" | "descending" };
}

type SortState = { key: string; direction: "ascending" | "descending" };

/** Sortable accessible table with an inline bar cell and a sparkline cell per row. */
export function SegmentTable<R>(props: SegmentTableProps<R>) {
  const { rows, rowKey, rowLabel, rowHref, columns } = props;
  const firstNumeric = columns.find((c) => c.kind !== "spark");
  const [sort, setSort] = useState<SortState>(
    props.initialSort ?? (firstNumeric ? { key: firstNumeric.key, direction: "descending" } : { key: "label", direction: "ascending" }),
  );

  const maxByKey = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of columns) {
      if (c.kind === "number" && c.bar) m.set(c.key, Math.max(0, ...rows.map((r) => c.value(r) ?? 0)));
    }
    return m;
  }, [columns, rows]);

  const sorted = useMemo(() => {
    const dir = sort.direction === "ascending" ? 1 : -1;
    const col = columns.find((c) => c.key === sort.key);
    const out = [...rows];
    if (sort.key === "label" || !col || col.kind === "spark") {
      out.sort((a, b) => dir * rowLabel(a).localeCompare(rowLabel(b)));
    } else {
      out.sort((a, b) => {
        const va = col.value(a);
        const vb = col.value(b);
        // Missing values always sort last.
        if (va === null || !isFinite(va)) return vb === null || !isFinite(vb) ? 0 : 1;
        if (vb === null || !isFinite(vb)) return -1;
        return dir * (va - vb);
      });
    }
    return out;
  }, [rows, columns, sort, rowLabel]);

  const toggle = (key: string, numeric: boolean) =>
    setSort((cur) =>
      cur.key === key
        ? { key, direction: cur.direction === "ascending" ? "descending" : "ascending" }
        : { key, direction: numeric ? "descending" : "ascending" },
    );

  const header = (key: string, label: string, numeric: boolean, sortable = true) => {
    const active = sort.key === key;
    return (
      <th
        key={key}
        scope="col"
        className={numeric ? s.num : undefined}
        aria-sort={sortable && active ? sort.direction : undefined}
      >
        {sortable ? (
          <button type="button" className={s.sortBtn} onClick={() => toggle(key, numeric)}>
            {label}
            <span className={`${s.sortIcon} ${active ? s.sortActive : ""}`} aria-hidden="true">
              {active ? (sort.direction === "ascending" ? "▲" : "▼") : "▲▼"}
            </span>
          </button>
        ) : (
          label
        )}
      </th>
    );
  };

  return (
    <div className={s.wrap} data-viz-segment-table="" role="region" aria-label={`${props.caption}, table`} tabIndex={0}>
      <table className={s.table}>
        <caption className={props.captionHidden ? s.srOnly : s.caption}>
          {props.caption}
          <span className={s.srOnly}>, column headers with buttons are sortable</span>
        </caption>
        <thead>
          <tr>
            {header("label", props.labelHeader, false)}
            {columns.map((c) => header(c.key, c.label, c.kind !== "spark", c.kind !== "spark"))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const href = rowHref?.(r);
            return (
              <tr key={rowKey(r)}>
                <th scope="row" className={s.rowHead}>
                  {href ? (
                    <Link href={href} className={s.link}>
                      {rowLabel(r)}
                    </Link>
                  ) : (
                    rowLabel(r)
                  )}
                </th>
                {columns.map((c) => {
                  if (c.kind === "spark") {
                    const vals = c.values(r);
                    const first = vals.find((v) => isFinite(v));
                    const last = [...vals].reverse().find((v) => isFinite(v));
                    return (
                      <td key={c.key} className={s.sparkCell}>
                        <Sparkline values={vals} />
                        {first !== undefined && last !== undefined && (
                          <span className={s.srOnly}>
                            {c.range ? `${c.format(first)} in ${c.range[0]} to ${c.format(last)} in ${c.range[1]}` : `${c.format(first)} to ${c.format(last)}`}
                          </span>
                        )}
                      </td>
                    );
                  }
                  const v = c.value(r);
                  if (c.kind === "delta") {
                    return (
                      <td key={c.key} className={s.num}>
                        <Delta value={v} format={c.format} />
                      </td>
                    );
                  }
                  const max = maxByKey.get(c.key) ?? 0;
                  const frac = c.bar && v !== null && max > 0 ? Math.max(0, v) / max : 0;
                  return (
                    <td key={c.key} className={`${s.num} ${c.bar ? s.barCell : ""}`}>
                      {c.bar ? (
                        <span className={s.barWrap}>
                          <span className={s.bar} style={{ "--viz-frac": frac } as CSSProperties} aria-hidden="true" />
                          <span className={s.barValue}>{v === null ? "n/a" : c.format(v)}</span>
                        </span>
                      ) : v === null ? (
                        "n/a"
                      ) : (
                        c.format(v)
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
