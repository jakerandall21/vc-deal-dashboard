import type { Deal } from "./types";
import { bySize } from "./surface";

export type Person = {
  name: string;
  role: "Founder" | "CEO" | "Co-CEO" | "Founder & CEO" | "Founder & Co-CEO";
  url: string;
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
