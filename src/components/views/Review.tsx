import { useMemo, useState, useRef } from "react";
import { scoped } from "./util";
import { software, segments, segmentEvidence, reviewKey, taxonomyVersion } from "@/lib/classification";
import { softwareEvidence } from "@/lib/signals";
import { fmtN, fmtCap, fmtDate } from "@/lib/format";
import { totalRows, exact } from "@/lib/ledger";
import { Dialog, share, download, Icon, Picker, type Props } from "../Atlas";
import { companies } from "@/lib/research";
import s from "./Signals.module.css";

export function Review(props: Props) {
  const { l, review, data, blocked, previous } = props;
  const [draft, edit] = useState<{ key: string; value: string } | null>(null);
  const [last, remember] = useState<{ key: string; prev: string; name: string } | null>(null);
  const queue = useRef<HTMLDivElement>(null);
  const snapshot = useMemo(
    () => (data.history ?? data.deals ?? []).filter((d) => software(data.meta, data.meta.leaves[d.leaf].id)),
    [data],
  );
  const reviewHistory = useMemo(() => {
    try {
      const log = JSON.parse(
        localStorage.getItem("atlas.reviews." + taxonomyVersion + "." + data.meta.runId + ".history") ?? "[]",
      );
      if (!Array.isArray(log)) return [];
      const keys = new Map(snapshot.map((d) => [reviewKey(d), d.company]));
      return log
        .filter((x) => x && typeof x.at === "string" && keys.has(x.key))
        .map((x) => ({
          at: x.at,
          key: x.key,
          name: keys.get(x.key),
          from: segments.find((a) => a.id === x.from)?.name ?? "Automatic",
          to: segments.find((a) => a.id === x.to)?.name ?? "Automatic",
        }));
    } catch {
      return [];
    }
  }, [snapshot, data.meta.runId]);
  const priorIDs = new Set(previous?.rows.map((d) => d.id));
  const activeIDs = new Set(l.rows.map((d) => d.id));
  const affected = draft ? snapshot.filter((d) => reviewKey(d) === draft.key) : [];
  const decisions = snapshot.filter((d) => d.reviewedSegment);
  function moveTo(keys: string[]) {
    requestAnimationFrame(() => {
      const fields = Array.from(queue.current?.querySelectorAll("select") ?? []);
      const next = keys.map((key) => fields.find((x) => x.dataset.key === key)).find(Boolean);
      (next ?? fields[0] ?? document.querySelector<HTMLInputElement>(".reviewSearch"))?.focus();
    });
  }
  const [opened, open] = useState(false);
  const [search, find] = useState("");
  const [strength, filter] = useState("all");
  const [count, more] = useState(12);
  const breakdown = useMemo(() => softwareEvidence(l.rows), [l.rows]);
  const groups = useMemo(
    () =>
      companies(l.rows)
        .map((x) => {
          const signals = x.rounds.map((d) => segmentEvidence(d));
          const labels = new Set(signals.map((x) => x.strength));
          const ids = new Set(signals.map((x) => x.decision.id));
          return {
            ...x,
            signals,
            labels,
            mixed: ids.size > 1,
            priority: labels.has("Mixed") || labels.has("Limited") || ids.size > 1,
          };
        })
        .sort((a, b) => Number(b.priority) - Number(a.priority) || b.total.cap - a.total.cap),
    [l.rows],
  );
  if (!l.rows.length || blocked || l.issues.length) return null;
  const groupLabel = groups.some((g) => !g.latest.companyId) ? "review groups" : "companies";
  const list = groups.filter(
    (g) =>
      (strength === "all" || g.labels.has(strength)) &&
      g.latest.company.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const absolute = totalRows(
    l.rows.filter((d) => !["other", "untagged", "review"].includes(segmentEvidence(d).decision.id)),
  );
  const signalNames = Object.fromEntries(breakdown.map((x) => [x.name, x.name]));
  const launch = (name = "all") => {
    edit(null);
    filter(name);
    more(12);
    find("");
    open(true);
  };
  const labels = new Map(segments.map((x) => [x.id, x.name]));
  const moved = totalRows(
    l.rows.filter((d) => {
      const auto = segmentEvidence({ ...d, reviewedSegment: undefined });
      return auto.previous !== auto.decision.id;
    }),
  );
  function exportAll() {
    download(
      [
        [
          "Review Key",
          "Company",
          "Round ID",
          "Date",
          "Capital ($M)",
          "Automatic Segment",
          "Reviewed Segment",
          "Taxonomy Version",
          "Run",
          "Scope",
        ],
        ...decisions.map((d) => [
          reviewKey(d),
          d.company,
          d.id,
          d.date,
          d.size,
          segmentEvidence({ ...d, reviewedSegment: undefined }).decision.id,
          d.reviewedSegment!,
          taxonomyVersion,
          data.meta.runId,
          "Full Snapshot",
        ]),
      ],
      "software-decisions",
    );
  }
  function exportDecisions() {
    download(
      scoped(
        [
          [
            "Company",
            "Round ID",
            "Date",
            "Capital ($M)",
            "Review Key",
            "v3 Segment",
            "Segment",
            "Evidence Strength",
            "Source",
            "Term",
            "Matching Rules",
            "Rule Version",
            "Run",
          ],
          ...l.rows.map((d) => {
            const { decision, matches, strength } = segmentEvidence(d);
            return [
              d.company,
              d.id,
              d.date,
              d.size,
              reviewKey(d),
              labels.get(segmentEvidence(d).previous)!,
              labels.get(decision.id)!,
              strength,
              decision.source,
              decision.term,
              matches.map((x) => x.name).join(" | "),
              taxonomyVersion,
              data.meta.runId,
            ];
          }),
        ],
        props,
      ),
      "software-taxonomy",
    );
  }
  return (
    <section className={s.taxonomy}>
      <div className={s.heading}>
        <h2>Software Taxonomy</h2>
        <div className={s.tools}>
          <button className="txt" onClick={exportDecisions}>
            Export Evidence <Icon name="export" />
          </button>
          <button className="btn primary" onClick={() => launch()}>
            Review Classifications <Icon name="arrow" />
          </button>
        </div>
      </div>
      <p>
        {share(absolute.cap, l.recorded.cap)} of recorded capital assigned to specific product segments ·{" "}
        {fmtN(groups.filter((g) => g.priority).length)} {groupLabel} flagged
      </p>
      <details className="source">
        <summary>Classification Evidence · Rules v{taxonomyVersion}</summary>
        <p>
          Compared with v3, the new automatic rules reassign {exact(moved)} within this selection. Total
          software capital stays fixed.
        </p>
        <div
          data-chart="Software Evidence"
          data-scope="All Software · Before Theme Filters"
          className={s.evidence}
        >
          {breakdown.map((x) => (
            <button key={x.name} disabled={!x.n} onClick={() => launch(x.name)}>
              <small>{x.name}</small>
              <strong>{fmtCap(x.cap)}</strong>
              <small>{fmtN(x.n)} rounds</small>
              <i className={s.track}>
                <i style={{ width: l.recorded.cap ? (100 * x.cap) / l.recorded.cap + "%" : "0%" }} />
              </i>
            </button>
          ))}
        </div>
        <small>Evidence strength · $100M+ rounds only · v{taxonomyVersion}</small>
      </details>
      {opened && (
        <Dialog title="Software Classification" close={() => open(false)}>
          <p>
            One product segment per round. A review applies to all software rounds with that company ID in
            this snapshot. Records without an ID are edited individually. Choose Automatic to undo.
          </p>
          {decisions.length > 0 && (
            <button className="txt" onClick={exportAll}>
              Export All Decisions <Icon name="export" />
            </button>
          )}
          {reviewHistory.length > 0 && (
            <details>
              <summary>Local Classification History · {reviewHistory.length}</summary>
              <p>This release and browser · UTC · Includes reversals</p>
              <button
                className="txt"
                onClick={() =>
                  download(
                    [
                      ["Timestamp", "Run", "Taxonomy", "Key", "Company", "From", "To"],
                      ...reviewHistory.map((e) => [
                        e.at,
                        data.meta.runId,
                        taxonomyVersion,
                        e.key,
                        e.name ?? "",
                        e.from,
                        e.to,
                      ]),
                    ],
                    "classification-history",
                  )
                }
              >
                Export History <Icon name="export" />
              </button>
              {reviewHistory.slice(0, 10).map((e, i) => (
                <p key={i}>
                  {e.at.slice(0, 10)} · {e.name} · {e.from} → {e.to}
                </p>
              ))}
            </details>
          )}
          {last && (
            <div role="status" className={s.confirm}>
              {last.name} · Classification Updated{" "}
              <button
                className="txt"
                onClick={() => {
                  review(last.key, last.prev);
                  remember(null);
                  edit(null);
                  moveTo([last.key]);
                }}
              >
                Undo
              </button>
            </div>
          )}
          <div className={s.tools}>
            <Picker
              label="Evidence Strength"
              value={strength}
              choices={{ all: "All Evidence", ...signalNames }}
              onChange={(v) => {
                edit(null);
                filter(v);
                more(12);
              }}
            />
            <small>{fmtN(list.length)} {groupLabel}</small>
          </div>
          <input
            className="reviewSearch"
            aria-label="Find Software Company"
            placeholder="Search Companies"
            type="search"
            value={search}
            onChange={(e) => {
              edit(null);
              find(e.target.value);
              more(12);
            }}
          />
          <div className="reviewList" ref={queue}>
            {list.slice(0, count).map((x, index) => {
              const d = x.latest,
                key = reviewKey(d),
                signal = x.signals[0];
              const automatic = segmentEvidence({ ...d, reviewedSegment: undefined });
              return (
                <article key={key}>
                  <b>
                    {d.company} · {fmtCap(x.total.cap)}{!d.companyId && " · No Company ID"}
                  </b>
                  <p>
                    {x.mixed ? "Varies by round" : signal.strength} · {signal.decision.source}
                    {signal.decision.term ? " · " + signal.decision.term : ""} · {x.rounds.length}{" "}
                    {x.rounds.length === 1 ? "round" : "rounds"}
                  </p>
                  <select
                    aria-label={"Segment for " + d.company}
                    data-key={key}
                    value={draft?.key === key ? draft.value : (d.reviewedSegment ?? "")}
                    onChange={(e) =>
                      edit(
                        e.target.value === (d.reviewedSegment ?? "") ? null : { key, value: e.target.value },
                      )
                    }
                  >
                    <option value="">
                      Automatic · {x.mixed ? "Varies by Round" : labels.get(automatic.decision.id)}
                    </option>
                    {segments.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name}
                      </option>
                    ))}
                  </select>
                  {draft?.key === key && (
                    <div className={s.confirm}>
                      <strong>{draft.value ? labels.get(draft.value) : "Restore Automatic Rules"}</strong>
                      <p>
                        In Selection · {exact(x.total)}
                        <br />
                        Outside Selection · {exact(totalRows(affected.filter((d) => !activeIDs.has(d.id))))}
                        {previous && (
                          <>
                            <br />
                            Of Which in Prior Comparison ·{" "}
                            {exact(totalRows(affected.filter((d) => priorIDs.has(d.id))))}
                          </>
                        )}
                      </p>
                      <button
                        className="btn primary"
                        onClick={() => {
                          remember({ key, prev: d.reviewedSegment ?? "", name: d.company });
                          review(key, draft.value);
                          edit(null);
                          moveTo(
                            [list[index + 1], list[index - 1]]
                              .filter(Boolean)
                              .map((g) => reviewKey(g.latest)),
                          );
                        }}
                      >
                        Apply Classification
                      </button>
                      <button
                        className="txt"
                        onClick={() => {
                          edit(null);
                          moveTo([key]);
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  <details>
                    <summary>Classification Details</summary>
                    {x.rounds.map((r, i) => (
                      <div key={r.id}>
                        <b>
                          {fmtDate(r.date)} · {labels.get(x.signals[i].decision.id)} · {x.signals[i].strength}
                        </b>
                        {x.signals[i].matches.map((m) => (
                          <p key={m.id}>
                            {m.name} · {m.hits.map((h) => h.source + " / " + h.term).join(" · ")}
                          </p>
                        ))}
                        {!x.signals[i].matches.length && <p>No product rule matched.</p>}
                      </div>
                    ))}
                    <p>{d.desc}</p>
                  </details>
                </article>
              );
            })}
            {!list.length && <p role="status">No companies match this selection.</p>}
            {list.length > count && (
              <button className="txt" onClick={() => more(count + 12)}>
                Show More
              </button>
            )}
          </div>
        </Dialog>
      )}
    </section>
  );
}
