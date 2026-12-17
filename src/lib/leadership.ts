import type { Deal } from "./types";
import { bySize } from "./surface";

export type Person = {
  name: string;
  role: "Founder" | "CEO" | "Co-CEO" | "Founder & CEO" | "Founder & Co-CEO";
  // Evidence for the role may be a company article or a third party's page.
  url: string;
  // Only an independently checked, canonical personal article can be a profile.
  wikipedia?: { url: string; listedAs?: string };
  previous: { employer: string; url: string }[];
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
export function leadershipSources(people: Person[]) {
  const sources = new Map<string, Set<string>>();
  function add(url: string, claim: string) {
    const claims = sources.get(url) ?? new Set<string>();
    claims.add(claim);
    sources.set(url, claims);
  }
  for (const p of people) {
    add(p.url, p.name + " · " + p.role);
    for (const e of p.previous) add(e.url, p.name + " · " + e.employer);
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
            p.previous.every((x) => label(x.employer) && link(x.url))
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
        (p.previous.length ? " · " + p.previous.map((x) => x.employer).join(", ") : ""),
    )
    .join(" / ");
}
