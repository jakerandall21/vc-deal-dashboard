import { useMemo, useState } from "react";
import { type Props, Change, Icon, Picker, share, download } from "../Atlas";
import type { Deal } from "@/lib/types";
import { totalRows, minus, exact } from "@/lib/ledger";
import { investorIndex, parties } from "@/lib/research";
import { mixDimensions, activity, network, peers, repeated, shared } from "@/lib/signals";
import { fmtN, fmtCap } from "@/lib/format";
import { rangeText, scoped } from "./util";
import { Mix, Records } from "./Signals";
import s from "./Signals.module.css";

type Inputs = {
  p: Props;
  index: ReturnType<typeof investorIndex>;
  name: string;
  rows: Deal[];
  prior: Deal[] | null;
  leads: boolean;
  all: Deal[];
  go: (name: string) => void;
};
export function InvestorReport({ p, index, name, rows, prior, leads, go, all }: Inputs) {
  const { invMix: axis, panel } = p.st;
  const [selection, choose] = useState<{ name: string; rows: Deal[] } | null>(null);
  const { st, data } = p,
    { meta } = data;
  const report = useMemo(
    () => activity(data, st.f, st.lens, st.theme, st.segment, name, leads),
    [data, st, name, leads],
  );
  const max = Math.max(1, ...report.map((x) => x.totals?.n ?? 0));
  const matrix = useMemo(() => network(index, name, leads), [index, name, leads]);
  const similar = useMemo(() => peers(meta, index, name, leads), [meta, index, name, leads]);
  const fixed = mixDimensions(
    meta,
    all.filter((d) =>
      leads ? parties(d.leads).length : !!(parties(d.leads).length || parties(d.investors).length),
    ),
  )
    .filter((x) => !x.variable)
    .map((x) => x.name);
  const repeat = repeated(rows);
  const partners = [...investorIndex(rows).values()]
    .filter((x) => x.name !== name)
    .sort((a, b) => b.rounds.length - a.rounds.length);
  const total = totalRows(rows),
    base = totalRows(all),
    before = prior && totalRows(prior);
  const led = index.get(name)!.leads.length;
  const chooseRows = (title: string, ds: Deal[]) => choose({ name: title, rows: ds });
  const drill = selection && (
    <Records
      rows={selection.rows}
      title={selection.name}
      clear={() => choose(null)}
      p={p}
      key={selection.name}
    />
  );
  return (
    <div className={s.investor}>
      <section data-chart="Investor Profile">
        <div className={s.heading}>
          <h2>{name}</h2>
          <button className="txt" onClick={() => p.inspect({ kind: "investor", id: name })}>
            Quick View <Icon name="right" />
          </button>
        </div>
        <div className={s.stats}>
          <div>
            <small>Rounds</small>
            <strong>{fmtN(rows.length)}</strong>
            <Change value={rows.length} old={before?.n} />
          </div>
          <div>
            <small>As Lead</small>
            <strong>{fmtN(led)}</strong>
            <small>{share(led, rows.length)} of rounds</small>
          </div>
          <div>
            <small>Round Value</small>
            <strong>{fmtCap(total.cap)}</strong>
            <Change value={total.cap} old={before?.cap} />
          </div>
        </div>
        <small>
          {leads ? "Lead rounds" : "All named rounds"} · Full round values · Investor check sizes unavailable
        </small>
      </section>
      <div className="tabs">
        {Object.entries({
          profile: "Activity",
          partners: "Network",
          similar: "Mix Overlap",
          repeat: "Repeat Backing",
        }).map(([k, title]) => (
          <button
            key={k}
            aria-pressed={panel === k}
            onClick={() => {
              p.set({ panel: k, investor: name });
              choose(null);
            }}
          >
            {title}
          </button>
        ))}
      </div>
      {panel === "profile" && (
        <>
          <section data-chart={name + " · Activity"}>
            <h3>Three-Year Activity</h3>
            {report.map(({ f, totals, leads: count }) => (
              <div key={f.from} className={s.line}>
                <span>
                  {rangeText(meta, f)}
                  {meta.months[f.to] >= meta.preliminaryFrom ? "*" : ""}
                  <i className={s.track}>{totals && <i style={{ width: (100 * totals.n) / max + "%" }} />}</i>
                </span>
                {totals ? (
                  <>
                    <small>{fmtN(count!)} led</small>
                    <b>{fmtN(totals.n)} rounds</b>
                    <span>{fmtCap(totals.cap)}</span>
                  </>
                ) : (
                  <small>Stage unavailable</small>
                )}
              </div>
            ))}
            <small>
              Up to three 12-month windows ending at the selected month. Each ranks exclusions independently.
              {meta.months[st.f.to] >= meta.preliminaryFrom ? " * Preliminary" : ""}
            </small>
          </section>
          <section
            data-chart={name + " · Investment Mix"}
            data-scope={axis === "geo" ? "Geography" : axis === "stage" ? "Stage" : "Industry"}
          >
            <div className={s.heading}>
              <h3>Investment Mix</h3>
              <Picker
                label="Investor Breakdown"
                value={axis}
                choices={{ industry: "Industry", geo: "Geography", stage: "Stage" }}
                onChange={(v) => {
                  p.set({ invMix: v, investor: name });
                  choose(null);
                }}
              />
            </div>
            <Mix rows={rows} old={prior} p={p} axis={axis} measure="n" onPick={chooseRows} />
          </section>
          {drill}
        </>
      )}
      {panel === "partners" && (
        <>
          <section data-chart={name + " · Shared Rounds"}>
            <h3>{leads ? "Co-Lead Overlap" : "Investor Overlap"}</h3>
            <p>
              Select a count to inspect the rounds. Green shows totals. Coral shows shared rounds with
              frequent {leads ? "co-leads" : "partners"}.
            </p>
            {matrix.length < 2 ? (
              <p>
                No named {leads ? "co-leads. Switch to All Participants for co-investors." : "co-investors."}
              </p>
            ) : (
              <div
                className={s.matrix}
                style={{
                  gridTemplateColumns: "minmax(88px,2.1fr) repeat(" + matrix.length + ", minmax(28px, 1fr))",
                }}
              >
                <span />
                {matrix.map((x, i) => (
                  <small key={x.name}>{i + 1}</small>
                ))}
                {matrix.map((x, i) => (
                  <div key={x.name}>
                    <button className={s.member} onClick={() => p.inspect({ kind: "investor", id: x.name })}>
                      {i + 1} · {x.name}
                    </button>
                    {matrix.map((y) => {
                      const common = shared(x.rows, y.rows);
                      const q = common.length / Math.max(x.rows.length, y.rows.length);
                      return (
                        <button
                          key={y.name}
                          aria-label={
                            x === y
                              ? x.name + " · " + common.length + " total rounds"
                              : x.name + " and " + y.name + " · " + common.length + " shared rounds"
                          }
                          title={
                            x === y
                              ? x.name + " · Total rounds"
                              : x.name +
                                " × " +
                                y.name +
                                " · " +
                                share(common.length, Math.max(x.rows.length, y.rows.length)) +
                                " of the larger round count"
                          }
                          disabled={!common.length}
                          style={{
                            background:
                              x === y
                                ? "var(--evergreen)"
                                : q
                                  ? "rgba(255,120,90," + (0.13 + 0.7 * q) + ")"
                                  : "var(--soft)",
                            color: x === y ? "white" : "var(--ink)",
                          }}
                          onClick={() => chooseRows(x === y ? x.name : x.name + " × " + y.name, common)}
                        >
                          {fmtN(common.length)}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </section>
          {drill}
          <h3>Co-Investors</h3>
          <small>All named participants alongside {name} · Shared rounds</small>
          {partners.slice(0, 10).map((x) => (
            <button className={s.line} key={x.name} onClick={() => chooseRows(x.name, x.rounds)}>
              <span>{x.name}</span>
              <b>{fmtN(x.rounds.length)}</b>
              <Icon name="right" />
            </button>
          ))}
          {!partners.length && <p>No shared names recorded.</p>}
        </>
      )}
      {panel === "similar" && (
        <section data-chart={name + " · Investment Mix Overlap"}>
          <h3>Investment Mix Overlap</h3>
          <p>
            Overlap compares the distribution of rounds by industry, geography and stage. Each investor needs
            at least three rounds. Two firms can have identical mixes without sharing any deals.
            {fixed.length > 0 && <strong> Fixed dimensions omitted · {fixed.join(", ")}.</strong>}
          </p>
          {similar.map((x) => (
            <button key={x.name} className={s.line} onClick={() => go(x.name)}>
              <span>
                {x.name}
                <i className={s.track}>
                  <i style={{ width: 100 * x.score + "%" }} />
                </i>
              </span>
              <small>
                {fmtN(x.n)} rounds · {fmtN(x.common)} shared
              </small>
              <b>{share(x.score, 1)}</b>
              <Icon name="right" />
            </button>
          ))}
          {!similar.length && (
            <p>
              {fixed.length === 3
                ? "All dimensions are fixed. Broaden the selection to compare investors."
                : "Too few recorded rounds to compare investors in this selection."}
            </p>
          )}
        </section>
      )}
      {panel === "repeat" && (
        <>
          <h3>Repeat Backing</h3>
          <p>
            Companies with two or more distinct recorded rounds involving {name} in this selection. A matching
            company ID is required.
          </p>
          {repeat.map((x) => (
            <button className={s.line} key={x.id} onClick={() => chooseRows(x.latest.company, x.rounds)}>
              <span>{x.latest.company}</span>
              <small>{fmtN(x.total.n)} rounds</small>
              <b>{fmtCap(x.total.cap)}</b>
            </button>
          ))}
          {!repeat.length && <p>No repeat investments identified.</p>}
          {drill}
        </>
      )}
      <details className="source">
        <summary>Reconcile Investor Activity</summary>
        <p>
          Named rounds · {exact(total)}
          <br />
          Other rounds in list · {exact(minus(base, total))}
          <br />
          All listed rounds · {exact(base)}
          <br />
          Outside this list · {exact(minus(p.l.cur.total, base))}
          <br />
          Selected total · {exact(p.l.cur.total)}
        </p>
        <button
          className="txt"
          onClick={() =>
            download(
              scoped(
                [
                  ["Investor", "Company", "Deal ID", "Date", "Lead", "Full round ($M)", "Run"],
                  ...rows.map((d) => [
                    name,
                    d.company,
                    d.id,
                    d.date,
                    parties(d.leads).includes(name) ? "Yes" : "No",
                    d.size,
                    meta.runId,
                  ]),
                ],
                p,
              ),
              "investor-activity",
            )
          }
        >
          Export Rounds <Icon name="export" />
        </button>
      </details>
    </div>
  );
}
