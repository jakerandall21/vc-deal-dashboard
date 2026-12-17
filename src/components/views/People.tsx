import { useEffect, useRef, useMemo, useState } from "react";
import { investorHistory } from "@/lib/signals";
import { InvestorReport } from "./InvestorReport";
import { companies, companyKey, investorIndex, participants, parties } from "@/lib/research";
import { prior as previousPeriod, rowScope, totalRows } from "@/lib/ledger";
import { fmtCap, fmtN, fmtDate } from "@/lib/format";
import type { Deal } from "@/lib/types";
import { rangeText, scoped } from "./util";
import { Icon, Picker, download, share, type Props } from "../Atlas";
import { Watch, useLibrary } from "../Library";
import { useTeam } from "../useTeam";
import w from "../Workspaces.module.css";
import s from "./Research.module.css";
import interior from "./Interior.module.css";

type Inputs = { p: Props; all: Deal[] };
export function useInvestorSelection() {
  const [q, search] = useState(""),
    [limit, more] = useState(15);
  return { q, search, limit, more };
}
export function InvestorControls({ p }: { p: Props }) {
  const { role: by, investor: selected, fresh } = p.st;
  return (
    <div className={s.tools} data-no-export>
      {p.previous && !p.st.pool && (
        <button
          className={s.watch}
          aria-pressed={fresh}
          onClick={() => p.set({ fresh: fresh ? null : 1, investor: null })}
        >
          New vs Prior
        </button>
      )}
      <Picker
        label="Investor Role"
        choices={{ leads: "Lead Investors", rounds: "All Participants" }}
        value={by}
        onChange={(v) => p.set({ role: v, investor: selected })}
      />
    </div>
  );
}

export function Investors({
  p,
  all,
  selection,
}: Inputs & { selection: ReturnType<typeof useInvestorSelection> }) {
  const { previous, st } = p;
  const { q, search, limit, more } = selection;
  const { role: by, investor: selected, fresh } = st;
  const profile = useRef<HTMLDivElement>(null);
  const ranking = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  useEffect(() => {
    const mobile = window.matchMedia("(max-width:780px)").matches;
    if (mobile && selected && !document.activeElement?.hasAttribute("data-deal")) {
      profile.current?.focus({ preventScroll: true });
      profile.current?.scrollIntoView({ block: "start" });
    } else if (!selected && last.current) {
      const trigger = ranking.current?.querySelector<HTMLButtonElement>(
        '[data-name="' + CSS.escape(last.current) + '"]',
      );
      (trigger ?? ranking.current?.querySelector("input"))?.focus();
    }
    last.current = selected;
  }, [selected]);
  const index = useMemo(() => investorIndex(all), [all]);
  const old = useMemo(
    () => (previous && !st.pool ? investorIndex(rowScope(previous.rows, st.theme, st.segment)) : null),
    [previous, st],
  );
  const comparison = previousPeriod(st.f);
  if (fresh && !comparison)
    return (
      <p role="status">
        New vs Prior requires an earlier comparison period.{" "}
        <button className="txt" onClick={() => p.set({ fresh: null })}>
          Show All Names
        </button>
      </p>
    );
  const leads = by === "leads";
  const records = (entry: ReturnType<typeof investorIndex> extends Map<string, infer T> ? T : never) =>
    leads ? entry.leads : entry.rounds;
  const previousRows = (name: string) => (old?.has(name) ? records(old.get(name)!) : []);
  const prior = (name: string) => previousRows(name).length;
  const eligible = [...index.values()]
    .filter((x) => records(x).length && (!fresh || !prior(x.name)))
    .sort((a, b) => records(b).length - records(a).length || a.name.localeCompare(b.name));
  const list = eligible.filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase()));
  const current = selected ? eligible.find((x) => x.name === selected) : list[0];
  const shown = list.slice(0, limit);
  const rows = current ? investorHistory(all, current.name, leads) : [];
  const go = (name: string) => p.set({ investor: name, role: by });
  const named = all.filter((d) => (leads ? parties(d.leads).length : participants(d).length)).length;
  const max = eligible[0] ? records(eligible[0]).length : 1;
  return (
    <section className={`${s.section} ${interior.ranking}`}>
      <p>
        {leads ? "Lead names" : "Investor names"} recorded for {fmtN(named)} of {fmtN(all.length)} rounds
        {all.length > 0 && ` (${share(named, all.length)})`}. Each round counts once per name.
        {comparison && (
          <span className={interior.period}>
            {fresh ? `Only ${leads ? "lead" : "participant"} names absent in ` : "Prior · "}
            {rangeText(p.data.meta, comparison)}
            {fresh && ". Earlier activity is possible."}
          </span>
        )}
      </p>
      <div className={s.investors} data-focused={selected ? "yes" : "no"}>
        <div ref={ranking}>
          <input
            type="search"
            aria-label="Find Investor"
            placeholder="Find Investor"
            value={q}
            onChange={(e) => {
              search(e.target.value);
              more(15);
            }}
          />
          <div
            className={s.ranking}
            data-chart={leads ? "Lead Investor Ranking" : "Participant Ranking"}
            data-scope={[
              q.trim() ? "Search · " + q.trim() : "",
              fmtN(shown.length) + " of " + fmtN(list.length) + " Investors",
            ]
              .filter(Boolean)
              .join(" / ")}
          >
            <div className={s.line}>
              <small>Reported Name</small>
              <small>Prior</small>
              <small>{leads ? "Led" : "Rounds"}</small>
            </div>
            {shown.map((x) => (
              <button
                className={s.line}
                key={x.name}
                data-name={x.name}
                onClick={() => go(x.name)}
                aria-pressed={current === x}
              >
                <span>
                  {x.name}
                  <i className={s.weight} style={{ width: (100 * records(x).length) / max + "%" }} />
                </span>
                <small>{old ? fmtN(prior(x.name)) : "—"}</small>
                <b>{fmtN(records(x).length)}</b>
              </button>
            ))}
          </div>
          {shown.length > 0 && (
            <button
              className="txt"
              onClick={() =>
                download(
                  scoped(
                    [
                      [
                        "Display Position",
                        "Rank Before Search",
                        "Investor",
                        "Prior",
                        "Prior Deal IDs",
                        leads ? "Lead Rounds" : "Participant Rounds",
                        "Deal IDs",
                        "Search",
                        "Displayed",
                        "Matching Investors",
                        "Run",
                      ],
                      ...shown.map((x, i) => [
                        i + 1,
                        eligible.indexOf(x) + 1,
                        x.name,
                        old ? prior(x.name) : null,
                        previousRows(x.name)
                          .map((d) => d.id)
                          .join(" | "),
                        records(x).length,
                        records(x)
                          .map((d) => d.id)
                          .join(" | "),
                        q.trim(),
                        shown.length,
                        list.length,
                        p.data.meta.runId,
                      ]),
                    ],
                    p,
                  ),
                  "investor-ranking",
                )
              }
            >
              Export Ranking <Icon name="export" />
            </button>
          )}
          {!list.length && <p>No matching investors.</p>}
          {limit < list.length && (
            <button className="txt" onClick={() => more(limit + 15)}>
              Show More
            </button>
          )}
        </div>
        <div className={s.profile} ref={profile} tabIndex={-1}>
          {selected && (
            <button className={"txt " + s.backRank} onClick={() => p.set({ investor: null })}>
              <Icon name="left" /> Back to Ranking
            </button>
          )}
          {current ? (
            <>
              {!shown.includes(current) && <small>Selected Investor · Outside the Visible Ranking</small>}
              <InvestorReport
                key={JSON.stringify([current.name, by, st.lens])}
                p={p}
                name={current.name}
                rows={rows}
                all={all}
                prior={old ? previousRows(current.name) : null}
                leads={leads}
                index={index}
                go={(name) => p.set({ investor: name, fresh: null })}
              />
              <h3>Transaction History</h3>
              <Transactions p={p} rows={rows} investor={current.name} />
            </>
          ) : (
            <p role="status">
              {selected
                ? selected + " has no qualifying rounds in this ranking."
                : q.trim()
                  ? "Clear the search to see all investors."
                  : "No investors in this selection."}
            </p>
          )}
        </div>
      </div>
      <p>Rankings use reported names. Spelling variants count separately and source lists may omit names.</p>
    </section>
  );
}

function Transactions({ rows, p, investor }: { rows: Deal[]; p: Props; investor: string }) {
  const line = (d: Deal) => (
    <button key={d.id} data-deal={d.id} className={s.line} onClick={() => p.set({ deal: d.id, investor })}>
      <span>{d.company}</span>
      <small>{fmtDate(d.date)}</small>
      <b>
        {d.est ? "Est. " : ""}
        {fmtCap(d.size)}
      </b>
      <Icon name="right" />
    </button>
  );
  const rest = rows.slice(5);
  return (
    <>
      {rows.slice(0, 5).map(line)}
      {rest.length > 0 && (
        <details className={interior.transactions}>
          <summary>
            {fmtN(rest.length)} More {rest.length === 1 ? "Round" : "Rounds"}
          </summary>
          {rest.map(line)}
        </details>
      )}
    </>
  );
}

export function CompanyDesk({ p, all }: Inputs) {
  const { st, set, data } = p;
  const watch = st.desk === "watch";
  const { watched, update, error } = useLibrary(p);
  const [q, search] = useState("");
  const choices = useMemo(() => companies(all), [all]),
    byID = new Map(choices.map((x) => [x.id, x]));
  const team = useTeam(watch);
  const shared = watch && !!st.space;
  const space = team.data?.spaces.find((x) => x.id === st.space && !x.archived);
  const ids = shared ? (space?.watched ?? []) : watch ? [...new Set(watched)] : st.peers;
  const selected = ids.flatMap((id) => byID.get(id) ?? []);
  const selectedTotal = totalRows(selected.flatMap((c) => c.rounds));
  const unavailable = ids.filter((id) => !byID.has(id));
  const results = choices.filter(
    (c) =>
      !ids.includes(c.id) && c.rounds.some((d) => d.company.toLowerCase().includes(q.toLowerCase().trim())),
  );
  async function change(keys: string[]) {
    if (shared) {
      if (!space) return false;
      const add = keys.find((k) => !ids.includes(k));
      const remove = ids.find((k) => !keys.includes(k));
      if (!add && !remove) return false;
      return !!(await team.edit(
        { space: space.id, type: add ? "watch" : "unwatch", key: (add ?? remove)! },
        add ? "Added to the team watchlist." : "Removed from the team watchlist.",
      ));
    }
    if (watch) return update({ watched: keys });
    set({ peers: keys.length ? JSON.stringify(keys) : null }, true);
    return true;
  }
  const history = useMemo(() => companies(data.history ?? data.deals ?? []), [data]);
  const full = new Map(history.map((c) => [c.id, c]));
  const group = watch ? [] : selected.map((c) => full.get(c.id)!);
  const max = Math.max(1, ...group.flatMap((c) => c.rounds.map((d) => d.size)));
  const overlap = [...new Set(group.flatMap((c) => c.investors))]
    .map((name) => ({ name, owners: group.filter((c) => c.investors.includes(name)) }))
    .filter((x) => x.owners.length >= 2)
    .sort((a, b) => b.owners.length - a.owners.length);
  const [limit, more] = useState(8);
  const choose = watch && (
    <div className={w.watchbar}>
      <label>
        Watchlist
        <select
          aria-label="Choose Watchlist"
          value={st.space || ""}
          disabled={team.busy}
          onChange={(e) => {
            search("");
            set({ space: e.target.value || null, reviews: e.target.value ? "team" : null });
          }}
        >
          <option value="">Personal · This Browser</option>
          {shared && !space && <option value={st.space!}>Team Watchlist</option>}
          {team.data?.spaces
            .filter((x) => !x.archived)
            .map((x) => (
              <option key={x.id} value={x.id}>
                Team · {x.name}
              </option>
            ))}
        </select>
      </label>
      {(team.data || team.error) && (
        <button className="txt" disabled={team.busy} onClick={() => void team.refresh()}>
          Refresh
        </button>
      )}
    </div>
  );
  if (shared && (!space || team.error))
    return (
      <section className={s.section}>
        {choose}
        {team.error ? (
          <div role="alert">{team.error}</div>
        ) : (
          <div role="status">
            {team.data ? "This workspace is archived or unavailable." : "Loading Team Watchlist…"}
          </div>
        )}
      </section>
    );
  return (
    <section
      className={`${s.section} ${interior.desk}`}
      aria-label={watch ? "Watchlist" : "Company Comparison"}
    >
      {choose}
      {shared && team.notice && <div role="status">{team.notice}</div>}
      <div className={s.flex}>
        <p>
          {shared
            ? "Changes are shared with everyone in the pilot."
            : watch
              ? "Watchlist saved in this browser."
              : "Choose two to five companies to compare."}{" "}
          Search results include only rounds in this selection.
        </p>
        {watch && selected.length >= 2 && (
          <button
            className="txt"
            onClick={() =>
              set({ desk: "compare", peers: JSON.stringify(selected.slice(0, 5).map((x) => x.id)) })
            }
          >
            Compare {Math.min(selected.length, 5)} <Icon name="arrow" />
          </button>
        )}
        {!watch && !!ids.length && (
          <button className="txt" onClick={() => change([])}>
            Clear Comparison
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {unavailable.length > 0 && (
        <p>
          {unavailable.length} outside this selection.{" "}
          {shared ? (
            <span>They stay on the team watchlist.</span>
          ) : (
            <button className="txt" onClick={() => change(selected.map((x) => x.id))}>
              Remove Unavailable
            </button>
          )}
        </p>
      )}
      {selected.length > 0 && (
        <div className={s.picks}>
          {selected.map((c) => (
            <button
              className={s.watch}
              key={c.id}
              disabled={shared && team.disabled}
              aria-label={"Remove " + c.latest.company}
              onClick={() => change(ids.filter((k) => k !== c.id))}
            >
              {c.latest.company} ×
            </button>
          ))}
        </div>
      )}
      {(watch || ids.length < 5) && (
        <input
          type="search"
          aria-label="Find Company"
          value={q}
          onChange={(e) => {
            search(e.target.value);
            more(8);
          }}
          placeholder={watch ? "Add to Watchlist" : "Add Company"}
        />
      )}
      {(watch || ids.length < 5) && (q || selected.length < (watch ? 1 : 2)) && (
        <div className={s.results}>
          {results.slice(0, limit).map((c) => (
            <button
              key={c.id}
              className={s.line}
              disabled={shared && team.disabled}
              onClick={async () => {
                if (await change([...ids, c.id])) search("");
              }}
            >
              <span>
                + {c.latest.company}
                {!c.latest.companyId && " · No Company ID"}
              </span>
              <small>
                {fmtN(c.total.n)} {c.total.n === 1 ? "round" : "rounds"} · Latest {fmtDate(c.latest.date)}
              </small>
              <b>{fmtCap(c.total.cap)}</b>
            </button>
          ))}
          {results.length > limit && (
            <button className="txt" onClick={() => more(limit + 12)}>
              Show More
            </button>
          )}
          {!results.length && <p>No matching companies.</p>}
        </div>
      )}
      {selected.length > 0 && (
        <div data-chart={watch ? "Watchlist" : "Company Comparison"}>
          <h2 className={interior.subhead}>{shared ? space?.name + " · Watchlist" : "Selected Rounds"}</h2>
          <p>
            {shared && (
              <>
                {fmtN(selectedTotal.n)} {selectedTotal.n === 1 ? "round" : "rounds"} ·{" "}
              </>
            )}
            {fmtCap(selectedTotal.cap)} · {share(selectedTotal.cap, p.l.cur.total.cap)} of{" "}
            {fmtCap(p.l.cur.total.cap)} selected capital
          </p>
          {selected.map((c) => (
            <button
              className={s.line}
              key={c.id}
              data-deal={c.latest.id}
              onClick={() => set({ deal: c.latest.id })}
            >
              <span>
                {c.latest.company}
                {!c.latest.companyId && " · No Company ID"}
              </span>
              <small>
                {c.rounds.length} {c.rounds.length === 1 ? "round" : "rounds"}
              </small>
              <b>{fmtCap(c.total.cap)}</b>
              <Icon name="right" />
            </button>
          ))}
          {!watch && group.length >= 2 && (
            <>
              <h3>Recorded Funding History</h3>
              <p>
                All $100M+ records since {data.meta.months[0]}, before filters and exclusions. Bars use one
                scale. Dates run from newest to oldest.
              </p>
              <div
                className={s.profiles}
                style={{ gridTemplateColumns: "repeat(" + group.length + ",minmax(0,1fr))" }}
              >
                {group.map((c) => (
                  <article key={c.id}>
                    <h3>{c.latest.company}</h3>
                    <strong>{fmtCap(c.total.cap)}</strong>
                    <small>
                      {fmtN(c.total.n)} recorded ·{" "}
                      {c.latest.companyId
                        ? c.latest.country || "HQ unavailable"
                        : "No company ID · Single round"}
                    </small>
                    {c.rounds.map((d, i) => {
                      const prior = c.rounds[i + 1];
                      return (
                        <div key={d.id} className={s.round}>
                          <small>{fmtDate(d.date)}</small>
                          <b>{d.series || d.type}</b>
                          <i style={{ width: (100 * d.size) / max + "%" }} />
                          <b>
                            {fmtCap(d.size)}
                            {d.est ? " est." : ""}
                          </b>
                          <small>
                            Stage · {d.stage === null ? "Unmapped" : data.meta.stages[d.stage].name}
                          </small>
                          <small>Post-Money · {d.post != null && d.post > 0 ? fmtCap(d.post) : "—"}</small>
                          {prior && (
                            <small>
                              {d.date === prior.date
                                ? "Same recorded date"
                                : `${Math.round((Date.parse(d.date) - Date.parse(prior.date)) / 86400000)} days since prior record`}
                            </small>
                          )}
                        </div>
                      );
                    })}
                  </article>
                ))}
              </div>
              <h3>Shared Investor Names</h3>
              <small>Across recorded histories, before filters and exclusions</small>
              {overlap.map((x) => (
                <div className={s.line} key={x.name}>
                  <b>{x.name}</b>
                  <small>{x.owners.map((c) => c.latest.company).join(" · ")}</small>
                </div>
              ))}
              {!overlap.length && <p>No shared investor names in these records.</p>}
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function ProfileTools({ p, deal }: { p: Props; deal: Deal }) {
  const key = companyKey(deal),
    ids = p.st.peers;
  const full = ids.length === 5 && !ids.includes(key);
  return (
    <div className={s.tools}>
      <Watch p={p} deal={deal} />
      <button
        className="txt"
        onClick={() =>
          p.set({
            deal: null,
            origin: null,
            desk: "compare",
            peers: JSON.stringify(ids.includes(key) || full ? ids : [key, ...ids]),
          })
        }
      >
        {full ? "Manage Comparison (5/5)" : "Compare"} <Icon name="arrow" />
      </button>
      <button className="txt" onClick={() => p.set({ v: "overview", pin: deal.id })}>
        View on Market Chart <Icon name="arrow" />
      </button>
    </div>
  );
}
