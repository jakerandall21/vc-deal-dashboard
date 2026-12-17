import { readFileSync } from "node:fs";
const reviewed = JSON.parse(
  readFileSync(new URL("../research/career-sources.json", import.meta.url), "utf8"),
);

// Attach reviewed, public facts only to the exact personal article AND subject.
// The encrypted release supplies all company joins. No inference from a name,
// snippet, referral, school, or common corporate parent.
export function attachCareers(seed, sources = reviewed) {
  const result = structuredClone(seed);
  const people = result.companies.flatMap((c) => c.people);
  for (const [slug, { subject, ...groups }] of Object.entries(sources)) {
    const url = "https://en.wikipedia.org/wiki/" + slug;
    const matches = people.filter((p) => p.wikipedia?.url === url && p.name === subject);
    if (matches.length !== 1)
      throw Error("Career subject changed or ambiguous. Review its identity and timeline.");
    const person = matches[0];
    for (const [kind, names] of Object.entries(groups)) {
      if (!["Worked", "Founded", "Internship"].includes(kind) || !Array.isArray(names) || !names.length)
        throw Error("Invalid career evidence");
      for (const employer of names) {
        if (
          typeof employer !== "string" ||
          !employer.trim() ||
          person.previous.some((x) => x.employer === employer)
        )
          throw Error("Repeated or missing career evidence");
        person.previous.push({ employer, url, kind });
      }
    }
  }
  return result;
}
