"use client";
import s from "./ui.module.css";

export interface TipRow {
  key: string;
  label: string;
  value: string;
  color?: string;
  shape?: "line" | "rect";
}

export function Tooltip(props: { x: number; y: number; title: string; rows: TipRow[]; note?: string; width: number }) {
  const left = Math.min(Math.max(props.x + 12, 0), Math.max(props.width - 220, 0));
  return (
    <div className={s.tip} style={{ left, top: Math.max(props.y - 8, 0) }} role="status" aria-live="polite">
      <div className={s.tipTitle}>{props.title}</div>
      {props.rows.map((r) => (
        <div key={r.key} className={s.tipRow}>
          {r.color && <span className={r.shape === "rect" ? s.keyRect : s.keyLine} style={{ background: r.color }} />}
          <strong className="num">{r.value}</strong>
          <span className={s.tipLabel}>{r.label}</span>
        </div>
      ))}
      {props.note && <div className={s.tipNote}>{props.note}</div>}
    </div>
  );
}
