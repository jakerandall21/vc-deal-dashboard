import { investorHistory } from "@/lib/signals";
import { companyKey, participants } from "@/lib/research";
import { InvestorControls, Investors, CompanyDesk, useInvestorSelection } from "./People";
import { useEffect, useRef, useState } from "react";
import { fmtCap, fmtN } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import { rowScope, totalRows } from "@/lib/ledger";
import { bySize, lensLabels } from "@/lib/surface";
import { segments, themes } from "@/lib/classification";
import type { Deal } from "@/lib/types";
import { Icon, Picker, RowStatus, download, share, type Props } from "../Atlas";
import { scoped } from "./util";
import { Company, Mark } from "./Company";
import interior from "./Interior.module.css";

function rows({ l, st }: Props) {
  return rowScope(l.rows, st.theme, st.segment).sort(bySize);
}
const order = { size: "Largest First", latest: "Latest First", company: "Company A–Z" };
function exportRows(ds: Deal[], p: Props, offset: number, search: string, matches: number) {
  const {
    data: { meta },
    st,
  } = p;
  download(
    scoped(
      [
        [
          "Display Position",
          "Sort",
          "Search",
          "Matching Rounds",
          "Exported Rounds",
          "Company",
          "PitchBook Company ID",
          "Deal Date",
          "Deal Size ($M)",
          "Size Estimated",
          "Deal Type",
          "Series",
          "Post-money ($M)",
          "Lead Investors",
          "Reported Participants",
          "Leaf",
          "HQ Country",
          "PitchBook Deal ID",
          "Run",
          "Round Selection",
        ],
        ...ds.map((d, i) => [
          offset + i + 1,
          order[st.sort as keyof typeof order],
          search.trim(),
          matches,
          ds.length,
          d.company,
          d.companyId,
          d.date,
          d.size,
          d.est ? "yes" : "",
          d.type,
          d.series,
          d.post,
          d.leads,
          participants(d).join(" | "),
          meta.leaves[d.leaf].name,
          d.country,
          d.id,
          meta.runId,
          lensLabels[st.lens],
        ]),
      ],
      p,
    ),
    "visible-rounds-" + meta.runId,
  );
}
function matchText(value: string, needle: string) {
  const start = needle ? value.toLowerCase().indexOf(needle) : -1;
  if (start < 0) return value;
  const end = start + needle.length;
  return (
    <>
      {value.slice(0, start)}
      <mark>{value.slice(start, end)}</mark>
      {value.slice(end)}
    </>
  );
}

function Rounds({
  items,
  props,
  offset = 0,
  needle = "",
  quick = true,
}: {
  items: Deal[];
  props: Props;
  offset?: number;
  needle?: string;
  quick?: boolean;
}) {
  const {
    data: { meta },
    set,
  } = props;
  return (
    <div className="drows">
      <div className="dealrow captions">
        <span>#</span>
        <span>Company</span>
        <span>Industry</span>
        <span>Stage</span>
        <span>HQ</span>
        <span>Date</span>
        <span>Size</span>
        <span />
      </div>
      {items.map((d, i) => {
        const leaf = meta.leaves[d.leaf];
        const investor =
          needle && !d.company.toLowerCase().includes(needle)
            ? participants(d).find((s) => s.toLowerCase().includes(needle))
            : null;
        const start = Math.max(0, (investor?.toLowerCase().indexOf(needle) ?? 0) - 18);
        const end = start + needle.length + 40;
        return (
          <button
            className="dealrow"
            key={d.id}
            data-deal={d.id}
            title={d.company}
            onClick={() =>
              quick ? props.inspect({ kind: "company", id: companyKey(d) }) : set({ deal: d.id })
            }
          >
            <span>{offset + i + 1}</span>
            <span>
              <Mark deal={d} />
              <b>
                {matchText(d.company, needle)}
                {investor && (
                  <small>
                    Investor · {start > 0 ? "…" : ""}
                    {matchText(investor.slice(start, end), needle)}
                    {end < investor.length ? "…" : ""}
                  </small>
                )}
              </b>
            </span>
            <span>{meta.branches.find((b) => b.id === leaf.branch)?.name}</span>
            <span>{d.stage === null ? "Unmapped" : meta.stages[d.stage].name}</span>
            <span>{d.city || d.country || meta.geos[d.geo].name}</span>
            <span>{monthLabel(meta.months[d.m])}</span>
            <strong>
              {fmtCap(d.size)}
              {d.est && <small>Estimated</small>}
            </strong>
            <Icon name="right" />
          </button>
        );
      })}
    </div>
  );
}
export function DealPreview(props: Props) {
  const { data, l, set } = props;
  const ds = rows(props);
  return (
    <section className="section deals short">
      <div className="row">
        <h2>Largest Rounds</h2>
        {ds.length > 0 && (
          <button className="txt" onClick={() => set({ v: "deals" })}>
            All {fmtN(ds.length)} Rounds <Icon name="arrow" />
          </button>
        )}
      </div>
      {!l.below && (
        <p className="small">
          $100M+ records
          {props.st.theme ? " · " + themes.find((t) => t.id === props.st.theme)?.name + " only" : ""} ·
          Selected market
        </p>
      )}
      <RowStatus data={data} l={l} />
      {!!ds.length ? (
        <Rounds items={ds.slice(0, 3)} props={props} />
      ) : (
        data.deals && !l.below && <p>No matching rounds of {fmtCap(data.meta.dealFloor)} or more.</p>
      )}
    </section>
  );
}
export function Deals(props: Props) {
  // A desk change clears the URL search. Reset the corresponding local input too.
  return <Desk key={props.st.desk} {...props} />;
}
function Desk(props: Props) {
  const { data, l, set, st } = props,
    { meta } = data;
  const [search, type] = useState(st.find);
  const setSearch = (find: string) => {
    type(find);
    set({ find, page: null }, true);
  };
  const investors = useInvestorSelection();
  const quick = st.quick,
    peek = (v: boolean) => set({ quick: v ? 1 : null }, true);
  const lastDeal = useRef<string | null>(null);
  useEffect(() => {
    if (st.deal) lastDeal.current = st.deal;
    else if (lastDeal.current) {
      const row = document.querySelector<HTMLButtonElement>(
        '[data-deal="' + CSS.escape(lastDeal.current) + '"]',
      );
      if (row) {
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: "center" });
      }
      lastDeal.current = null;
    }
  }, [st.deal]);
  const all = rows(props),
    total = totalRows(all);
  const needle = search.trim().toLowerCase();
  const matches = needle
    ? all.filter(
        (d) =>
          d.company.toLowerCase().includes(needle) ||
          participants(d).some((v) => v.toLowerCase().includes(needle)),
      )
    : all.slice();
  if (st.sort === "latest") matches.sort((a, b) => b.date.localeCompare(a.date) || bySize(a, b));
  if (st.sort === "company") matches.sort((a, b) => a.company.localeCompare(b.company));
  const leaf = meta.leaves.find((x) => x.id === st.f.leaf);
  const branch = meta.branches.find((x) => x.id === st.f.branch);
  const segment = segments.find((x) => x.id === st.segment);
  const page = Math.min(st.page, Math.max(1, Math.ceil(matches.length / st.topN)));
  const offset = (page - 1) * st.topN,
    visible = matches.slice(offset, offset + st.topN);
  const ranking = st.desk === "investors";
  const theme = themes.find((t) => t.id === st.theme);
  const shareKnown = !props.blocked && l.cur.total.cap > 0;
  const ready = !!data.deals && !l.below;
  const portfolio =
    st.desk === "investors" && st.investor ? investorHistory(all, st.investor, st.role === "leads") : null;
  const selected = (portfolio ?? all).find((d) => d.id === st.deal);
  if (st.deal && ready)
    return selected ? (
      <Company
        key={selected.id}
        props={props}
        deal={selected}
        list={portfolio ?? (st.desk === "rounds" ? matches : all)}
        all={portfolio ?? all}
      />
    ) : (
      <>
        <p role="alert">This deal is outside the selected scope.</p>
        <button onClick={() => set({ deal: null })}>
          {ranking ? "Back to Investors" : "Back to Companies"}
        </button>
      </>
    );
  return (
    <>
      {branch && (
        <div className="trail">
          <button onClick={() => set({ v: "industries", b: null, l: null })}>Industries</button>
          <Icon name="right" />
          <button onClick={() => set({ v: "industries", b: branch.id, l: null })}>{branch.name}</button>
          {leaf && (
            <>
              <Icon name="right" />
              <button onClick={() => set({ v: "industries", theme: st.backTheme ?? st.theme })}>
                {leaf.name}
              </button>
            </>
          )}
        </div>
      )}
      <div className={`dintro ${interior.intro}`} data-chart="Recorded Round Coverage">
        <div className={interior.heading}>
          <h1>{ranking ? "Investors" : "Companies"}</h1>
          {ready &&
            (ranking ? (
              !props.blocked && <InvestorControls p={props} />
            ) : (
              <div className="tabs miniTabs" data-no-export role="group" aria-label="Company View">
                {Object.entries({ rounds: "Rounds", compare: "Compare", watch: "Watchlist" }).map(
                  ([id, title]) => (
                    <button
                      key={id}
                      aria-pressed={st.desk === id}
                      onClick={() => set({ desk: id === "rounds" ? null : id })}
                    >
                      {title}
                    </button>
                  ),
                )}
              </div>
            ))}
        </div>
        {ready ? (
          <div className={interior.coverage}>
            {segment && <span>{segment.name} · </span>}
            {theme && <span>{theme.name} · </span>}
            <b>
              {fmtN(total.n)} {total.n === 1 ? "round" : "rounds"}
            </b>{" "}
            of {fmtCap(meta.dealFloor)}+ ·{" "}
            <button
              className="metricTap"
              title="Explain Recorded Capital"
              onClick={() => props.explain("rows")}
            >
              {fmtCap(total.cap)}
            </button>
            {shareKnown && (
              <>
                {" "}
                · {share(total.cap, l.cur.total.cap)} of {fmtCap(l.cur.total.cap)} selected capital
              </>
            )}
          </div>
        ) : (
          <>
            <RowStatus data={data} l={l} />
            <p>
              Selected · {fmtCap(l.cur.total.cap)} · {fmtN(l.cur.total.n)} deals
            </p>
          </>
        )}
      </div>
      {ready &&
        st.desk !== "rounds" &&
        (props.blocked ? (
          <p>Review reconciliation in Methods.</p>
        ) : st.desk === "investors" ? (
          <Investors p={props} all={all} selection={investors} />
        ) : (
          <CompanyDesk p={props} all={all} />
        ))}
      {ready && st.desk === "rounds" && (
        <>
          <div className={`dtools ${interior.search}`}>
            <label>
              <Icon name="search" />
              <input
                type="search"
                aria-label="Search Company or Investor"
                placeholder="Search Company or Investor"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                }}
              />
            </label>
            <div>
              <button className="txt" aria-pressed={quick} onClick={() => peek(!quick)}>
                Quick View{quick ? " ✓" : ""}
              </button>
              <Picker label="Sort Deals" value={st.sort} choices={order} onChange={(sort) => set({ sort })} />
              <button
                disabled={!visible.length}
                className="download"
                title="Export Visible Rows"
                aria-label="Export Visible Rows"
                onClick={() => exportRows(visible, props, offset, search, matches.length)}
              >
                <Icon name="export" />
              </button>
            </div>
          </div>
          {needle && (
            <p role="status">
              {fmtN(matches.length)} {matches.length === 1 ? "match" : "matches"} ·{" "}
              {fmtCap(totalRows(matches).cap)} of {fmtCap(total.cap)} recorded
            </p>
          )}
          {visible.length ? (
            <Rounds props={props} offset={offset} items={visible} needle={needle} quick={quick} />
          ) : (
            <p>
              No matching rounds.{" "}
              {search && (
                <button className="txt" onClick={() => setSearch("")}>
                  Clear Search
                </button>
              )}
            </p>
          )}
          <div className="row pager">
            <span>
              {matches.length ? fmtN(offset + 1) + "–" + fmtN(offset + visible.length) + " of " : ""}
              {fmtN(matches.length)} {matches.length === 1 ? "round" : "rounds"}
            </span>
            <Picker
              label="Rows Per Page"
              value={String(st.topN)}
              choices={Object.fromEntries([10, 25, 50, 100].map((n) => [n, n + " Rows"]))}
              onChange={(n) => set({ n })}
            />
            <div>
              <button disabled={page === 1} onClick={() => set({ page: page - 1 })}>
                <Icon name="left" />
                Previous
              </button>
              <button
                disabled={offset + visible.length >= matches.length}
                onClick={() => set({ page: page + 1 })}
              >
                Next
                <Icon name="arrow" />
              </button>
            </div>
          </div>
          <p className="small">
            Industry, HQ and description reflect current company attributes. Estimated sizes are marked.
          </p>
        </>
      )}
    </>
  );
}
