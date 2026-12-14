"use client";
import { useState } from "react";
import Link from "next/link";
import type { Measure } from "@/lib/types";
import type { Annotation, CompanySummary, DealView, Group, SeriesPoint } from "@/lib/v2";
import { TableScroll } from "./Annotations";
import { MEASURE_NAME, OTHER, cap, count, dayLabel, measureValue, share } from "./fmt";
import t from "./table.module.css";
import p from "./page.module.css";

function periodFlags(x: { preliminary: boolean; partial: boolean }): string {
  const f: string[] = [];
  if (x.preliminary) f.push("Preliminary");
  if (x.partial) f.push("Partial period");
  return f.join(", ");
}

/** Trend table: one row per period, the chosen measure first, with preliminary and partial flags. */
export function SeriesTable({ series, measure, caption }: { series: SeriesPoint[]; measure: Measure; caption: string }) {
  const order: Measure[] = [measure, OTHER[measure]];
  return (
    <TableScroll label={caption} tall={series.length > 16}>
      <table className={`${t.table} ${t.sticky}`}>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            {order.map((m) => (
              <th scope="col" key={m} className={t.n}>
                {MEASURE_NAME[m]}
              </th>
            ))}
            <th scope="col">Note</th>
          </tr>
        </thead>
        <tbody>
          {series.map((x) => (
            <tr key={x.key}>
              <th scope="row" className={t.nowrap}>
                {x.label}
              </th>
              {order.map((m) => (
                <td key={m} className={t.n}>
                  {measureValue(x, m)}
                </td>
              ))}
              <td className={t.muted}>{periodFlags(x)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

/** Largest deals annotated on the trend, as a list of links to the deal on its company page. */
export function AnnotationList({ annotations, series, hrefOf }: { annotations: Annotation[]; series: SeriesPoint[]; hrefOf: (a: Annotation) => string }) {
  if (!annotations.length) return null;
  return (
    <div className={p.slot}>
      <p className={p.coverage}>
        <strong>Largest deals in the trend:</strong>
      </p>
      <ul className={p.notes}>
        {annotations.map((a) => (
          <li key={a.deal.id}>
            <Link href={hrefOf(a)}>{a.deal.company}</Link>, {cap(a.deal.size)}
            {a.deal.est ? " (PitchBook estimate)" : ""}, {dayLabel(a.deal.date)}, in {series[a.periodIndex]?.label ?? a.periodKey}
          </li>
        ))}
      </ul>
    </div>
  );
}

const SOURCE_NAME: Record<Group["source"], string> = {
  pivot: "Pivot tables",
  rows: "Deal rows",
  residual: "Pivot total minus deal rows",
};

/**
 * Breakdown table (split, composition, AI split). Groups with a drill target are links;
 * the residual "deals under $100M" group is shown as text. `limit` shows the first rows
 * with a button to show the rest.
 */
export function GroupsTable({
  groups,
  measure,
  caption,
  nameHeader,
  hrefOf,
  showSource,
  limit,
}: {
  groups: Group[];
  measure: Measure;
  caption: string;
  nameHeader: string;
  hrefOf: (g: Group) => string | null;
  showSource?: boolean;
  limit?: number;
}) {
  const [all, setAll] = useState(false);
  const order: Measure[] = [measure, OTHER[measure]];
  const shown = limit && !all ? groups.slice(0, limit) : groups;
  return (
    <>
      <TableScroll label={caption} tall={shown.length > 16}>
        <table className={`${t.table} ${t.sticky}`}>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{nameHeader}</th>
              {order.map((m) => (
                <FragmentHeads key={m} m={m} />
              ))}
              {showSource && <th scope="col">Source</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((g) => {
              const href = hrefOf(g);
              return (
                <tr key={g.key}>
                  <th scope="row" className={t.wrap}>
                    {href ? <Link href={href}>{g.name}</Link> : g.name}
                    {g.source === "residual" ? <span className={t.flag}> (not drillable: pivot total minus deal rows)</span> : null}
                  </th>
                  {order.map((m) => (
                    <FragmentCells key={m} value={measureValue(g.total, m)} share={share(g.share[m])} />
                  ))}
                  {showSource && <td className={t.muted}>{SOURCE_NAME[g.source]}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableScroll>
      {limit && groups.length > limit && (
        <p className={p.status}>
          {all ? `Showing all ${count(groups.length)}.` : `Showing the first ${limit} of ${count(groups.length)}.`}{" "}
          <button type="button" className={p.button} onClick={() => setAll((x) => !x)}>
            {all ? `Show the first ${limit}` : `Show all ${count(groups.length)}`}
          </button>
        </p>
      )}
    </>
  );
}

function FragmentHeads({ m }: { m: Measure }) {
  return (
    <>
      <th scope="col" className={t.n}>
        {MEASURE_NAME[m]}
      </th>
      <th scope="col" className={t.n}>
        Share of {m === "cap" ? "capital" : "deals"}
      </th>
    </>
  );
}

function FragmentCells({ value, share }: { value: string; share: string }) {
  return (
    <>
      <td className={t.n}>{value}</td>
      <td className={`${t.n} ${t.muted}`}>{share}</td>
    </>
  );
}

/** Compact companies table (top companies in a scope). */
export function CompanySummaryTable({ items, caption, floorText, hrefOf }: { items: CompanySummary[]; caption: string; floorText: string; hrefOf: (c: CompanySummary) => string }) {
  return (
    <TableScroll label={caption}>
      <table className={t.table}>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Company</th>
            <th scope="col" className={t.n}>
              Raised in {floorText} rounds
            </th>
            <th scope="col" className={t.n}>
              Rounds
            </th>
            <th scope="col">Latest round</th>
            <th scope="col">Leaf</th>
            <th scope="col">HQ</th>
          </tr>
        </thead>
        <tbody>
          {items.map((c) => (
            <tr key={c.companyId}>
              <th scope="row" className={t.wrap}>
                <Link href={hrefOf(c)}>{c.name}</Link>
              </th>
              <td className={t.n}>{cap(c.cap)}</td>
              <td className={t.n}>{count(c.rounds)}</td>
              <td className={t.nowrap}>{dayLabel(c.lastDate)}</td>
              <td>{c.leafName}</td>
              <td>{c.hq ?? "Not known"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

/** Size with the PitchBook estimate marked in text. */
export function sizeText(d: DealView["deal"]): string {
  return `${cap(d.size)}${d.est ? " (estimate)" : ""}`;
}

/** Compact deals table (top deals in a scope). */
export function DealViewTable({ items, caption, hrefOf }: { items: DealView[]; caption: string; hrefOf: (d: DealView) => string }) {
  return (
    <TableScroll label={caption}>
      <table className={t.table}>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Company</th>
            <th scope="col" className={t.n}>
              Size
            </th>
            <th scope="col">Date</th>
            <th scope="col">Stage and series</th>
            <th scope="col">Leaf</th>
            <th scope="col">Lead investors</th>
          </tr>
        </thead>
        <tbody>
          {items.map((v) => (
            <tr key={v.deal.id}>
              <th scope="row" className={t.wrap}>
                <Link href={hrefOf(v)}>{v.deal.company}</Link>
                {v.excludedByLens ? <span className={t.flag}> (excluded by the lens)</span> : null}
              </th>
              <td className={t.n}>{sizeText(v.deal)}</td>
              <td className={t.nowrap}>{dayLabel(v.deal.date)}</td>
              <td>
                {v.stageName}
                {v.deal.series ? `, ${v.deal.series}` : ""}
              </td>
              <td>{v.leafName}</td>
              <td className={t.wrap}>{v.deal.leads ?? "Not disclosed"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}
