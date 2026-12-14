"use client";
import Link from "next/link";
import type { Annotation, CompanySummary, DealView, SeriesPoint } from "@/lib/v2";
import { InlineBar } from "./charts";
import { TableScroll } from "./Annotations";
import { cap, count, dayLabel } from "./fmt";
import t from "./table.module.css";
import p from "./page.module.css";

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

/** Compact companies table (top companies in a scope). */
export function CompanySummaryTable({ items, caption, floorText, hrefOf }: { items: CompanySummary[]; caption: string; floorText: string; hrefOf: (c: CompanySummary) => string }) {
  const max = Math.max(0, ...items.map((c) => c.cap));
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
              <td className={t.n}>
                <InlineBar value={c.cap} max={max} text={cap(c.cap)} />
              </td>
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
  const max = Math.max(0, ...items.map((v) => v.deal.size));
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
              <td className={t.n}>
                <InlineBar value={v.deal.size} max={max} text={sizeText(v.deal)} />
              </td>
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
