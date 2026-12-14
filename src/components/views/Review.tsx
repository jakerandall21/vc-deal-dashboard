import { useState } from "react";
import { classify, segments, reviewKey, taxonomyVersion } from "@/lib/classification";
import { fmtN, fmtCap } from "@/lib/format";
import { totalRows } from "@/lib/ledger";
import { Dialog, share, type Props } from "../Atlas";
import type { Deal } from "@/lib/types";

export function Review({ l, review }: Props) {
  const [opened, open] = useState(false);
  const [search, find] = useState("");
  const [count, more] = useState(15);
  const groups = new Map<string, Deal[]>();
  for (const d of l.rows) {
    const key = reviewKey(d);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(d);
  }
  const companies = [...groups]
    .map(([key, ds]) => {
      const d = ds[0],
        rule = classify({ ...d, reviewedSegment: undefined });
      const ambiguous = ds.some((r) => ["other", "untagged"].includes(classify(r).id));
      return { key, d, ds, rule, ambiguous, cap: totalRows(ds).cap };
    })
    .sort((a, b) => Number(b.ambiguous) - Number(a.ambiguous) || b.cap - a.cap);
  const list = companies.filter(({ d }) => d.company.toLowerCase().includes(search.trim().toLowerCase()));
  const specific = totalRows(l.rows.filter((d) => !["other", "untagged"].includes(classify(d).id)));
  if (!l.rows.length || l.issues.length) return null;
  return (
    <div className="reviewline">
      <span>
        Software v{taxonomyVersion} · {share(specific.cap, l.recorded.cap)} of recorded capital in specific
        segments
      </span>
      <button className="txt" onClick={() => open(true)}>
        Review classifications →
      </button>
      {opened && (
        <Dialog title="Software classification" close={() => open(false)}>
          <p>
            Review generic and unclassified companies first. A correction applies to all software rounds with the
            same company ID across both periods until you reload. Without an ID, only this round changes.
          </p>
          <input
            className="reviewSearch"
            aria-label="Find software company"
            placeholder="Search companies"
            type="search"
            value={search}
            onChange={(e) => {
              find(e.target.value);
              more(15);
            }}
          />
          <p>
            {fmtN(list.length)} matches · {fmtN(list.filter((x) => x.ambiguous).length)} for review
          </p>
          <div className="reviewList">
            {list.slice(0, count).map(({ key, d, ds, rule, cap }) => (
              <article key={key}>
                <b>
                  {d.company} · {fmtCap(cap)}
                </b>
                <p>
                  {d.reviewedSegment ? "Manual review · " : ""}
                  {rule.source}
                  {rule.term ? " · " + rule.term : ""} · {ds.length} {ds.length === 1 ? "round" : "rounds"}
                </p>
                <details>
                  <summary>Company evidence</summary>
                  <p>{d.desc}</p>
                  <p>{[d.verticals, d.spaces, d.keywords].filter(Boolean).join(" · ")}</p>
                </details>
                <select
                  aria-label={"Segment for " + d.company}
                  value={d.reviewedSegment ?? ""}
                  onChange={(e) => review(key, e.target.value)}
                >
                  <option value="">Automatic · {segments.find((s) => s.id === rule.id)?.name}</option>
                  {segments.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </article>
            ))}
            {list.length > count && (
              <button className="txt" onClick={() => more(count + 15)}>
                Show more
              </button>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
