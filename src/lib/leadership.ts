import type { Deal } from "./types";
import { bySize } from "./surface";

export type Person = {
  personId?: string;
  founderUrl?: string;
  name: string;
  role: "Founder" | "CEO" | "Co-CEO" | "Founder & CEO" | "Founder & Co-CEO";
  // Evidence for the role may be a company article or a third party's page.
  url: string;
  // Only an independently checked, canonical personal article can be a profile.
  wikipedia?: { url: string; listedAs?: string };
  previous: { employer: string; url: string; kind?: "Worked" | "Founded" | "Internship" }[];
  linkedin?: string;
};
export type LeadershipBook = {
  edition?: string;
  origins?: { companyId: string; url: string }[];
  checked: string;
  receipt: string;
  companies: { companyId: string; people: Person[] }[];
  release: string;
  ids: string[];
};
export type PeopleFilter = {
  role: "founder" | "ceo" | "all";
  companyId?: string;
  employer?: string;
  network?: boolean;
  cohort?: Cohort;
  relation?: "Worked" | "Founded" | "Internship";
  name?: string;
};
export const keyOf = (s: string) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
export function articleTitle(url: string) {
  if (!/^https:\/\/(?:en|zh)\.wikipedia\.org\/wiki\/[^?#/\\\s]+$/.test(url)) return null;
  try {
    const title = decodeURIComponent(url.split("/wiki/")[1]).replaceAll("_", " ");
    return /[:/#?\\\u0000-\u001f]/.test(title) || /disambiguation|消歧义/i.test(title) ? null : title;
  } catch {
    return null;
  }
}

// Never synthesize a URL from a name. Reject even authentic Wikipedia links
// if the reviewed biography is missing or the article subject has changed.
export function biography(p: Person) {
  const bio = p.wikipedia;
  if (!bio || typeof bio.url !== "string") return null;
  const title = articleTitle(bio.url)?.replace(/ \([^()]+\)$/, "");
  const subject = bio.listedAs ?? p.name;
  return title && typeof subject === "string" && keyOf(title) && keyOf(title) === keyOf(subject)
    ? bio.url
    : null;
}
export function affiliationLabel(x: Person["previous"][number]) {
  return x.kind === "Worked"
    ? "Worked at " + x.employer
    : x.kind === "Founded"
      ? "Founded " + x.employer
      : x.kind === "Internship"
        ? "Interned at " + x.employer
        : x.employer;
}
export function leadershipSources(people: Person[]) {
  const sources = new Map<string, Set<string>>();
  function add(url: string, claim: string) {
    const claims = sources.get(url) ?? new Set<string>();
    claims.add(claim);
    sources.set(url, claims);
  }
  for (const p of people) {
    add(p.url, p.name + " · " + (p.founderUrl ? p.role.replace("Founder & ", "") : p.role));
    if (p.founderUrl) add(p.founderUrl, p.name + " · Founder");
    for (const e of p.previous) add(e.url, p.name + " · " + affiliationLabel(e));
  }
  return [...sources].map(([url, claims]) => {
    const title = articleTitle(url);
    return {
      url,
      label: title ? title + " · Wikipedia" : new URL(url).hostname.replace(/^www\./, ""),
      claims: [...claims],
    };
  });
}
export function topCompanies(records: Deal[]) {
  const seen = new Set<string>(),
    result: Deal[] = [];
  for (const d of [...records].sort(bySize)) {
    if (!d.companyId || seen.has(d.companyId)) continue;
    seen.add(d.companyId);
    result.push(d);
    if (result.length === 250) break;
  }
  return result;
}
export function validBook(book: LeadershipBook, release: string, ranked: Deal[], history: Deal[] = ranked) {
  try {
    if (
      book.release !== release ||
      book.ids.length !== ranked.length ||
      !ranked.length ||
      book.ids.some((id, i) => id !== ranked[i].id) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(book.checked) ||
      !/^[a-f0-9]{64}$/.test(book.receipt)
    )
      return false;
    const subjects = new Map<string, string>();
    const seen = new Set(),
      companies = new Map(history.filter((d) => d.companyId).map((d) => [d.companyId, d]));
    const link = (s: string) => {
      const u = new URL(s);
      return (
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        !u.port &&
        !u.search &&
        !/^(localhost|[0-9.]+)$/.test(u.hostname) &&
        !u.hash &&
        u.hostname.includes(".")
      );
    };
    if (book.edition !== undefined && !/^[a-f0-9]{64}$/.test(book.edition)) return false;
    const origins = new Set<string>();
    for (const o of book.origins ?? []) {
      if (!companies.has(o.companyId) || origins.has(o.companyId) || !link(o.url)) return false;
      origins.add(o.companyId);
    }
    const label = (s: string) => typeof s === "string" && s.trim().length > 0 && s.length < 150;
    return (
      Array.isArray(book.companies) &&
      book.companies.length > 0 &&
      book.companies.every((c) => {
        if (seen.has(c.companyId) || !companies.has(c.companyId) || !c.people.length) return false;
        seen.add(c.companyId);
        const names = new Set();
        return c.people.every((p) => {
          if (
            !label(p.name) ||
            (origins.has(c.companyId) && p.role.includes("Founder")) ||
            (p.founderUrl !== undefined && (!link(p.founderUrl) || !p.role.includes("Founder"))) ||
            (p.personId !== undefined && !/^[a-f0-9]{64}$/.test(p.personId)) ||
            names.has(keyOf(p.name)) ||
            !link(p.url) ||
            !["Founder", "CEO", "Co-CEO", "Founder & CEO", "Founder & Co-CEO"].includes(p.role) ||
            (p.linkedin !== undefined &&
              !/^https:\/\/(?:www\.)?linkedin\.com\/in\/[\w%-]+\/?$/i.test(p.linkedin))
          )
            return false;
          if (p.wikipedia !== undefined) {
            const url = biography(p);
            const name = keyOf(p.name);
            if (
              !url ||
              !link(url) ||
              keyOf(articleTitle(url)!.split(" (")[0]) ===
                keyOf(companies.get(c.companyId)!.company.split(" (")[0]) ||
              (subjects.has(url) && subjects.get(url) !== name)
            )
              return false;
            subjects.set(url, name);
          }
          names.add(keyOf(p.name));
          return (
            new Set(p.previous.map((x) => keyOf(x.employer))).size === p.previous.length &&
            p.previous.every(
              (x) =>
                label(x.employer) &&
                link(x.url) &&
                (x.kind === undefined || ["Worked", "Founded", "Internship"].includes(x.kind)),
            )
          );
        });
      })
    );
  } catch {
    return false;
  }
}
export type Entry = { d: Deal; rank: number; people: Person[] };
const editions = new WeakMap<LeadershipBook, Map<string, Person[]>>();
export function profileIndex(book: LeadershipBook) {
  let index = editions.get(book);
  if (!index) {
    index = new Map(book.companies.map((c) => [c.companyId, c.people]));
    editions.set(book, index);
  }
  return index;
}
// Original release winners only. Used for archive controls and receipt validation.
export function directory(book: LeadershipBook, scope: Deal[], filter?: PeopleFilter): Entry[] {
  const byId = new Map(scope.map((d) => [d.id, d])),
    index = profileIndex(book);
  const rows = book.ids.flatMap((id, i) => {
    const d = byId.get(id);
    return d ? [{ d, rank: i + 1, people: index.get(d.companyId) ?? [] }] : [];
  });
  return filter ? peopleOnly(rows, filter) : rows;
}
export function roleDetail(people: Person[]) {
  return people
    .map(
      (p) =>
        p.name +
        " · " +
        p.role +
        (p.previous.length ? " · " + p.previous.map(affiliationLabel).join(", ") : ""),
    )
    .join(" / ");
}

// Membership is fixed by the original release. Financing selection is local
// to the active market, even for a member whose largest raise was years later.
export type Cohort = "tracked" | "period";
export function leadershipCohort(
  book: LeadershipBook,
  history: Deal[],
  scope: Deal[],
  cohort: Cohort,
  pinned = false,
) {
  let candidates = scope;
  if (cohort === "tracked") {
    const winners = new Set(book.ids);
    const tracked = new Set(history.filter((d) => winners.has(d.id)).map((d) => d.companyId));
    candidates = scope.filter((d) => tracked.has(d.companyId));
  }
  const ranked = topCompanies(candidates);
  const members = new Set(ranked.map((d) => d.companyId));
  const activity = candidates.filter((d) => members.has(d.companyId));
  const index = profileIndex(book);
  if (pinned) {
    const order = new Map(scope.map((d, i) => [d.id, i]));
    ranked.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  }
  const rows = ranked.map((d, i) => ({ d, rank: i + 1, people: index.get(d.companyId) ?? [] }));
  return { rows, activity };
}

// This is an opt-in research grouping, never a claim about ownership at
// the time someone held a position. Preserve each original source label.
export const networks: Record<string, string[]> = {
  Google: [
    "Google",
    "Google Brain",
    "DeepMind",
    "Google DeepMind",
    "Google Cloud",
    "Google Life Sciences",
    "Google Flights",
  ],
};
export function priorMatch(p: Person, label: string, network = false, relation?: PeopleFilter["relation"]) {
  const names = network ? (Object.hasOwn(networks, label) ? networks[label] : []) : [label];
  return p.previous.some(
    (x) => (!relation || x.kind === relation) && names.some((name) => keyOf(x.employer) === keyOf(name)),
  );
}
export function peopleOnly(rows: Entry[], filter: PeopleFilter): Entry[] {
  return rows.flatMap((row) => {
    if (filter.companyId && filter.companyId !== row.d.companyId) return [];
    const people = row.people.filter(
      (p) =>
        (filter.role === "all" || p.role.toLowerCase().includes(filter.role)) &&
        (!filter.name || keyOf(p.name) === keyOf(filter.name)) &&
        (filter.employer
          ? priorMatch(p, filter.employer, filter.network, filter.relation)
          : !filter.relation || p.previous.some((x) => x.kind === filter.relation)),
    );
    return people.length ? [{ ...row, people }] : [];
  });
}
export function leadershipCandidates(
  book: LeadershipBook,
  history: Deal[],
  scope: Deal[],
  filter: PeopleFilter,
  ids?: string[],
) {
  let eligible = scope;
  if (ids) {
    const index = new Map(scope.map((d) => [d.id, d]));
    eligible = ids.flatMap((id) => index.get(id) ?? []);
  }
  if (filter.companyId) eligible = eligible.filter((d) => d.companyId === filter.companyId);
  return leadershipCohort(book, history, eligible, filter.cohort ?? "period", !!ids).rows;
}
export function leadershipMatches(
  book: LeadershipBook,
  history: Deal[],
  scope: Deal[],
  filter: PeopleFilter,
  ids?: string[],
) {
  return peopleOnly(leadershipCandidates(book, history, scope, filter, ids), filter);
}
export function peopleQuery(filter: PeopleFilter) {
  const prefix = filter.role === "ceo" ? "CEO " : "";
  if (filter.employer) {
    const label = filter.network
      ? (filter.relation ? filter.relation + " " : "") + "Network"
      : (filter.relation ?? "From");
    return prefix + label + ": " + filter.employer;
  }
  if (filter.name) return "Person: " + filter.name;
  if (filter.relation === "Founded") return prefix + "Repeat Founders";
  return filter.role === "ceo" ? "CEOs" : filter.role === "founder" ? "Founders" : "Sourced Roles";
}
export function originFilter(find: string): PeopleFilter | undefined {
  const m = /^(CEO )?(From|Network|(?:Worked|Founded|Internship)(?: Network)?): (.+)$/.exec(find);
  if (!m) return;
  const relation = /^(Worked|Founded|Internship)/.exec(m[2])?.[1] as PeopleFilter["relation"];
  return { role: m[1] ? "ceo" : "founder", employer: m[3], network: m[2].endsWith("Network"), relation };
}
export function screen(rows: Entry[], find: string) {
  const origin = originFilter(find);
  if (origin) return peopleOnly(rows, origin);
  if (find.startsWith("Company: ")) return rows.filter((r) => r.d.company === find.slice(9));
  if (find.startsWith("Person: ")) return peopleOnly(rows, { role: "founder", name: find.slice(8) });
  switch (find) {
    case "Repeat Founders":
      return peopleOnly(rows, { role: "founder", relation: "Founded" });
    case "CEO Repeat Founders":
      return peopleOnly(rows, { role: "ceo", relation: "Founded" });
    case "Founders":
      return peopleOnly(rows, { role: "founder" });
    case "CEOs":
      return peopleOnly(rows, { role: "ceo" });
    case "Sourced Roles":
      return peopleOnly(rows, { role: "all" });
    case "Prior Affiliations":
      return rows.filter((r) => r.people.some((p) => p.role.includes("Founder") && p.previous.length));
    case "Unverified":
      return rows.filter((r) => !r.people.length);
    default: {
      const q = keyOf(find);
      return q
        ? rows.filter(({ d, people }) =>
            [d.company, ...people.flatMap((p) => [p.name, ...p.previous.map((x) => x.employer)])].some((x) =>
              keyOf(x).includes(q),
            ),
          )
        : rows;
    }
  }
}

// Resolve the entire saved selection or withhold it. Never substitute all deals.
export function pinnedRows(scope: Deal[], ids: string[]) {
  const byId = new Map(scope.map((d) => [d.id, d]));
  if (!ids.length || new Set(ids).size !== ids.length || ids.some((id) => !byId.has(id))) return null;
  return ids.map((id) => byId.get(id)!);
}
