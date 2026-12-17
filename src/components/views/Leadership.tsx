import { PersonalLinks, LeadershipSources } from "../LeadershipLinks";
import { download, Icon, type Props } from "../Atlas";
import {
  affiliationLabel,
  leadershipCohort,
  screen,
  networks,
  originFilter,
  keyOf,
  profileIndex,
  type Entry,
  type Person,
} from "@/lib/leadership";
import { fmtCap, fmtDate, fmtN } from "@/lib/format";
import { exact, totalRows } from "@/lib/ledger";
import type { Deal } from "@/lib/types";
import { parties } from "@/lib/research";
import { scoped } from "./util";
import { clear } from "../state";
import s from "./Leadership.module.css";

function isFounder(p: Person) {
  return p.role.includes("Founder");
}
function affiliations(row: Entry) {
  const names = new Map<string, string>();
  for (const person of row.people.filter(isFounder))
    for (const { employer } of person.previous) {
      names.set(employer.toLowerCase(), employer);
    }
  return [...names.values()];
}
const modes = ["All", "Founders", "CEOs", "Prior Affiliations", "Repeat Founders", "Unverified"];
export function companyLeadership(p: Props, d: Deal) {
  const book = p.data.leadership;
  if (!book) return null;
  const entry = d.companyId && profileIndex(book).get(d.companyId);
  const formation = book.origins?.find((o) => o.companyId === d.companyId);

  if (!entry && !formation && p.st.desk !== "leadership" && !book.ids.includes(d.id)) return null;
  return { people: entry || [], formation, checked: book.checked };
}
export function LeadershipProfile({
  p,
  profile,
}: {
  p: Props;
  profile: NonNullable<ReturnType<typeof companyLeadership>>;
}) {
  const { people, formation, checked } = profile;
  return (
    <section className={s.profile} aria-label="Company Leadership">
      <div className={s.heading}>
        <h2 tabIndex={-1} id="company-leadership">
          Leadership
        </h2>
        <button
          className="txt"
          onClick={() =>
            p.set({
              v: "deals",
              desk: "leadership",
              deal: null,
              round: null,
              origin: null,
              cohort: p.st.desk === "leadership" ? p.st.cohort : null,
              pool: p.st.desk === "leadership" ? p.st.pool?.join(",") : null,
              find: p.st.desk === "leadership" ? p.st.find : null,
            })
          }
        >
          View Directory <Icon name="arrow" />
        </button>
      </div>
      <p>Company-wide · Public sources checked {fmtDate(checked)}. Roles may differ at the financing date.</p>
      {formation && (
        <p>
          <a className="txt" target="_blank" rel="noopener noreferrer" href={formation.url}>
            Corporate Origins <Icon name="arrow" />
          </a>{" "}
          · No individual founder verified.
        </p>
      )}
      {!formation && !people.length && <p>No verified leadership source for this company yet.</p>}
      {people.map((person) => (
        <div className={s.bio} key={person.name}>
          <div>
            <strong>{person.name}</strong>
            <small>{person.role}</small>
          </div>
          <div>
            {person.previous.length > 0 && (
              <>
                <small>Earlier Affiliations</small>
                <span className={s.history}>
                  {person.previous.map((x) => (
                    <button
                      key={x.employer}
                      type="button"
                      className="txt"
                      title="View Related Companies in This Market"
                      aria-label={
                        affiliationLabel(x) +
                        " · View " +
                        (isFounder(person) ? "Founders" : "CEOs") +
                        " in This Market"
                      }
                      onClick={() =>
                        p.set({
                          v: "deals",
                          desk: "leadership",
                          cohort: p.st.cohort,
                          pool: null,
                          deal: null,
                          round: null,
                          origin: null,
                          find: (isFounder(person) ? "" : "CEO ") + "From: " + x.employer,
                        })
                      }
                    >
                      {affiliationLabel(x)} <Icon name="right" />
                    </button>
                  ))}
                </span>
              </>
            )}
          </div>
          <PersonalLinks person={person} />
        </div>
      ))}
      <LeadershipSources people={people} />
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
  const { rows, activity } = leadershipCohort(
    book,
    p.data.history ?? p.data.deals ?? [],
    all,
    p.st.cohort,
    !!p.st.pool,
  );
  const shown = screen(rows, find);
  const ids = new Set(shown.map((r) => r.d.companyId));
  const selected = shown.map((x) => x.d);
  const total = totalRows(selected);
  const full = totalRows(activity.filter((d) => ids.has(d.companyId)));
  const origin = originFilter(find);
  const track = p.st.cohort === "tracked";
  const selection = p.st.pool ? "Selected Rounds" : track ? "All-Time Top 250" : "Period Top 250";
  const resetSelection = () => p.set({ find: null, pool: null, page: null });
  function exportSelection() {
    download(
      scoped(
        [
          [
            "Ranking",
            "Filter",
            "Rank",
            "Company",
            "PitchBook Company ID",
            "PitchBook Deal ID",
            "Date",
            "Largest Round ($M)",
            "Estimated",
            "Sourced Roles",
            "Earlier Affiliations",
            "Lead Investors",
            "Role Sources",
            "Affiliation Sources",
            "Sources Checked",
            "Corporate Origins",
            "Evidence Edition",
          ],
          ...shown.map(({ d, rank, people }) => [
            selection,
            find,
            rank,
            d.company,
            d.companyId,
            d.id,
            d.date,
            d.size,
            d.est ? "yes" : "no",
            people.map((x) => x.name + " · " + x.role).join(" | "),
            people.flatMap((x) => x.previous.map((y) => x.name + " · " + affiliationLabel(y))).join(" | "),
            d.leads ?? "",
            people.map((x) => x.name + " · " + [x.url, x.founderUrl].filter(Boolean).join(" · ")).join(" | "),
            people.flatMap((x) => x.previous.map((y) => y.employer + " · " + y.url)).join(" | "),
            book!.checked,
            book!.origins?.find((o) => o.companyId === d.companyId)?.url ?? "",
            book!.edition ?? "",
          ]),
        ],
        p,
      ),
      "atlas-leadership-" + p.data.meta.runId,
    );
  }
  const sourced = rows.filter((r) => r.people.length).length,
    career = rows.filter((r) => affiliations(r).length);
  // Keep source spelling in profiles, combine case variants in the chart.
  const labels = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const r of career)
    for (const e of affiliations(r)) {
      const key = e.toLowerCase();
      const name = labels.get(key) ?? e;
      labels.set(key, name);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  const leading = [...counts].sort(([a, n], [b, m]) => m - n || a.localeCompare(b)).slice(0, 4);
  const named = rows.filter((r) => r.people.some(isFounder)).length;
  const corporate = new Set(book.origins?.map((o) => o.companyId));
  const groups = rows.filter((r) => corporate.has(r.d.companyId)).length;
  const active =
      !!origin ||
      /^(Person|Company): /.test(find) ||
      find === "Sourced Roles" ||
      find === "CEO Repeat Founders",
    mode = modes.includes(find) || active;
  const f = p.st.f;
  const filtered =
    f.branch !== null ||
    f.leaf !== null ||
    f.geo !== null ||
    f.band !== null ||
    f.stage !== null ||
    p.st.theme ||
    p.st.segment;
  const clearMarket = () => p.set({ ...clear, find: null, page: null });
  const reset = () => change("");
  const options = [...counts.keys()].sort((a, b) => a.localeCompare(b));
  const explore = (value: string) => p.set({ find: value || null, page: null });
  const shortcuts = [...counts]
    .filter(([name, n]) => n > 1 && !leading.some(([v]) => v === name))
    .map(([name]) => ({
      name,
      cap: totalRows(
        rows
          .filter((r) => affiliations(r).some((x) => x.toLowerCase() === name.toLowerCase()))
          .map((r) => r.d),
      ).cap,
    }))
    .sort((a, b) => b.cap - a.cap || a.name.localeCompare(b.name))
    .slice(0, 3);
  const investorDesk = () =>
    p.set({
      v: "deals",
      desk: "investors",
      role: "leads",
      pool: selected.map((d) => d.id).join(","),
      asof: p.data.meta.runId,
    });

  return (
    <section className={s.desk} aria-label="Leadership">
      <div className={s.heading}>
        <h2>Leadership</h2>
        {p.st.pool ? (
          <button className="txt" onClick={resetSelection}>
            View Full Directory <Icon name="arrow" />
          </button>
        ) : (
          <div className="tabs miniTabs" role="group" aria-label="Leadership Ranking">
            <button aria-pressed={!track} onClick={() => p.set({ cohort: "period", find: null, page: null })}>
              Top 250 in Period
            </button>
            <button aria-pressed={track} onClick={() => p.set({ cohort: "tracked", find: null, page: null })}>
              Track All-Time Top 250
            </button>
          </div>
        )}
      </div>
      <p>
        {p.st.pool
          ? "Ranked within the selected financings."
          : track
            ? "All-time leaders with a round in the selected market."
            : "Companies ranked within this market."}{" "}
        One largest $100M+ round per company.
        {!p.st.pool && filtered && (
          <button className="txt" onClick={clearMarket}>
            Clear Market Filters
          </button>
        )}
      </p>
      <div className={s.panel}>
        <div className={s.summary}>
          <span className={s.eyebrow}>Companies With Founder History</span>
          <div className={s.big}>
            {fmtN(career.length)} <span>/ {rows.length}</span>
          </div>
          <div className={s.bar} aria-hidden>
            <i style={{ width: (100 * career.length) / (rows.length || 1) + "%" }} />
          </div>
          <span>
            {named} with named founders · {sourced} with sourced leadership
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
              onClick={() => explore(find === "From: " + e ? "" : "From: " + e)}
            >
              <span>{e}</span>
              <i aria-hidden style={{ width: (100 * n) / leading[0][1] + "%" }} />
              <b>{n}</b>
            </button>
          ))}
          {!leading.length && <span>No sourced founder history in this selection.</span>}
          <small>Choose an organization to see where its alumni raised capital. Groups can overlap.</small>
        </div>
      </div>
      {(options.length > 0 || origin) && (
        <div className={s.talent}>
          <div className={s.heading}>
            <label htmlFor="atlas-lineage">Follow the Talent</label>
            <select id="atlas-lineage" value={origin ? find : ""} onChange={(e) => explore(e.target.value)}>
              <option value="">Choose a Prior Organization</option>
              {origin &&
                (origin.role === "ceo" ||
                  origin.relation ||
                  (!origin.network && !counts.has(origin.employer!))) && (
                  <option value={find}>
                    {origin.role === "ceo" ? "CEOs" : "Founders"} ·{" "}
                    {origin.relation ? origin.relation + " · " : ""}
                    {origin.employer}
                    {origin.network ? " Network" : ""}
                  </option>
                )}
              <optgroup label="Founder Affiliations">
                {options.map((o) => (
                  <option key={o} value={"From: " + o}>
                    {o} ({counts.get(o)})
                  </option>
                ))}
              </optgroup>
              {Object.entries(networks).map(
                ([name, labels]) =>
                  labels.some((x) => counts.has(x)) && (
                    <option key={name} value={"Network: " + name}>
                      {name} Network · Combined
                    </option>
                  ),
              )}
            </select>
          </div>
          {!origin && !!shortcuts.length && (
            <div className={s.shortcut}>
              <span>Explore Founder Origins</span>
              {shortcuts.map((x) => (
                <button className="txt" key={x.name} onClick={() => explore("From: " + x.name)}>
                  {x.name} <Icon name="arrow" />
                </button>
              ))}
            </div>
          )}
          {origin && shown.length > 0 && (
            <>
              <div className={s.root}>
                <strong>
                  {origin.employer}
                  {origin.network ? " Network" : ""}
                </strong>
                <span>
                  {origin.role === "ceo" ? "CEOs" : "Founders"}
                  {origin.relation ? " · " + origin.relation : ""} · {shown.length}{" "}
                  {shown.length === 1 ? "Company" : "Companies"} · {fmtCap(total.cap)}
                </span>
                <button className="txt" onClick={investorDesk}>
                  View Lead Investors <Icon name="arrow" />
                </button>
              </div>
              {origin.network && (
                <p>
                  Includes {(networks[origin.employer!] ?? []).join(", ")}. Historical names retained. Each
                  company counts once.
                </p>
              )}
              <ol className={s.paths}>
                {shown.map(({ d, people }) => (
                  <li key={d.id}>
                    <button onClick={() => p.set({ deal: d.id })}>
                      <span>
                        {people.map((x) => x.name).join(" · ")}
                        {origin.network && (
                          <small>
                            {[...new Set(people.flatMap((x) => x.previous.map((y) => y.employer)))]
                              .filter((x) => (networks[origin.employer!] ?? []).includes(x))
                              .join(" · ")}
                          </small>
                        )}
                      </span>
                      <span>
                        <b>{d.company}</b>
                        <small>{fmtDate(d.date)}</small>
                      </span>
                      <span>
                        {d.est ? "Est. " : ""}
                        {fmtCap(d.size)}
                        <small>
                          {parties(d.leads).length
                            ? "Led by " + parties(d.leads).join(" · ")
                            : "Lead Unreported"}
                        </small>
                      </span>
                      <Icon name="right" />
                    </button>
                  </li>
                ))}
              </ol>
              <p>
                Earlier affiliations include previous ventures. Open a company for the underlying sources.
              </p>
            </>
          )}
        </div>
      )}
      <div className={s.controls}>
        <div role="group" aria-label="Filter Leadership">
          {modes.map((v, i) => (
            <button
              key={v}
              aria-pressed={i === 0 ? !find : find === v}
              onClick={() => explore(i === 0 || find === v ? "" : v)}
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
          {full.n > total.n && (
            <small className={s.activity}>
              All $100M+ activity for these companies · {fmtN(full.n)} rounds · {fmtCap(full.cap)}
            </small>
          )}
        </span>
        {!!shown.length && (
          <button className="txt" onClick={exportSelection}>
            Export Selection
          </button>
        )}
        {find && (
          <button className="txt" onClick={reset}>
            {origin
              ? (origin.role === "ceo" ? "CEOs" : "Founders") +
                " · " +
                origin.employer +
                (origin.network ? " Network" : "") +
                " · "
              : active
                ? find.split(": ").slice(1).join(": ") + " · "
                : ""}
            Clear Filter ×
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
      {find === "Repeat Founders" && (
        <p>At least one founder started an earlier organization. Each company counts once.</p>
      )}
      {shown.length > 0 && !origin && (
        <div className={s.list}>
          <div className={s.labels} aria-hidden>
            <span>Rank</span>
            <span>Company</span>
            <span>Leadership</span>
            <span>Earlier Affiliations</span>
            <span>Largest Round</span>
            <span />
          </div>
          {shown.map((r) => {
            const { d, rank, people } = r,
              prior =
                find === "CEOs" || find === "CEO Repeat Founders"
                  ? [...new Set(people.flatMap((x) => x.previous.map((a) => a.employer)))]
                  : find === "Repeat Founders"
                    ? [
                        ...new Set(
                          people.flatMap((x) =>
                            x.previous.filter((y) => y.kind === "Founded").map((y) => y.employer),
                          ),
                        ),
                      ]
                    : affiliations(r);
            return (
              <button key={d.id} className={s.line} data-deal={d.id} onClick={() => p.set({ deal: d.id })}>
                <span className={s.rank}>{String(rank).padStart(2, "0")}</span>
                <span className={s.title}>
                  <b>{d.company}</b>
                  <small>{d.country ?? p.data.meta.geos[d.geo].name}</small>
                </span>
                <span className={s.person}>
                  {!people.length && corporate.has(d.companyId) ? (
                    <span className={s.absent}>Corporate Origins</span>
                  ) : (
                    summary(people, find)
                  )}
                </span>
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
          All-time membership uses each company’s largest round across the release. Period ranking applies
          market filters first. Only the largest eligible financing for each PitchBook Company ID qualifies,
          ordered by size, then latest deal date and Deal ID. Pinned answers retain their order. The selection
          includes estimates. Other financings remain in the market totals.
        </p>
        <p>
          {career.length} with a sourced prior organization, {named - career.length} with named founders only,{" "}
          {groups} with corporate origins and {rows.length - named - groups} without a verified founder or
          corporate origin. Public sources can differ from roles at closing. Unverified means no cited
          individual role here.
        </p>
        <p>
          Founder history requires a named prior organization. Repeat Founders requires an explicit founding
          role. Counts describe coverage within the ranking before the people filter. A school or a board seat
          alone does not qualify. Open a company for citations.
        </p>
      </details>
    </section>
  );
}
