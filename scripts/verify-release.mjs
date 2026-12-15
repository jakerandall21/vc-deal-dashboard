import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(import.meta.url);

// Keep customer records, names and financial values out of errors and logs.
export function verify(input, lib) {
  const { meta, deals } = input;
  const { ledger, auditCoverage, auditCubes, validateRows, sum, equal, totalRows } = require(
    resolve(lib, "ledger.js"),
  );
  const { scenarioChecks, project } = require(resolve(lib, "surface.js"));
  const { software, themes } = require(resolve(lib, "classification.js"));
  const { investorIndex, parties, participants } = require(resolve(lib, "research.js"));
  const { themeBook, softwareEvidence, mix } = require(resolve(lib, "signals.js"));
  const check = (ok, label) => {
    if (!ok) throw Error(label);
  };
  validateRows(meta, deals);
  const { issues, gaps } = auditCoverage(input);
  check(!issues.length && !auditCubes(input).length, "Source mismatch");
  check(
    meta.checks.every((x) => x.status !== "fail"),
    "Failed source check",
  );
  const sw = meta.leaves.find((x) => software(meta, x.id));
  check(sw, "Software leaf missing");
  const to = meta.months.length - 1;
  const f = {
    from: Math.max(0, to - 11),
    to,
    gran: "month",
    measure: "cap",
    leaf: null,
    branch: null,
    geo: null,
    stage: null,
    band: null,
  };
  const primary = scenarioChecks(input, f),
    full = scenarioChecks(input, { ...f, from: 0 });
  const scenarios = [...primary, ...full];
  let count = 0;
  for (const { lens, window, issues } of scenarios) {
    check(!issues.length, "Exclusion mismatch");
    const data = project(input, window, lens);
    const l = ledger(data, window);
    const leaf = ledger(data, { ...window, leaf: sw.id, branch: sw.branch });
    check(equal(sum(softwareEvidence(leaf.rows)), leaf.recorded), "Software evidence");
    const books = themes.map((t) => themeBook(l, t.id));
    for (const [i, book] of books.entries()) {
      check(book.valid && equal(book.matched, book.overlap[i].all), "Theme coverage");
      for (const [j, overlap] of book.overlap.entries())
        check(equal(overlap.shared, books[j].overlap[i].shared), "Asymmetric overlap");
      check(equal(sum(mix(meta, book.known)), book.matched), "Industry mismatch");
      count++;
    }
    const index = investorIndex(l.rows);
    for (const lead of [false, true]) {
      const set = new Map();
      for (const x of index.values()) {
        const ds = lead ? x.leads : x.rounds;
        check(new Set(ds.map((d) => d.id)).size === ds.length, "Repeated name");
        for (const d of ds) set.set(d.id, d);
      }
      check(
        equal(
          totalRows([...set.values()]),
          totalRows(l.rows.filter((d) => (lead ? parties(d.leads).length : participants(d).length))),
        ),
        "Investor coverage",
      );
    }
  }
  return {
    sourcePassed: meta.checks.filter((c) => c.status === "pass").length,
    sourceTotal: meta.checks.length,
    defaultScenarios: primary.length,
    historyScenarios: full.length,
    themeChecks: count,
    softwareChecks: scenarios.length,
    investorChecks: 2 * scenarios.length,
    stageGaps: gaps.length,
  };
}
