"use client";
import { useDeferredValue, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ALL,
  capText,
  companiesCsv,
  companiesIn,
  dealsCsv,
  dealsIn,
  dealsText,
  scopeHref,
  type CompanySort,
  type CompanySummary,
  type Dataset,
  type DealSort,
  type DealView,
  type GlobalState,
} from "@/lib/v2";
import { useData } from "../DataProvider";
import { useGlobalState } from "../useGlobalState";
import { Controls } from "../Controls";
import { CoverageTag, TableScroll, UnavailableNote } from "../Annotations";
import { Pending } from "../common";
import { sizeText } from "../tables";
import { cap, count, dayLabel } from "../fmt";
import p from "../page.module.css";
import t from "../table.module.css";

type ListKind = "companies" | "deals";

/** Page-local URL keys. */
const K = { list: "list", q: "q", sort: "sort", dir: "dir" } as const;

interface Col<T, S extends string> {
  id: string;
  header: string;
  sort?: S;
  numeric?: boolean;
  wrap?: boolean;
  nowrap?: boolean;
  cell: (row: T) => React.ReactNode;
}

const COMPANY_SORTS: CompanySort[] = ["cap", "rounds", "latest", "name"];
const DEAL_SORTS: DealSort[] = ["size", "date", "company"];
/** Default direction per sort key: names ascending, numbers and dates descending (as in the lib). */
const ascByDefault = (s: string) => s === "name" || s === "company";

function download(name: string, text: string) {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * Virtualised table: a real <table> inside a focusable scroll container. Only the rows in
 * view are in the DOM; spacer rows keep the scroll height, and aria-rowcount/aria-rowindex
 * tell assistive tech the full size.
 */
function VirtualTable<T, S extends string>({
  rows,
  cols,
  rowKey,
  caption,
  sort,
  ascending,
  onSort,
}: {
  rows: T[];
  cols: Col<T, S>[];
  rowKey: (r: T) => string;
  caption: string;
  sort: S;
  ascending: boolean;
  onSort: (s: S) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => ref.current, estimateSize: () => 41, overscan: 12 });
  const items = v.getVirtualItems();
  const top = items.length ? items[0].start : 0;
  const bottom = items.length ? v.getTotalSize() - items[items.length - 1].end : 0;
  return (
    <TableScroll label={caption} tall scrollRef={ref}>
      <table className={`${t.table} ${t.sticky}`} aria-rowcount={rows.length + 1}>
        <caption>{caption}</caption>
        <thead>
          <tr aria-rowindex={1}>
            {cols.map((c) => {
              const active = c.sort !== undefined && c.sort === sort;
              return (
                <th key={c.id} scope="col" className={c.numeric ? t.n : undefined} aria-sort={active ? (ascending ? "ascending" : "descending") : c.sort ? "none" : undefined}>
                  {c.sort ? (
                    <button type="button" className={t.sortButton} onClick={() => onSort(c.sort!)}>
                      {c.header}
                      <span aria-hidden="true">{active ? (ascending ? "↑" : "↓") : "↕"}</span>
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {top > 0 && (
            <tr className={t.spacer} aria-hidden="true">
              <td colSpan={cols.length} style={{ height: top }} />
            </tr>
          )}
          {items.map((it) => {
            const r = rows[it.index];
            return (
              <tr key={rowKey(r)} data-index={it.index} ref={v.measureElement} aria-rowindex={it.index + 2}>
                {cols.map((c, i) =>
                  i === 0 ? (
                    <th key={c.id} scope="row" className={t.wrap}>
                      {c.cell(r)}
                    </th>
                  ) : (
                    <td key={c.id} className={c.numeric ? t.n : c.wrap ? t.wrap : c.nowrap ? t.nowrap : undefined}>
                      {c.cell(r)}
                    </td>
                  ),
                )}
              </tr>
            );
          })}
          {bottom > 0 && (
            <tr className={t.spacer} aria-hidden="true">
              <td colSpan={cols.length} style={{ height: bottom }} />
            </tr>
          )}
        </tbody>
      </table>
    </TableScroll>
  );
}

function companyCols(ds: Dataset, state: GlobalState): Col<CompanySummary, CompanySort>[] {
  const floor = capText(ds.meta.dealFloor);
  return [
    { id: "name", header: "Company", sort: "name", cell: (c) => <Link href={scopeHref(ds, c.scope, state)}>{c.name}</Link> },
    { id: "cap", header: `Raised in ${floor}+ rounds`, sort: "cap", numeric: true, cell: (c) => cap(c.cap) },
    { id: "rounds", header: "Rounds", sort: "rounds", numeric: true, cell: (c) => count(c.rounds) },
    { id: "latest", header: "Latest round", sort: "latest", cell: (c) => `${dayLabel(c.lastDate)}, ${sizeText(c.latest.deal)}` },
    { id: "leaf", header: "Leaf", wrap: true, cell: (c) => c.leafName },
    { id: "hq", header: "HQ", wrap: true, cell: (c) => c.hq ?? "Not known" },
  ];
}

function dealCols(ds: Dataset, state: GlobalState): Col<DealView, DealSort>[] {
  return [
    {
      id: "company",
      header: "Company",
      sort: "company",
      cell: (v) => (
        <>
          <Link href={scopeHref(ds, v.companyScope, state, v.anchor)}>{v.deal.company}</Link>
          {v.excludedByLens ? <span className={t.flag}> (excluded by the lens)</span> : null}
        </>
      ),
    },
    { id: "date", header: "Date", sort: "date", nowrap: true, cell: (v) => dayLabel(v.deal.date) },
    { id: "size", header: "Size", sort: "size", numeric: true, cell: (v) => sizeText(v.deal) },
    { id: "stage", header: "Stage and series", cell: (v) => `${v.stageName}${v.deal.series ? `, ${v.deal.series}` : ""}` },
    { id: "leaf", header: "Leaf", wrap: true, cell: (v) => v.leafName },
    { id: "leads", header: "Lead investors", wrap: true, cell: (v) => v.deal.leads ?? "Not disclosed" },
    { id: "hq", header: "HQ", wrap: true, cell: (v) => v.hq ?? "Not known" },
  ];
}

/** /companies: searchable, sortable, virtualised list of companies or deals of $100M+, with CSV export. */
export function CompaniesView() {
  const d = useData();
  const ds = d.status === "ready" ? d.ds : null;
  const url = useGlobalState(ds);
  const list: ListKind = url.params.get(K.list) === "deals" ? "deals" : "companies";
  const [query, setQuery] = useState(() => url.params.get(K.q) ?? "");
  const q = useDeferredValue(query);
  const searchId = useId();
  const sortRaw = url.params.get(K.sort) ?? "";
  const dirRaw = url.params.get(K.dir);
  const cSort: CompanySort = (COMPANY_SORTS as string[]).includes(sortRaw) ? (sortRaw as CompanySort) : "cap";
  const dSort: DealSort = (DEAL_SORTS as string[]).includes(sortRaw) ? (sortRaw as DealSort) : "size";
  const sort = list === "companies" ? cSort : dSort;
  const ascending = dirRaw === "asc" ? true : dirRaw === "desc" ? false : ascByDefault(sort);

  const result = useMemo(() => {
    if (!ds || !url.state) return null;
    return list === "companies"
      ? { kind: "companies" as const, r: companiesIn(ds, ALL, url.state, { query: q, sort: cSort, ascending }) }
      : { kind: "deals" as const, r: dealsIn(ds, ALL, url.state, { query: q, sort: dSort, ascending }) };
  }, [ds, url.state, list, q, cSort, dSort, ascending]);

  if (!ds || !url.state || !result) return <Pending title="Companies and deals" />;
  const state = url.state;
  const floor = capText(ds.meta.dealFloor);
  const onSort = (s: string) => {
    const dir = s === sort ? (ascending ? "desc" : "asc") : null;
    url.update({}, { [K.sort]: s, [K.dir]: dir });
  };
  const onSearch = (v: string) => {
    setQuery(v);
    url.update({}, { [K.q]: v || null }, { replace: true });
  };
  const exportCsv = () => {
    if (result.r.status !== "ok") return;
    if (result.kind === "companies") download(`companies-${ds.meta.runId}.csv`, companiesCsv(result.r.items, ds.meta.dealFloor));
    else download(`deals-${ds.meta.runId}.csv`, dealsCsv(result.r.items as DealView[]));
  };
  const noun = list === "companies" ? "companies" : "deals";

  return (
    <div className={p.grid}>
      <div className={p.pageHead}>
        <h1>Companies and deals</h1>
        <p className={p.kicker}>
          Companies and rounds of {floor} or more, from the deal rows. Period and filters apply; the industry tree is in Explore.
        </p>
      </div>
      <Controls ds={ds} url={url} show={{ period: true, filters: true, exclude: true }} />
      <section className={p.panel} aria-labelledby="list-heading">
        <div className={p.panelHead}>
          <h2 id="list-heading">{list === "companies" ? "Companies" : "Deals"}</h2>
          <nav aria-label="List" className={p.tabs}>
            <Link href={url.patchHref({}, { [K.list]: null, [K.sort]: null, [K.dir]: null })} aria-current={list === "companies" ? "page" : undefined} scroll={false}>
              Companies
            </Link>
            <Link href={url.patchHref({}, { [K.list]: "deals", [K.sort]: null, [K.dir]: null })} aria-current={list === "deals" ? "page" : undefined} scroll={false}>
              Deals
            </Link>
          </nav>
        </div>
        <div className={p.toolbar}>
          <div className={p.field}>
            <label htmlFor={searchId}>Search company names and investors</label>
            <input id={searchId} type="search" value={query} onChange={(e) => onSearch(e.target.value)} autoComplete="off" />
          </div>
          {result.r.status === "ok" && (
            <button type="button" className={p.button} onClick={exportCsv}>
              Download these {count(result.r.count)} {noun} as CSV
            </button>
          )}
        </div>
        {result.r.status !== "ok" ? (
          <UnavailableNote reason={result.r.reason} />
        ) : (
          <>
            <p className={p.status} role="status" data-row-count={result.r.count}>
              {count(result.r.count)} {noun}
              {q ? ` match "${q}"` : ""}.
            </p>
            <CoverageTag coverage={result.r.coverage} />
            <p className={p.coverage}>
              All matching rows before search: {capText(result.r.total.cap)} across {dealsText(result.r.total.n)}.
              {state.exclude !== null ? " Deals marked as excluded by the lens are listed but left out of totals elsewhere." : ""}
            </p>
            {result.r.count > 0 ? (
              result.kind === "companies" ? (
                <VirtualTable
                  rows={result.r.items}
                  cols={companyCols(ds, state)}
                  rowKey={(c) => c.companyId}
                  caption={`Companies with rounds of ${floor} or more`}
                  sort={cSort}
                  ascending={ascending}
                  onSort={onSort}
                />
              ) : (
                <VirtualTable
                  rows={result.r.items as DealView[]}
                  cols={dealCols(ds, state)}
                  rowKey={(v) => v.deal.id}
                  caption={`Deals of ${floor} or more`}
                  sort={dSort}
                  ascending={ascending}
                  onSort={onSort}
                />
              )
            ) : (
              <p className={p.status}>Nothing matches. Clear the search or widen the period and filters.</p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
