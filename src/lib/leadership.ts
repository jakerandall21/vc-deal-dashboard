import type { Deal } from "./types";
import { bySize } from "./surface";

export type Person = {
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
    add(p.url, p.name + " · " + p.role);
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
export function validBook(book: LeadershipBook, release: string, ranked: Deal[]) {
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
      companies = new Map(ranked.map((d) => [d.companyId, d]));
    const link = (s: string) => {
      const u = new URL(s);
      return (
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        !u.port &&
        !u.search &&
        !u.hash &&
        u.hostname.includes(".")
      );
    };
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
                (x.kind === undefined ||
                  (["Worked", "Founded", "Internship"].includes(x.kind) && x.url === biography(p))),
            )
          );
        });
      })
    );
  } catch {
    return false;
  }
}
export function directory(book: LeadershipBook, scope: Deal[], filter?: PeopleFilter) {
  const byId = new Map(scope.map((d) => [d.id, d]));
  const profiles = new Map(book.companies.map((c) => [c.companyId, c.people]));
  return book.ids.flatMap((id, i) => {
    const d = byId.get(id);
    if (!d || (filter?.companyId && d.companyId !== filter.companyId)) return [];
    const people = (profiles.get(d.companyId) ?? []).filter(
      (p) =>
        !filter ||
        ((filter.role === "all" || p.role.toLowerCase().includes(filter.role)) &&
          (!filter.name || keyOf(filter.name) === keyOf(p.name)) &&
          (!filter.employer || p.previous.some((e) => keyOf(e.employer) === keyOf(filter.employer!)))),
    );
    return filter && !people.length ? [] : [{ d, rank: i + 1, people }];
  });
}
export type Entry = ReturnType<typeof directory>[number];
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
  const winners = new Set(book.ids);
  const tracked = new Set(history.filter((d) => winners.has(d.id)).map((d) => d.companyId));
  const candidates = cohort === "tracked" ? scope.filter((d) => tracked.has(d.companyId)) : scope;
  const ranked = topCompanies(candidates);
  const members = new Set(ranked.map((d) => d.companyId));
  const activity = candidates.filter((d) => members.has(d.companyId));
  const index = new Map(book.companies.map((c) => [c.companyId, c.people]));
  const order = new Map(scope.map((d, i) => [d.id, i]));
  if (pinned) ranked.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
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
export function priorMatch(p: Person, label: string, network = false) {
  const names = network ? (Object.hasOwn(networks, label) ? networks[label] : []) : [label];
  return p.previous.some((x) => names.some((name) => keyOf(x.employer) === keyOf(name)));
}
export function peopleOnly(rows: Entry[], filter: PeopleFilter): Entry[] {
  return rows.flatMap((row) => {
    if (filter.companyId && filter.companyId !== row.d.companyId) return [];
    const people = row.people.filter(
      (p) =>
        (filter.role === "all" || p.role.toLowerCase().includes(filter.role)) &&
        (!filter.name || p.name === filter.name) &&
        (!filter.employer || priorMatch(p, filter.employer, filter.network)),
    );
    return people.length ? [{ ...row, people }] : [];
  });
}
export function leadershipMatches(
  book: LeadershipBook,
  history: Deal[],
  scope: Deal[],
  filter: PeopleFilter,
  ids?: string[],
) {
  const selection = new Set(ids);
  const { rows } = leadershipCohort(
    book,
    history,
    ids ? scope.filter((d) => selection.has(d.id)) : scope,
    "tracked",
  );
  return peopleOnly(rows, filter);
}

export function peopleQuery(filter: PeopleFilter) {
  if (filter.employer)
    return (
      (filter.role === "ceo" ? "CEO " : "") + (filter.network ? "Network: " : "From: ") + filter.employer
    );
  if (filter.name) return "Person: " + filter.name;
  return filter.role === "ceo" ? "CEOs" : filter.role === "founder" ? "Founders" : "Sourced Roles";
}
export function originFilter(find: string): PeopleFilter | undefined {
  const m = /^(CEO )?(From|Network): (.+)$/.exec(find);
  if (m) return { role: m[1] ? "ceo" : "founder", employer: m[3], network: m[2] === "Network" };
}
export function screen(rows: Entry[], find: string) {
  const origin = originFilter(find);
  if (origin) return peopleOnly(rows, origin);
  if (find.startsWith("Company: ")) return rows.filter((r) => r.d.company === find.slice(9));
  if (find.startsWith("Person: ")) return peopleOnly(rows, { role: "founder", name: find.slice(8) });
  switch (find) {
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
