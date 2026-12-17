import test from "node:test";
import assert from "node:assert/strict";
import { combineEvidence, subject, digest } from "../scripts/founder-evidence.mjs";
import {
  leadershipSources,
  screen,
  validBook,
  leadershipCohort,
  leadershipCandidates,
} from "../work/atlas-test/leadership.js";

const checked = "2026-12-17",
  source = "https://example.org/leadership",
  founding = "https://example.org/history";
const row = (id, companyId, size) => ({
  id,
  companyId,
  size,
  date: "2026-11-30",
  company: "Issuer " + companyId,
});
const archive = [row("older", "a", 400), row("other", "c", 300)];
const period = [row("smaller", "a", 100), row("recent", "b", 200)];
const all = [...archive, ...period];
const seed = {
  release: "synthetic",
  receipt: "f".repeat(64),
  ids: archive.map((r) => r.id),
  checked,
  companies: [{ companyId: "a", people: [{ role: "CEO", name: "Founder A", url: source, previous: [] }] }],
};
const founder = {
  name: "Founder A",
  roleUrl: founding,
  previous: [{ employer: "Alpha", kind: "Founded", url: founding }],
};
function artifact() {
  return {
    checked,
    version: 1,
    records: ["a", "b", "c"].map((id) => ({
      subject: subject(id),
      base: digest(JSON.stringify(id === "a" ? [["Founder A", "CEO", source, []]] : [])),
      reviews: [],
      founders: id === "c" ? [] : [structuredClone(founder)],
      origin: id === "c" ? source : null,
    })),
  };
}
const build = (a = artifact(), hash = digest(JSON.stringify(a))) => combineEvidence(seed, all, a, hash);
const valid = (book) => validBook(book, seed.release, archive, all);
test("Cohorts link by company, rank within scope, and preserve both role citations", () => {
  const b = build();
  assert.ok(valid(b));
  assert.equal(validBook(b, seed.release, archive), false);
  const rows = leadershipCohort(b, all, period, "period").rows;
  assert.deepEqual(
    rows.map((r) => r.d.id),
    ["recent", "smaller"],
  );
  assert.deepEqual(
    leadershipCandidates(b, all, period, { role: "founder", cohort: "tracked" }).map((r) => r.d.id),
    ["smaller"],
  );
  assert.equal(screen(rows, "Repeat Founders").length, 2);
  assert.equal(screen(rows, "Worked: Alpha").length, 0);
  assert.notEqual(rows[0].people[0].personId, rows[1].people[0].personId);
  assert.deepEqual(
    leadershipSources(rows[1].people).map((s) => s.url),
    [source, founding],
  );
  assert.equal(rows[1].people[0].role, "Founder & CEO");
  assert.equal(seed.companies[0].people[0].role, "CEO");
});
test("Reject an edited edition, role drift, unknown company, duplicate evidence and contradictory formation", () => {
  const a = artifact(),
    hash = digest(JSON.stringify(a));
  a.records[1].founders[0].name = "Changed";
  assert.throws(() => build(a, hash), /Unreviewed/);
  for (const patch of [
    (r) => (r.subject = subject("absent")),
    (r) => (r.subject = subject("a")),
    (r) => (r.base = "a".repeat(64)),
    (r) => r.founders.push(founder),
    (r) => r.founders[0].previous.push(founder.previous[0]),
    (r) => (r.origin = source),
    (r) => r.reviews.push({ name: "Other", employer: "Unknown", decision: "Worked" }),
  ]) {
    const a = artifact();
    patch(a.records[1]);
    assert.throws(() => build(a));
  }
});
test("Corporate evidence never becomes a personal profile or a qualifying career", () => {
  const b = build();
  const rows = leadershipCohort(b, all, archive, "period").rows;
  assert.equal(screen(rows, "Prior Affiliations").length, 1);
  assert.equal(rows[1].people.length, 0);
  for (const url of [
    "https://example.com/?to=private",
    "javascript:alert(1)",
    "http://example.com",
    "https://localhost/",
  ]) {
    assert.equal(valid({ ...b, origins: [{ companyId: "c", url }] }), false);
    const copy = structuredClone(b);
    copy.companies[0].people[0].founderUrl = url;
    assert.equal(valid(copy), false);
  }
});
