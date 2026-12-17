import { Icon, type Props } from "../Atlas";
import { directory, keyOf, type Entry, type LeadershipBook, type Person } from "@/lib/leadership";
import { fmtCap, fmtDate, fmtN } from "@/lib/format";
import { exact, totalRows } from "@/lib/ledger";
import type { Deal } from "@/lib/types";
import { clear } from "../state";
import s from "./Leadership.module.css";

function isFounder(p: Person) {
  return p.role.includes("Founder");
}
function affiliations(row: Entry) {
  return [...new Set(row.people.filter(isFounder).flatMap((p) => p.previous.map((x) => x.employer)))];
}
const modes = ["All", "Founders", "CEOs", "Prior Affiliations", "Unverified"];
export function screen(book: LeadershipBook, all: Deal[], find: string) {
  const rows = directory(book, all),
    q = keyOf(find);
  if (find.startsWith("Company: ")) return rows.filter((r) => r.d.company === find.slice(9));
  if (find.startsWith("Person: ")) return rows.filter((r) => r.people.some((p) => p.name === find.slice(8)));
  if (find.startsWith("From: ")) return rows.filter((r) => affiliations(r).includes(find.slice(6)));
  switch (find) {
    case "Founders":
      return rows.filter((r) => r.people.some(isFounder));
    case "CEOs":
      return rows.filter((r) => r.people.some((p) => p.role.includes("CEO")));
    case "Prior Affiliations":
      return rows.filter((r) => affiliations(r).length);
    case "Unverified":
      return rows.filter((r) => !r.people.length);
    default:
      return q
        ? rows.filter(({ d, people }) =>
            [d.company, ...people.flatMap((p) => [p.name, ...p.previous.map((x) => x.employer)])].some((x) =>
              keyOf(x).includes(q),
            ),
          )
        : rows;
  }
}

function citations(p: Person) {
  const label = new URL(p.url).hostname.endsWith(".wikipedia.org") ? "Wikipedia" : "Company Site";
  return (
    <div className={s.refs}>
      <a href={p.url} rel="noreferrer" target="_blank" aria-label={label + " · Role source for " + p.name}>
        {label} <Icon name="arrow" />
      </a>
      {p.linkedin && (
        <a href={p.linkedin} rel="noreferrer" target="_blank">
          LinkedIn <Icon name="arrow" />
        </a>
      )}
    </div>
  );
}
export function LeadershipProfile({ p, d }: { p: Props; d: Deal }) {
  const book = p.data.leadership;
  if (!book) return null;
  const entry = directory(book, p.data.history ?? p.data.deals ?? []).find(
    (r) => r.d.companyId === d.companyId,
  );
  if (!entry) return null;
  return (
    <section className={s.profile} aria-label="Company Leadership">
      <div className={s.heading}>
        <h2>Leadership</h2>
        <button
          className="txt"
          onClick={() =>
            p.set({
              v: "deals",
              desk: "leadership",
              deal: null,
              round: null,
              origin: null,
              find: p.st.desk === "leadership" ? p.st.find : null,
            })
          }
        >
          View Directory <Icon name="arrow" />
        </button>
      </div>
      <p>
        Company-wide · Public sources checked {fmtDate(book.checked)}. Roles may differ at the financing date.
      </p>
      {!entry.people.length && <p>No verified leadership source for this company yet.</p>}
      {entry.people.map((person) => (
        <div className={s.bio} key={person.name}>
          <div>
            <strong>{person.name}</strong>
            <small>{person.role}</small>
          </div>
          <div>
            {person.previous.length > 0 && (
              <>
                <small>Earlier Affiliations</small>
                <div className={s.refs}>
                  {person.previous.map((x) => (
                    <a
                      key={x.employer}
                      href={x.url}
                      rel="noreferrer"
                      target="_blank"
                      aria-label={person.name + " at " + x.employer + " source"}
                    >
                      {x.employer} <Icon name="arrow" />
                    </a>
                  ))}
                </div>
              </>
            )}
          </div>
          {citations(person)}
        </div>
      ))}
    </section>
  );
}
function summary(people: Person[], find: string) {
  const term = keyOf(find.replace(/^(From|Person|Company): /, ""));
  const hit = people.find(
    (p) =>
      term &&
      (keyOf(p.name).includes(term) ||
        p.previous.some((e) => keyOf(e.employer).includes(term)) ||
        (find === "CEOs" && p.role.includes("CEO"))),
  );
  const person =
    hit ??
    (find === "Founders"
      ? people.find(isFounder)
      : find === "Prior Affiliations"
        ? people.find((x) => isFounder(x) && x.previous.length)
        : undefined) ??
    people.find((p) => p.role.includes("CEO")) ??
    people[0];
  return person ? (
    <>
      <b>{person.name}</b>
      <small>
        {person.role}
        {people.length > 1 ? "  ·  +" + (people.length - 1) + " more" : ""}
      </small>
    </>
  ) : (
    <span className={s.absent}>Unverified</span>
  );
}
export function LeadershipDesk({
  p,
  all,
  find,
  change,
}: {
  p: Props;
  all: Deal[];
  find: string;
  change: (q: string) => void;
}) {
  const book = p.data.leadership;
  if (!book)
    return (
      <p role="status">Leadership sources unavailable. The financing records remain accessible in Rounds.</p>
    );
  const rows = directory(book, all),
    shown = screen(book, all, find),
    total = totalRows(shown.map((x) => x.d));
  const sourced = rows.filter((r) => r.people.length).length,
    career = rows.filter((r) => affiliations(r).length);
  const counts = new Map<string, number>();
  for (const r of career) for (const e of affiliations(r)) counts.set(e, (counts.get(e) ?? 0) + 1);
  const leading = [...counts].sort(([a, n], [b, m]) => m - n || a.localeCompare(b)).slice(0, 4);
  const names = rows.flatMap((r) => r.people.filter(isFounder)).length;
  const active = /^(From|Person|Company): /.test(find),
    mode = modes.includes(find) || active;
  const month = p.data.meta.months;
  function allTime() {
    p.set({
      ...clear,
      from: month[0],
      to: month.at(-1),
      ex: null,
      omit: null,
      compare: null,
      find: null,
      desk: "leadership",
      page: null,
    });
  }
  const reset = () => change("");
  return (
    <section className={s.desk} aria-label="Leadership">
      <div className={s.heading}>
        <h2>Leadership</h2>
        {rows.length < book.ids.length && (
          <button className="txt" onClick={allTime}>
            View All {book.ids.length} · Clear Market Filters <Icon name="arrow" />
          </button>
        )}
      </div>
      <p>
        Top {book.ids.length} by largest round per company · Ranked across the full release, then filtered.
      </p>
      <div className={s.panel}>
        <div className={s.summary}>
          <span className={s.eyebrow}>Companies With Sourced Roles</span>
          <div className={s.big}>
            {fmtN(sourced)} <span>/ {rows.length}</span>
          </div>
          <div className={s.bar} aria-hidden>
            <i style={{ width: (100 * sourced) / (rows.length || 1) + "%" }} />
          </div>
          <span>
            {names} founder {names === 1 ? "role" : "roles"} · {rows.length - sourced}{" "}
            {rows.length - sourced === 1 ? "company" : "companies"} unverified
          </span>
        </div>
        <div className={s.dna}>
          <div>
            <b>Founder DNA</b>
            <span>Companies</span>
          </div>
          {leading.map(([e, n]) => (
            <button
              key={e}
              aria-pressed={find === "From: " + e}
              onClick={() => change(find === "From: " + e ? "" : "From: " + e)}
            >
              <span>{e}</span>
              <i aria-hidden style={{ width: (100 * n) / leading[0][1] + "%" }} />
              <b>{n}</b>
            </button>
          ))}
          {!leading.length && <span>No sourced founder history in this selection.</span>}
          <small>
            Earlier affiliations for {career.length} {career.length === 1 ? "company" : "companies"}. Counts
            can overlap.
          </small>
        </div>
      </div>
      <div className={s.controls}>
        <div role="group" aria-label="Filter Leadership">
          {modes.map((v, i) => (
            <button
              key={v}
              aria-pressed={i === 0 ? !find : find === v}
              onClick={() => change(i === 0 || find === v ? "" : v)}
            >
              {v}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={mode ? "" : find}
          aria-label="Search Companies, People or Prior Affiliations"
          placeholder="Company, Person or Prior Affiliation"
          onChange={(e) => change(e.target.value)}
        />
      </div>
      <div className={s.tally} role="status">
        <span title={exact(total)}>
          <b>
            {shown.length} {shown.length === 1 ? "Company" : "Companies"}
          </b>{" "}
          · {fmtCap(total.cap)} in selected rounds
        </span>
        {find && (
          <button className="txt" onClick={reset}>
            {active ? find.split(": ").slice(1).join(": ") + " · " : ""}Clear Filter ×
          </button>
        )}
      </div>
      {!shown.length && (
        <p>
          {rows.length
            ? "No matches in the selected companies. Clear the leadership filter or widen the market."
            : "No ranked rounds in the selected market. Widen the period or clear the market filters."}
        </p>
      )}
      {shown.length > 0 && (
        <div className={s.list}>
          <div className={s.labels} aria-hidden>
            <span>Rank</span>
            <span>Company</span>
            <span>Leadership</span>
            <span>Founder Backgrounds</span>
            <span>Largest Round</span>
            <span />
          </div>
          {shown.map((r) => {
            const { d, rank, people } = r,
              prior = affiliations(r);
            return (
              <button key={d.id} className={s.line} data-deal={d.id} onClick={() => p.set({ deal: d.id })}>
                <span className={s.rank}>{String(rank).padStart(2, "0")}</span>
                <span className={s.title}>
                  <b>{d.company}</b>
                  <small>{d.country ?? p.data.meta.geos[d.geo].name}</small>
                </span>
                <span className={s.person}>{summary(people, find)}</span>
                <span className={s.former}>
                  {prior.length ? (
                    prior.join("  ·  ")
                  ) : (
                    <span className={s.absent} aria-label="No sourced background">
                      —
                    </span>
                  )}
                </span>
                <span className={s.value} title={exact(totalRows([d]))}>
                  <b>
                    {d.est ? "Est. " : ""}
                    {fmtCap(d.size)}
                  </b>
                  <small>{fmtDate(d.date)}</small>
                </span>
                <span className={s.arrow} aria-hidden>
                  <Icon name="right" />
                </span>
              </button>
            );
          })}
        </div>
      )}
      <details className={s.notes}>
        <summary>Sources & Calculation · {fmtDate(book.checked)}</summary>
        <p>
          Sorted by reported size, then latest deal date and Deal ID. Only the largest financing for each
          PitchBook Company ID qualifies. The selection includes estimates. Other financings remain in the
          market totals.
        </p>
        <p>
          Public sources cover a subset of roles, including former ventures. Unverified means there is no
          cited role here. It says nothing about whether a founder or CEO exists. Open a company for
          citations.
        </p>
      </details>
    </section>
  );
}
