// Public claims are joined by a one-way company key. Ranking and financial
// records never enter the supplement. A changed subject requires fresh review.
import { createHash } from "node:crypto";
export const digest = (text) => createHash("sha256").update(text).digest("hex");
export const subject = (companyId) => digest("atlas/company/" + companyId);

export function combineEvidence(seed, deals, evidence, edition) {
  if (
    !evidence ||
    digest(JSON.stringify(evidence)) !== edition ||
    evidence.version !== 1 ||
    !Array.isArray(evidence.records) ||
    !evidence.records.length ||
    !/^\d{4}-\d\d-\d\d$/.test(evidence.checked)
  )
    throw Error("Unreviewed edition");
  const book = structuredClone(seed);
  const profiles = new Map(book.companies.map((c) => [c.companyId, c]));
  const byKey = new Map(deals.filter((d) => d.companyId).map((d) => [subject(d.companyId), d.companyId]));
  const seen = new Set();
  book.edition = edition;
  book.checked = evidence.checked;
  book.origins = [];
  for (const rec of evidence.records) {
    const companyId = byKey.get(rec.subject);
    if (!companyId || seen.has(companyId)) throw Error("Missing or repeated company in evidence");
    seen.add(companyId);
    const profile = profiles.get(companyId) ?? { companyId, people: [] };
    if (digest(JSON.stringify(profile.people.map((p) => [p.name, p.role, p.url, p.previous]))) !== rec.base)
      throw Error("Source roles have changed");
    for (const review of rec.reviews) {
      const p = profile.people.find((x) => x.name === review.name);
      const prior = p?.previous.find((x) => x.employer === review.employer && !x.kind);
      if (!prior) throw Error("Prior affiliation has drifted");
      if (review.decision === "Remove") p.previous = p.previous.filter((x) => x !== prior);
      else prior.kind = review.decision;
    }
    const names = new Set();
    for (const { name, roleUrl, previous } of rec.founders) {
      if (!name || !roleUrl || names.has(name)) throw Error("Duplicate or incomplete founder evidence");
      names.add(name);
      let person = profile.people.find((x) => x.name === name);
      if (!person) {
        person = { name, role: "Founder", url: roleUrl, previous: [] };
        profile.people.push(person);
      } else if (!person.role.includes("Founder")) {
        person.founderUrl = roleUrl;
        person.role = "Founder & " + person.role;
      } else if (person.url !== roleUrl) person.founderUrl = roleUrl;
      for (const { employer, kind, url } of previous) {
        if (!employer || !kind || !url || person.previous.some((x) => x.employer === employer))
          throw Error("Duplicate or incomplete history");
        person.previous.push({ employer, kind, url });
      }
    }
    if (rec.origin) {
      if (profile.people.some((p) => p.role.includes("Founder")))
        throw Error("Conflicting founding evidence");
      book.origins.push({ companyId, url: rec.origin });
    }
    if (profile.people.length && !profiles.has(companyId)) {
      profiles.set(companyId, profile);
      book.companies.push(profile);
    }
  }
  for (const c of book.companies)
    for (const p of c.people) {
      // Never infer cross-company identity from a person's name.
      p.personId = digest("atlas/person/" + (p.wikipedia?.url ?? subject(c.companyId) + "/" + p.name));
    }
  return book;
}
