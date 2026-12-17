import { peopleOnly } from "./leadership";
import { type Answer } from "./ask";
import { executePlan, retrievalMode } from "./answerWithSearch";
import { validSnapshot, type AnswerSnapshot } from "./answerSnapshot";
import { normalize, retrievalVersion } from "./askSearch";
import { taxonomyVersion } from "./classification";
import { auditAnswer, sourceCells } from "./askEvidence";
import type { Data } from "./ledger";
import type { Gaps } from "./intelligence";
import { saveView } from "./research";
import { AskError } from "./askPeriod";

// Pure answer() uses the local product ranker without the asynchronous wrapper.
function mode(a: Answer) {
  const { topic, entity, similar } = a.plan;
  const retrieval = retrievalMode(a);
  return retrieval === "exact" &&
    topic &&
    !a.plan.field &&
    !entity &&
    !similar &&
    topic !== "AI Infrastructure"
    ? "local"
    : retrieval;
}

// Object key order may change when stored. Array order is meaningful for rank and citations.
function canonical(_key: string, value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const obj = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(obj)
      .sort()
      .map((k) => [k, obj[k]]),
  );
}
function roleEvidence(person: import("./leadership").Person) {
  const copy = { ...person };
  delete copy.wikipedia;
  return copy;
}

async function fingerprint(data: Data, a: Answer) {
  const proof = auditAnswer(data, a);
  if (!proof.valid) throw new AskError("This result needs a fresh source check.");
  const s = a.selection;
  const seen = new Set([
    ...s.ids,
    ...s.priorIds,
    ...s.excludedIds,
    ...s.matchedIds,
    ...s.priorMatchedIds,
    ...a.related.flatMap((l) => l.ids ?? []),
  ]);
  // Hash the resolved inputs as well as the outputs. Never persist the rows.
  // A peer search excludes the reference issuer from the results. Its records
  // still supply the query terms and must be bound to the saved answer.
  const reference = a.plan.similar ? normalize(a.plan.topic) : undefined;
  const backing = (data.history ?? data.deals ?? []).filter(
    (r) => seen.has(r.id) || (reference && r.m <= a.plan.f.to && normalize(r.company) === reference),
  );
  // Investor lines omit people. Bind the roles that admitted the selected
  // companies, including separate founder sources, on both sides of the cut.
  const roleProof = [];
  if (a.plan.people && a.plan.kind === "investors" && data.leadership) {
    const people = new Map(data.leadership.companies.map((c) => [c.companyId, c.people]));
    const rows = backing.map((d, rank) => ({ d, rank, people: people.get(d.companyId) ?? [] }));
    roleProof.push(peopleOnly(rows, a.plan.people).map((r) => [r.d.id, r.people.map(roleEvidence)]));
  }
  // Equal and opposite source revisions can preserve a headline total.
  const cells = [proof.book.current, proof.book.previous].flatMap((side) => {
    if (!side) return [];
    const entries = sourceCells(data, side.cut);
    if (a.plan.kind === "industries") entries.push(...sourceCells(data, side.cut, true));
    return entries.map((c) => [c.source, c.index, c.month, c.dimensions, c.n, c.cap]);
  });
  const raw = JSON.stringify(
    [
      "atlas-calculation-1",
      taxonomyVersion,
      mode(a) === "exact" ? "atlas-search-2" : retrievalVersion,
      mode(a),
      a.plan,
      s,
      a.now,
      a.then,
      a.valuation,
      // Profile navigation is supplemental. Keep role and affiliation evidence
      // in the proof while allowing saved answers to gain new biography links.
      a.plan.people
        ? a.lines.map((line) => ({
            ...line,
            people: line.people?.map(roleEvidence),
          }))
        : a.lines,
      ...roleProof,
      a.related,
      a.facts,
      a.preliminary,
      a.coverage,
      a.comparison,
      a.headline,
      a.insight,
      a.basis,
      backing,
      cells,
    ],
    canonical,
  );
  const result = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return [...new Uint8Array(result)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
export async function fixedAnswer(data: Data, a: Answer, name: string) {
  const { meta } = data;
  const { f } = a.plan;
  const params = new URLSearchParams({ ms: f.measure });
  const compare = f.compareFrom != null && f.compareFrom >= 0 ? f.compareFrom : undefined;
  if (compare !== undefined) params.set("compare", meta.months[compare]);
  const snapshot: AnswerSnapshot = {
    version: 1,
    calendarStart: meta.months[0],
    release: meta.runId,
    plan: JSON.parse(JSON.stringify(a.plan)),
    retrieval: mode(a),
    digest: await fingerprint(data, a),
  };
  if (!validSnapshot(snapshot))
    throw new AskError("This selection is too large or complex to save. Try a shorter list.");
  return { ...saveView(name, params.toString(), meta, { ...f, compareFrom: compare }, false), snapshot };
}
export async function replay(data: Data, gaps: Gaps, snapshot: AnswerSnapshot) {
  if (
    !validSnapshot(snapshot) ||
    snapshot.release !== data.meta.runId ||
    snapshot.calendarStart !== data.meta.months[0]
  )
    throw new AskError("The release that produced this answer is unavailable.");
  const result = await executePlan(data, gaps, snapshot.plan, snapshot.retrieval);
  if ((await fingerprint(data, result)) !== snapshot.digest)
    throw new AskError("The sources or results have changed. This saved answer was withheld.");
  return result;
}
