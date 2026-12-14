"use client";
import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import s from "./ChartFrame.module.css";
import type { HeadingLevel } from "./types";

export interface TableColumn {
  key: string;
  label: string;
  numeric?: boolean;
}

export interface TableRow {
  key: string;
  /** One cell per column. The first cell is the row header. */
  cells: ReactNode[];
  /** Optional per-row action, the table-view equivalent of drilling into a mark. */
  action?: { label: string; onSelect?: () => void; href?: string };
}

export interface TableSpec {
  /** Table caption. Defaults to the frame title. */
  caption?: string;
  columns: TableColumn[];
  rows: TableRow[];
  /** Header of the action column. Default "Open". */
  actionHeader?: string;
}

export interface ChartFrameProps {
  headingLevel: HeadingLevel;
  /** States the finding, generated from the data. */
  title: ReactNode;
  /** Scope, period, unit and coverage. */
  subtitle?: ReactNode;
  /** Slot for a CoverageTag. */
  coverage?: ReactNode;
  /** One generated sentence describing the chart, read by assistive tech. */
  summary: string;
  /** Data for the "View as table" toggle. Omit to hide the toggle. */
  table?: TableSpec;
  /** Footnote slot (sources, definitions). */
  footnote?: ReactNode;
  /** Extra controls placed beside the table toggle. */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Frame for every chart: heading, subtitle, coverage tag, hidden one-sentence summary,
 * a "View as table" toggle that swaps the chart for a real table, and a footnote.
 */
export function ChartFrame(props: ChartFrameProps) {
  const [asTable, setAsTable] = useState(false);
  const headingId = useId();
  const summaryId = useId();
  const H = `h${props.headingLevel}` as "h2" | "h3" | "h4";
  return (
    <figure
      className={`${s.frame} ${props.className ?? ""}`}
      aria-labelledby={headingId}
      aria-describedby={summaryId}
      data-viz-frame=""
    >
      <figcaption className={s.head}>
        <div className={s.titles}>
          <H id={headingId} className={s.title}>
            {props.title}
          </H>
          {props.subtitle && <p className={s.subtitle}>{props.subtitle}</p>}
        </div>
        {(props.coverage || props.table || props.actions) && (
          <div className={s.meta}>
            {props.coverage}
            {props.actions}
            {props.table && (
              <button
                type="button"
                className={s.toggle}
                aria-pressed={asTable}
                onClick={() => setAsTable((v) => !v)}
              >
                <span className={s.toggleBox} aria-hidden="true" />
                View as table
              </button>
            )}
          </div>
        )}
      </figcaption>
      <p id={summaryId} className={s.srOnly}>
        {props.summary}
      </p>
      <div className={s.body}>
        {asTable && props.table ? (
          <DataTable spec={props.table} caption={props.table.caption ?? (typeof props.title === "string" ? props.title : "Chart data")} />
        ) : (
          props.children
        )}
      </div>
      {props.footnote && <div className={s.foot}>{props.footnote}</div>}
    </figure>
  );
}

/** Accessible data table with caption and scoped headers; scrolls inside its own container. */
export function DataTable({ spec, caption }: { spec: TableSpec; caption: string }) {
  const hasAction = spec.rows.some((r) => r.action);
  return (
    <div className={s.tableWrap} role="region" aria-label={`${caption}, table`} tabIndex={0} data-viz-table="">
      <table className={s.table}>
        <caption className={s.caption}>{caption}</caption>
        <thead>
          <tr>
            {spec.columns.map((c) => (
              <th key={c.key} scope="col" className={c.numeric ? s.num : undefined}>
                {c.label}
              </th>
            ))}
            {hasAction && (
              <th scope="col" className={s.actionCol}>
                {spec.actionHeader ?? "Open"}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {spec.rows.map((r) => (
            <tr key={r.key}>
              {r.cells.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row">
                    {c}
                  </th>
                ) : (
                  <td key={j} className={spec.columns[j]?.numeric ? s.num : undefined}>
                    {c}
                  </td>
                ),
              )}
              {hasAction && (
                <td className={s.actionCol}>
                  {r.action?.href ? (
                    <Link className={s.action} href={r.action.href}>
                      {r.action.label}
                    </Link>
                  ) : r.action?.onSelect ? (
                    <button type="button" className={s.action} onClick={r.action.onSelect}>
                      {r.action.label}
                    </button>
                  ) : null}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
