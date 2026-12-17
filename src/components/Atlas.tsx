import type { ReactNode } from "react";
import type { Data, Ledger } from "@/lib/ledger";
import { exact, minus } from "@/lib/ledger";
import { fmtMillions, fmtCap, fmtN } from "@/lib/format";
import type { Setter, UrlState } from "./state";
export type ResearchTarget = { kind: "company" | "investor" | "branch" | "leaf"; id: string };
export type Props = {
  editFilters: () => void;
  editPeriod: () => void;
  model: (key?: string) => void;
  explain: (metric?: string) => void;
  data: Data;
  st: UrlState;
  set: Setter;
  l: Ledger;
  previous: Ledger | null;
  reviews: number;
  review: (key: string, id: string) => void;
  blocked: boolean;
  gaps: import("@/lib/intelligence").Gaps;
  inspect: (target: ResearchTarget) => void;
};
export const colors = [
  "#005846",
  "#ff8264",
  "#a4d5bd",
  "#f3d694",
  "#62b2a5",
  "#ffc2a2",
  "#d0dfb0",
  "#d8dcd5",
];
const paths = {
  overview: "M3 20h18M5 16v-5m7 5V4m7 12V8",
  industries: "M3 4h18v16H3zM12 4v16m0-9h9",
  deals: "M3 21h18M5 21V5l9-2v18m0-12h5v12M9 9h1m-1 4h1m-1 4h1",
  investors: "M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 20a7 6 0 0 1 14 0M17 5a3 3 0 0 1 0 6m1 3q4 1 4 6",
  reports: "M4 3h16v18H4zM8 8h8M8 12h8M8 16h4",
  bookmark: "M6 3H18V21L12 17L6 21Z",
  right: "M9 6l6 6-6 6",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  left: "M19 12H5l6-6m-6 6 6 6",
  down: "M6 9l6 6 6-6",
  export: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  filters: "M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z",
  date: "M3 5h18v16H3zM3 10h18M8 3v4m8-4v4",
  search: "M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0",
  table: "M3 4h18v16H3zM3 10h18M3 15h18M10 4v16",
  info: "M12 11v6m0-10v1m10 4a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Picker({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string;
  choices: Record<string, string>;
  onChange: (v: string) => void;
}) {
  return (
    <label className="f">
      {choices[value]}
      <Icon name="down" />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(choices).map(([id, l]) => (
          <option value={id} key={id}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Change({
  value,
  old,
  points = false,
}: {
  value: number | null;
  old?: number | null;
  points?: boolean;
}) {
  if (value == null || old == null || !Number.isFinite(value) || !Number.isFinite(old))
    return <span aria-label="No comparison">—</span>;
  if (!points && old === 0)
    return (
      <span aria-label="No growth rate on a zero base" title="Growth is undefined on a zero base">
        —
      </span>
    );
  const diff = 100 * (points ? value - old : value / old - 1);
  return (
    <span className={"diff " + (diff < 0 ? "neg" : "")}>
      {diff !== 0 && Math.abs(diff) < 0.05
        ? diff > 0
          ? "<+0.05"
          : ">−0.05"
        : (diff > 0 ? "+" : diff < 0 ? "−" : "") + Math.abs(diff).toFixed(1)}
      {points ? " pp" : "%"}
    </span>
  );
}
export const ratio = (x: number, y: number) => (y ? x / y : null);
export function share(x: number, y: number) {
  if (!y) return "—";
  const pct = (100 * x) / y;
  if (pct > 0 && pct < 0.05) return "<0.1%";
  if (pct >= 99.95 && pct < 100 && y - x > 1e-9) return ">99.9%";
  return pct.toFixed(1) + "%";
}
export function RowStatus({ data, l }: { data: Data; l: Ledger }) {
  if (l.below) return <p>Aggregate only. Individual rounds start at {fmtCap(data.meta.dealFloor)}.</p>;
  if (data.rowError)
    return (
      <p role="alert">
        {data.rowError}{" "}
        <button className="txt" onClick={() => location.reload()}>
          Retry
        </button>
      </p>
    );
  if (!data.deals) return <p role="status">Loading deal records…</p>;
  return null;
}
export function Audit({ l, data }: { l: Ledger; data: Data }) {
  const lines: [string, typeof l.global][] = [
    ...(data.removed
      ? ([
          ["Source · Global", l.rawGlobal],
          ["Removed Globally", l.removed],
          ["Adjusted Global", l.global],
          ["Selection Before Exclusions", l.rawSelected],
          ["Removed from Selection", l.removedHere],
        ] as [string, typeof l.global][])
      : [["Global", l.global] as [string, typeof l.global]]),
    ["Outside Selection", minus(l.global, l.cur.total)],
    ["Selected · " + l.cur.cube, l.cur.total],
  ];
  if (l.eligible && l.low) lines.push(["Deals of $100M+", l.eligible], ["Deals under $100M", l.low]);
  if (data.deals) lines.push(["Available Records", l.recorded]);
  if (l.stageGap.n) lines.push(["Stage Difference · Aggregate Only", l.stageGap]);
  return (
    <>
      <div className="wrap" role="region" tabIndex={0} aria-label="Reconciliation">
        <table>
          <thead>
            <tr>
              <th>Scope</th>
              <th>Capital ($M)</th>
              <th>Deals</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(([label, z]) => (
              <tr key={label} className={z === l.cur.total ? "selected-total" : undefined}>
                <th scope="row">{label}</th>
                <td>{fmtMillions(z.cap)}</td>
                <td>{fmtN(z.n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {l.removedRows.length > 0 && (
        <details className="source">
          <summary>Excluded Worldwide · {fmtN(l.removed.n)} rounds</summary>
          <button
            className="txt"
            onClick={() =>
              download(
                [
                  ["Company", "Date", "Size ($M)", "Deal ID", "Run"],
                  ...l.removedRows.map((d) => [d.company, d.date, d.size, d.id, data.meta.runId]),
                ],
                "excluded-rounds",
              )
            }
          >
            Export Exclusions
          </button>
          <div
            className="wrap"
            style={{ maxHeight: 360 }}
            tabIndex={0}
            role="region"
            aria-label="Excluded Rounds"
          >
            <table>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Date</th>
                  <th>Size ($M)</th>
                  <th>Deal ID</th>
                </tr>
              </thead>
              <tbody>
                {l.removedRows.map((d) => (
                  <tr key={d.id}>
                    <th scope="row">{d.company}</th>
                    <td>{d.date}</td>
                    <td>{fmtMillions(d.size)}</td>
                    <td>{d.id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {!l.eligible && (
        <p>
          Size cannot be added to this cut. The difference between the selected total and available records is
          unverified.
        </p>
      )}
      {l.issues.length > 0 && (
        <p>
          Observed {exact(l.recorded)}. {l.eligible && "Expected " + exact(l.eligible) + "."}
        </p>
      )}
    </>
  );
}
export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  return (
    <dialog
      aria-label={title}
      className="sheet"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
    >
      <div className="row">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function download(rows: (string | number | null)[][], name: string) {
  const lines = rows.map((row) =>
    row
      .map((x) => {
        const text = String(x ?? "");
        return (
          '"' +
          (typeof x === "string" && /^[\s]*[=+@-]/.test(text) ? "'" : "") +
          text.replaceAll('"', '""') +
          '"'
        );
      })
      .join(","),
  );
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
