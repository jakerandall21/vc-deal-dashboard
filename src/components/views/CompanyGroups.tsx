import { fmtCap, fmtN, fmtDate } from "@/lib/format";
import { companies, parties } from "@/lib/research";
import { equal, sum, totalRows } from "@/lib/ledger";
import type { Deal } from "@/lib/types";
import { Icon, type Props, download } from "../Atlas";
import { Mark } from "./Company";
import { scoped } from "./util";
import s from "./CompanyGroups.module.css";

export const companyOrder = { size: "Most Capital", latest: "Latest Round", company: "Company A–Z" };
type Group = ReturnType<typeof companies>[number];

// Group the matched records, including investor filters. A missing company ID
// remains one unlinked deal and must never inflate the identified company count.
export function groupMatches(matches: Deal[], sort: string) {
  const groups = companies(matches);
  if (sort === "latest") groups.sort((a, b) => b.latest.date.localeCompare(a.latest.date));
  if (sort === "company") groups.sort((a, b) => a.latest.company.localeCompare(b.latest.company));
  const covered = sum(groups.map((g) => g.total));
  const recordCount = new Set(groups.flatMap((g) => g.rounds.map((d) => d.id))).size;
  return {
    groups,
    valid: recordCount === matches.length && equal(covered, totalRows(matches)),
    unlinked: groups.filter((g) => !g.latest.companyId).length,
  };
}

export function exportGroups(p: Props, groups: Group[], offset: number, search: string, matches: number) {
  download(
    scoped(
      [
        [
          "Display Position",
          "Sort",
          "Search",
          "Matching Groups",
          "Exported Groups",
          "Company",
          "PitchBook Company ID",
          "Unlinked Record",
          "Latest Matching Date",
          "Matching Rounds",
          "Full Round Value ($M)",
          "Estimated Size Count",
          "PitchBook Deal IDs",
        ],
        ...groups.map(({ latest: d, total, rounds }, i) => [
          offset + i + 1,
          companyOrder[p.st.sort as keyof typeof companyOrder],
          search.trim(),
          matches,
          groups.length,
          d.company,
          d.companyId,
          d.companyId ? "" : "Yes",
          d.date,
          total.n,
          total.cap,
          rounds.filter((d) => d.est).length,
          rounds.map((d) => d.id).join(" | "),
        ]),
      ],
      p,
    ),
    "visible-companies-" + p.data.meta.runId,
  );
}

function investorMatch(d: Deal, investors: string[], needle: string) {
  if (!needle || d.company.toLowerCase().includes(needle)) return null;
  const match = investors.find((name) => name.toLowerCase().includes(needle));
  return match ? <small>Investor · {match}</small> : null;
}

export function CompanyGroups({
  groups,
  p,
  max,
  needle,
}: {
  groups: Group[];
  p: Props;
  max: number;
  needle: string;
}) {
  const { meta } = p.data;
  return (
    <div className={s.directory}>
      <div className={s.labels} aria-hidden>
        <span>Company</span>
        <span>Sub-Industry</span>
        <span>Latest Round</span>
        <span>Capital</span>
        <span>Rounds</span>
      </div>
      {groups.map(({ id, latest: d, total, rounds, investors }) => (
        <div key={id} className={s.group}>
          <button className={s.open} data-deal={d.id} onClick={() => p.set({ deal: d.id })}>
            <span className={s.identity}>
              <Mark deal={d} />
              <b>
                {d.company}
                {investorMatch(d, investors, needle)}
                {!d.companyId && <small>Unlinked Record</small>}
              </b>
            </span>
            <span className={s.industry}>{meta.leaves[d.leaf].name}</span>
            <span className={s.date}>
              <span className="sr-only">Latest Round </span>
              {fmtDate(d.date)}
            </span>
            <strong>
              <span className="sr-only">Capital </span>
              {fmtCap(total.cap)}
              <i aria-hidden>
                <i style={{ width: (100 * total.cap) / Math.max(max, 1) + "%" }} />
              </i>
              {rounds.some((r) => r.est) && <small>Includes Estimate</small>}
            </strong>
          </button>
          <details>
            <summary>
              <span className="sr-only">{d.company} · </span>
              {fmtN(total.n)}
              <span className="sr-only">{total.n === 1 ? " matching round" : " matching rounds"}</span>
              <Icon name="down" />
            </summary>
            <div className={s.rounds}>
              {rounds.map((r) => (
                <button
                  key={r.id}
                  data-deal={r.id === d.id ? undefined : r.id}
                  onClick={() => p.set({ deal: r.id })}
                >
                  <span>{fmtDate(r.date)}</span>
                  <span>{r.series || r.type}</span>
                  <span>
                    {parties(r.leads).length ? "Led by " + parties(r.leads).join(", ") : "Lead Undisclosed"}
                  </span>
                  <b>
                    {r.est ? "Est. " : ""}
                    {fmtCap(r.size)}
                  </b>
                  <Icon name="right" />
                </button>
              ))}
            </div>
          </details>
        </div>
      ))}
    </div>
  );
}
