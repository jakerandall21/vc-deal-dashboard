import { useState } from "react";
import { fmtCap, fmtN } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import { rowScope, totalRows } from "@/lib/ledger";
import { bySize, lenses } from "@/lib/surface";
import { segments } from "@/lib/classification";
import type { Deal } from "@/lib/types";
import { Icon, Picker, RowStatus, download, share, type Props } from "../Atlas";
import { Company, Mark } from "./Company";

function rows({ l, st }: Props) {
  return rowScope(l.rows, st.theme, st.segment).sort(bySize);
}
function exportRows(ds: Deal[], { data: { meta }, st }: Props, offset: number) {
  download(
    [
      [
        "Rank",
        "Company",
        "Deal date",
        "Deal size ($M)",
        "Size estimated",
        "Deal type",
        "Series",
        "Post-money ($M)",
        "Lead investors",
        "Leaf",
        "HQ country",
        "PitchBook deal ID",
        "Run",
        "Round selection",
      ],
      ...ds.map((d, i) => [
        offset + i + 1,
        d.company,
        d.date,
        d.size,
        d.est ? "yes" : "",
        d.type,
        d.series,
        d.post,
        d.leads,
        meta.leaves[d.leaf].name,
        d.country,
        d.id,
        meta.runId,
        lenses[st.lens],
      ]),
    ],
    "top-deals-" + meta.runId,
  );
}
function Rounds({ items, props, offset = 0 }: { items: Deal[]; props: Props; offset?: number }) {
  const {
    data: { meta },
    set,
    st,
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
        return (
          <button
            className="dealrow"
            key={d.id}
            title={d.company}
            onClick={() => set(st.view === "deals" ? { deal: d.id } : { v: "deals", deal: d.id, origin: st.view })}
          >
            <span>{offset + i + 1}</span>
            <span>
              <Mark deal={d} />
              <b>{d.company}</b>
            </span>
            <span>{meta.branches.find((b) => b.id === leaf.branch)?.name}</span>
            <span>{d.stage === null ? d.type : meta.stages[d.stage].name}</span>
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
        <h2>Largest rounds</h2>
        {ds.length > 0 && (
          <button className="txt" onClick={() => set({ v: "deals" })}>
            All {fmtN(ds.length)} rounds <Icon name="arrow" />
          </button>
        )}
      </div>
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
  const { data, l, set, st } = props,
    { meta } = data;
  const [search, setSearch] = useState("");
  const all = rows(props),
    total = totalRows(all);
  const needle = search.trim().toLowerCase();
  const matches = needle
    ? all.filter((d) => [d.company, d.leads, d.investors].some((v) => v?.toLowerCase().includes(needle)))
    : all.slice();
  if (st.sort === "latest") matches.sort((a, b) => b.date.localeCompare(a.date) || bySize(a, b));
  if (st.sort === "company") matches.sort((a, b) => a.company.localeCompare(b.company));
  const leaf = meta.leaves.find((x) => x.id === st.f.leaf);
  const branch = meta.branches.find((x) => x.id === st.f.branch);
  const segment = segments.find((x) => x.id === st.segment);
  const page = Math.min(st.page, Math.max(1, Math.ceil(matches.length / st.topN)));
  const offset = (page - 1) * st.topN,
    visible = matches.slice(offset, offset + st.topN);
  const fraction = share(total.cap, l.cur.total.cap);
  const ready = !!data.deals && !l.below;
  const selected = all.find((d) => d.id === st.deal);
  if (st.deal && ready)
    return selected ? (
      <Company key={selected.id} props={props} deal={selected} list={matches} all={all} />
    ) : (
      <>
        <p role="alert">This deal is outside the selected scope.</p>
        <button onClick={() => set({ deal: null })}>Back to deals</button>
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
              <button onClick={() => set({ v: "industries" })}>{leaf.name}</button>
            </>
          )}
        </div>
      )}
      <div className="dintro">
        <div>
          <h1>{segment?.name ?? leaf?.name ?? "Deals"}</h1>
          {ready ? (
            <div className="summary">
              <b>
                {fmtN(total.n)} {total.n === 1 ? "round" : "rounds"}
              </b>{" "}
              · {fmtCap(meta.dealFloor)}+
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
        {ready && (
          <div className="meter">
            <div>
              <b>{fmtCap(total.cap)}</b>
              <span>
                {!l.issues.length && l.cur.total.cap > 0 ? fraction + " of " : "Selected · "}
                {fmtCap(l.cur.total.cap)}
              </span>
            </div>
            {!l.issues.length && !!l.cur.total.cap && (
              <div className="track">
                <i style={{ width: (100 * total.cap) / l.cur.total.cap + "%" }} />
              </div>
            )}
            <small>Share of selected capital</small>
          </div>
        )}
      </div>
      {ready && (
        <>
          <div className="dtools">
            <label>
              <Icon name="search" />
              <input
                type="search"
                aria-label="Search company or investor"
                placeholder="Search company or investor"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (st.page !== 1) set({ page: null }, true);
                }}
              />
            </label>
            <div>
              <Picker
                label="Sort deals"
                value={st.sort}
                choices={{ size: "Largest first", latest: "Latest first", company: "Company A–Z" }}
                onChange={(sort) => set({ sort })}
              />
              <button
                disabled={!visible.length}
                className="download"
                title="Export visible rows"
                aria-label="Export visible rows"
                onClick={() => exportRows(visible, props, offset)}
              >
                <Icon name="export" />
              </button>
            </div>
          </div>
          {needle && (
            <p role="status">
              {fmtN(matches.length)} matches · {fmtCap(totalRows(matches).cap)} of {fmtCap(total.cap)} listed
            </p>
          )}
          {visible.length ? (
            <Rounds props={props} offset={offset} items={visible} />
          ) : (
            <p>No matching rounds. {search && <button onClick={() => setSearch("")}>Clear search</button>}</p>
          )}
          <div className="row pager">
            <span>
              {matches.length ? fmtN(offset + 1) + "–" + fmtN(offset + visible.length) + " of " : ""}
              {fmtN(matches.length)} rounds
            </span>
            <Picker
              label="Rows per page"
              value={String(st.topN)}
              choices={Object.fromEntries([10, 25, 50, 100].map((n) => [n, n + " rows"]))}
              onChange={(n) => set({ n })}
            />
            <div>
              <button disabled={page === 1} onClick={() => set({ page: page - 1 })}>
                <Icon name="left" />
                Previous
              </button>
              <button disabled={offset + visible.length >= matches.length} onClick={() => set({ page: page + 1 })}>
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
