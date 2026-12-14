"use client";
import { useState, type ReactNode } from "react";
import s from "./ui.module.css";

export interface TableSpec {
  columns: string[];
  rows: (string | number)[][];
}

export function ChartFrame(props: {
  title: string;
  subtitle?: string;
  foot?: string;
  table?: TableSpec;
  actions?: ReactNode;
  summary?: string;
  children: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure className={s.frame}>
      <figcaption className={s.frameHead}>
        <div>
          <h3 className={s.frameTitle}>{props.title}</h3>
          {props.subtitle && <p className={s.frameSub}>{props.subtitle}</p>}
        </div>
        <div className={s.frameActions}>
          {props.actions}
          {props.table && (
            <button className={s.linkBtn} onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
              {asTable ? "View as chart" : "View as table"}
            </button>
          )}
        </div>
      </figcaption>
      {props.summary && <p className="sr-only">{props.summary}</p>}
      {asTable && props.table ? <DataTable spec={props.table} /> : props.children}
      {props.foot && <p className={s.frameFoot}>{props.foot}</p>}
    </figure>
  );
}

export function DataTable({ spec }: { spec: TableSpec }) {
  return (
    <div className={s.tableWrap}>
      <table className={s.table}>
        <thead>
          <tr>
            {spec.columns.map((c, i) => (
              <th key={i} className={i ? s.r : undefined}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {spec.rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j} className={j ? `${s.r} num` : undefined}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return <div className={s.notice}>{children}</div>;
}
