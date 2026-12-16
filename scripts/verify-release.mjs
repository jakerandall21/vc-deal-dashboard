import { createRequire } from "node:module";
import { verifyCuts, verifyWindows } from "./reference.mjs";
import { resolve } from "node:path";
const require = createRequire(import.meta.url);

// Rebuild the displayed months directly from raw pivot columns and deal IDs.
// The observer supplies only the chart and its checks against the two ledgers.
export function verifyMarketHistory({ meta, cubes, deals }, f, sw, observe) {
  const insist = (ok) => {
    if (!ok) throw Error("Market history differs from source");
  };
  const stats = { scenarios: 0, months: 0, companyMonths: 0, windows: 0, withheld: 0 };
  const floor = meta.bands.findIndex((b) => b.id === "ge100");
  const sorted = [...deals].sort(
    (a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
  );
  const keyOf = (d) => (d.companyId ? "company/" + d.companyId : "deal/" + d.id);
  const first = sorted.find((d) => d.companyId) ?? sorted[0];
  const omit = first ? [...new Set([keyOf(first), "deal/" + first.id])] : [];
  const other = sorted.find((d) => keyOf(d) !== keyOf(first));
  if (other) omit.push("deal/" + other.id);
  const custom = sorted.filter((d) => d === first || d === other || (first.companyId && d.companyId === first.companyId));
  const lenses = ["all", "top10", "top50", "b1", "m500", "m100", ...(omit.length ? ["custom"] : [])];
  const amounts = () => meta.months.map(() => ({ cap: 0, n: 0 }));
  const cents = (x) => Math.round(x * 1e8);
  const same = (a, b) => a?.n === b.n && Number.isSafeInteger(b.cap) && a.cap === b.cap / 1e8;
  // A three-month year-over-year cut leaves months outside and between the windows.
  const customDates = f.to >= 14 ? { from: f.to - 2, compareFrom: f.to - 14 } : {};
  for (const [cube, dims] of [
    [cubes.is, {}],
    [cubes.ig, { leaf: sw.id, branch: sw.branch, geo: 0, ...customDates }],
    [cubes.it, { branch: sw.branch, stage: 0 }],
    [cubes.tgs, { geo: 0, band: floor }],
    [cubes.is, { band: meta.bands.findIndex((b) => b.id !== "ge100") }],
  ]) {
    const scope = { ...f, ...dims };
    const inside = (leaf, stage, geo, band) =>
      (!scope.leaf || meta.leaves[leaf].id === scope.leaf) &&
      (!scope.branch || meta.leaves[leaf].branch === scope.branch) &&
      (scope.stage === null || stage === scope.stage) &&
      (scope.geo === null || geo === scope.geo) &&
      (scope.band === null || band === scope.band);
    const gross = amounts();
    for (let i = 0; i < cube.m.length; i++) {
      if (!inside(cube.leaf?.[i], cube.stage?.[i], cube.geo?.[i], cube.band?.[i])) continue;
      gross[cube.m[i]].n += cube.n[i];
      gross[cube.m[i]].cap += cents(cube.cap[i]);
    }
    const rows = sorted.filter((d) => inside(d.leaf, d.stage, d.geo, floor));
    const length = scope.to - scope.from + 1;
    const starts = [scope.from, scope.compareFrom ?? scope.from - length].filter((m) => m >= 0);
    for (const lens of lenses) {
      const cut = lens === "custom" ? { ...scope, omit } : scope;
      const limit = lens === "top10" ? 10 : lens === "top50" ? 50 : 0;
      const threshold = { b1: 1000, m500: 500, m100: 100 }[lens] ?? Infinity;
      // Rank worldwide once per window, before applying any dimension.
      const removed = limit
        ? starts.flatMap((m) => sorted.filter((d) => d.m >= m && d.m < m + length).slice(0, limit))
        : lens === "custom" ? custom : sorted.filter((d) => d.size >= threshold);
      const ids = new Set(removed.map((d) => d.id));
      const gaps = new Set(removed.filter((d) => d.stage === null).map((d) => d.m));
      const pick = rows.find((d) => !ids.has(d.id)) ?? first;
      const key = pick ? keyOf(pick) : null;
      const trace = key && (scope.band === null || scope.band === floor) ? amounts() : null;
      const expected = gross.map((v) => ({ ...v }));
      for (const d of rows) {
        if (ids.has(d.id)) {
          expected[d.m].n--;
          expected[d.m].cap -= cents(d.size);
        } else if (trace && keyOf(d) === key) {
          trace[d.m].n++;
          trace[d.m].cap += cents(d.size);
        }
      }
      const { points, fits } = observe(cut, lens, key);
      insist(points.length === meta.months.length);
      meta.months.forEach((month, m) => {
        const p = points[m];
        insist(p?.month === month && p.preliminary === (month >= meta.preliminaryFrom));
        if (scope.stage !== null && gaps.has(m)) {
          insist(p.total === null && p.company === null);
          stats.withheld++;
        } else {
          insist(same(p.total, expected[m]) && (trace ? same(p.company, trace[m]) : p.company === null));
          if (trace) stats.companyMonths++;
        }
        stats.months++;
      });
      for (const from of starts) {
        const to = from + length - 1;
        if (points.slice(from, to + 1).some((p) => p.total === null)) continue;
        insist(fits({ ...cut, from, to }, trace ? key : null));
        stats.windows++;
      }
      stats.scenarios++;
    }
  }
  return stats;
}

// Keep customer records, names and financial values out of errors and logs.
export function verify(input, lib) {
  const { meta, deals } = input;
  const {
    ledger,
    auditBounds,
    auditCoverage,
    auditCubes,
    validateRows,
    splitLeaf,
    rowScope,
    sum,
    equal,
    totalRows,
  } = require(resolve(lib, "ledger.js"));
  const { scenarioChecks, project } = require(resolve(lib, "surface.js"));
  const { software, themes } = require(resolve(lib, "classification.js"));
  const { investorIndex, parties, participants } = require(resolve(lib, "research.js"));
  const { themeBook, softwareEvidence, mix, investorHistory } = require(resolve(lib, "signals.js"));
  const { indexHistory, evidenceBook, sensitivity } = require(resolve(lib, "evidence.js"));
  const check = (ok, label) => {
    if (!ok) throw Error(label);
  };
  validateRows(meta, deals);
  const { issues, gaps } = auditCoverage(input);
  check(!issues.length && !auditCubes(input).length, "Source mismatch");
  check(
    Array.isArray(meta.checks) &&
      meta.checks.length > 0 &&
      meta.checks.every((x) => ["pass", "flag"].includes(x.status)),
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
  const floor = meta.bands.findIndex((b) => b.id === "ge100");
  let stageChecks = 0;
  for (const gap of gaps) {
    for (const band of [null, floor])
      for (const geo of [null, gap.geo]) {
        const cut = { ...f, from: gap.m, to: gap.m, stage: gap.stage, geo, band };
        const book = ledger(input, cut, gaps);
        check(book.stageGap.n > 0 && book.low && (band === null || !book.low.n), "Stage difference");
        for (const t of themes) {
          const result = themeBook(book, t.id);
          check(result.valid && equal(result.residual, book.low), "Stage allocation");
          stageChecks++;
        }
      }
  }
  const primary = scenarioChecks(input, f),
    full = scenarioChecks(input, { ...f, from: 0 });
  const { validateFilings } = require(resolve(lib, "financing.js"));
  const filings = input.publicSet ? validateFilings(input.publicSet).filings : [];
  const evidenceIndex = indexHistory(deals, filings);
  check(
    new Set([...evidenceIndex.sec.values()].map((x) => x.filing.accession)).size === evidenceIndex.sec.size,
    "Double-counted SEC offering",
  );
  const complete = evidenceBook(ledger(input, { ...f, from: 0 }), meta, evidenceIndex);
  const flagged = complete.items.filter((x) => x.flags.mismatch);
  const rollup = (rows) => ({
    total: rows.length,
    public: rows.filter((x) => x.flags.public).length,
    filings: rows.filter((x) => x.flags.filing).length,
    issuer: rows.filter((x) => x.flags.sources).length,
    terms: rows.filter((x) => x.flags.structure).length,
    soldNearSize: rows.filter((x) => x.context.link?.sold).length,
    soldNearChange: rows.filter((x) => x.context.link?.delta).length,
    paired: rows.filter((x) => x.price.implied !== null).length,
    split: rows.filter((x) => x.context.split).length,
    exactSplit: rows.filter((x) => x.context.split && Math.abs(x.context.split.total - x.d.size) < 1e-6)
      .length,
    debtAmount: rows.filter((x) =>
      x.context.components.some((c) => c.fits && !c.equity && !/secondary/i.test(c.text)),
    ).length,
    debtText: rows.filter((x) => x.context.mentions.some((m) => m.label === "Debt")).length,
    tagged: rows.filter((x) => x.context.mentions.length).length,
    fileAndIssuer: rows.filter((x) => x.flags.filing && x.flags.sources).length,
    debt: rows.filter((x) => x.context.cues.includes("Debt")).length,
    secondary: rows.filter((x) => x.context.cues.includes("Secondary")).length,
    multiClose: rows.filter((x) => x.context.cues.includes("Tranche")).length,
    numberOnly: rows.filter((x) => x.context.level === "numeric").length,
    termsOnly: rows.filter((x) => x.context.level === "language").length,
    sourceOnly: rows.filter((x) => x.context.level === "source").length,
    noClue: rows.filter((x) => x.context.level === "none").length,
    matchedComponent: rows.filter((x) => x.context.components.some((c) => c.fits)).length,
    nameVariant: rows.filter((x) => x.context.link?.variant).length,
    bridge: rows.filter((x) => x.flags.bridge).length,
    estimated: rows.filter((x) => x.flags.estimated).length,
    gaps: rows.filter((x) => x.flags.mismatch).length,
  });
  check(complete.valid && complete.amounts.largest.n === Math.min(deals.length, 50), "Incomplete evidence");
  const { coverage, coverageGroups, enrich, registryIndex, monthly, secEnd } = require(
    resolve(lib, "coverage.js"),
  );
  if (input.registry) check(input.registry.through === input.publicSet.through, "Public release mismatch");
  const extended = enrich(deals, input.registry ? registryIndex(input.registry) : undefined);
  const base = coverage(ledger(input, { ...f, from: 0 }), extended);
  check(base.valid && extended.size === deals.length, "Incomplete coverage");
  for (const { field } of base.stats)
    for (const axis of ["month", "year", "leaf"])
      check(coverageGroups(base, field, axis).valid, "Group mismatch");
  const candidates = base.rows.filter((x) => x.candidate);
  const publicCoverage = {
    companies: new Set(candidates.map((x) => x.d.companyId)).size,
    rounds: candidates.length,
    registrations: new Set(candidates.filter((x) => x.candidate.registration).map((x) => x.d.companyId)).size,
    rates: base.rows.filter((x) => x.rates).length,
    ambiguous: base.rows.filter((x) => x.issuer === "Ambiguous").length,
    checks: 0,
  };
  check(
    publicCoverage.companies === new Set(candidates.map((x) => x.candidate.cik)).size,
    "Entity collision",
  );
  const scenarios = [...primary, ...full];
  let count = 0,
    segmentPaths = 0,
    historyPaths = 0;
  const sameIds = (left, right) => {
    const ids = new Set(left.map((x) => x.id));
    return ids.size === left.length && left.length === right.length && right.every((d) => ids.has(d.id));
  };
  // Compare the rolling implementation with a fresh pass through Atlas's
  // ordinary query planner for every endpoint and every global exclusion.
  const { rollingSeries, attribution, companyChanges } = require(resolve(lib, "rolling.js"));
  const { capitalIndex, quality } = require(resolve(lib, "capital.js"));
  const { lenses } = require(resolve(lib, "surface.js"));
  const { query } = require(resolve(lib, "query.js"));
  const { structure, acceleration } = require(resolve(lib, "structure.js"));
  const { marketHistory, matchesWindow } = require(resolve(lib, "marketHistory.js"));
  const history = verifyMarketHistory(input, f, sw, (cut, lens, key) => {
    const data = project(input, cut, lens);
    const points = marketHistory(data, cut, lens, key);
    return {
      points,
      fits: (window, selected) => matchesWindow(points, window, ledger(data, window, gaps), selected),
    };
  });
  const reference = {
    ...verifyCuts(input, (cut) => query(input.cubes, meta, cut, "m")),
    ...verifyWindows(input, f, (lens, filter) => {
      const series = rollingSeries(input, filter, lens, gaps);
      const book = ledger(project(input, filter, lens), filter, gaps);
      const identity = structure(book, evidenceIndex);
      if (filter.to >= 35) {
        const speed = acceleration(input, filter, lens, gaps);
        check(speed && equal(sum(speed.rows.map((x) => x.now)), book.cur.total), "Acceleration mismatch");
      }
      check(
        !book.issues.length &&
          equal(book.cur.total, series.points.at(-1).total) &&
          equal(sum([identity.mega, identity.mid, identity.residual]), book.cur.total),
        "Structure comparison failed",
      );
      return series;
    }),
  };
  const capital = capitalIndex(deals);
  const rolling = {
    windows: 0,
    companyBridges: 0,
    bridges: 0,
    qualityRows: 0,
    scopes: 0,
    endpoints: f.from + 1,
  };
  check(capital.size === deals.length, "Quality row collision");
  const allRows = quality(deals, capital);
  check(equal(sum([allRows.marked, allRows.unmarked]), totalRows(deals)), "Quality mismatch");
  rolling.qualityRows = allRows.records.length;
  for (const lens of Object.keys(lenses)) {
    const run = rollingSeries(input, f, lens, gaps);
    check(run.points.length === f.from + 1, "Skipped calendar month");
    for (const [i, p] of run.points.entries()) {
      check(p && p.from === i && p.to === to - f.from + i, "Invalid rolling date");
      const cut = { ...f, from: i, to: p.to };
      const book = ledger(project(input, cut, lens), cut, gaps);
      check(
        !book.issues.length &&
          equal(p.total, book.cur.total) &&
          equal(p.lower, book.low) &&
          equal(p.mega, totalRows(book.rows.filter((d) => d.size >= 1000))) &&
          equal(p.middle, totalRows(book.rows.filter((d) => d.size < 1000))) &&
          sameIds(p.rows, book.rows),
        "Rolling size discrepancy",
      );
      const q = quality(p.rows, capital);
      check(equal(sum([q.marked, q.unmarked]), book.recorded), "Rolling quality discrepancy");
      for (const group of [p, p.first, p.last]) {
        const result = attribution(group);
        check(
          equal(sum([result.top, result.others, result.remainder]), group.total),
          "Round attribution discrepancy",
        );
      }
      if (i >= run.length) {
        const old = run.points[i - run.length];
        const companies = companyChanges(p, old);
        check(equal(sum([companies.change, old.total]), book.cur.total), "Company movement discrepancy");
        rolling.companyBridges++;
      }
      rolling.windows++;
      if (i) {
        const move = run.moves[i];
        check(
          move &&
            equal(move.incoming.total, book.cur.byKey.get(p.to) ?? { cap: 0, n: 0 }) &&
            equal(
              sum([move.before.total, move.incoming.total, move.reranked]),
              sum([p.total, move.outgoing.total]),
            ),
          "Window movement discrepancy",
        );
        rolling.bridges++;
      }
    }
    for (const dims of [
      { leaf: sw.id, branch: sw.branch },
      { band: floor },
      { geo: 0 },
      { leaf: sw.id, branch: sw.branch, geo: 0 },
    ]) {
      const cut = { ...f, ...dims };
      const run = rollingSeries(input, cut, lens, gaps),
        end = run.points.at(-1);
      const book = ledger(project(input, cut, lens), cut, gaps);
      check(
        end &&
          equal(end.total, book.cur.total) &&
          sameIds(end.rows, book.rows) &&
          (book.low ? run.verified && equal(book.low, end.lower) : !run.verified),
        "Rolling scope discrepancy",
      );
      rolling.scopes++;
    }
  }
  for (const gap of gaps) {
    const cut = { ...f, stage: gap.stage, geo: gap.geo, to: gap.m, from: Math.max(0, gap.m - 11) };
    const end = rollingSeries(input, cut, "all", gaps).points.at(-1);
    const book = ledger(input, cut, gaps);
    check(end && equal(end.gap, book.stageGap) && equal(end.lower, book.low), "Rolling stage discrepancy");
  }

  for (const { lens, window, issues } of scenarios) {
    check(!issues.length, "Exclusion mismatch");
    const data = project(input, window, lens);
    const l = ledger(data, window);
    const cut = { ...window, leaf: sw.id, branch: sw.branch };
    const leaf = ledger(data, cut);
    for (const selection of [l, leaf]) {
      const monthlyRows = monthly(selection, meta.months, window.from, window.to);
      check(equal(sum(monthlyRows.map((x) => x.vc)), selection.cur.total), "Monthly context mismatch");
      if (input.registry)
        check(
          monthlyRows.every(
            (x) =>
              x.rates &&
              x.rates.date.slice(0, 7) < x.month &&
              (x.month <= secEnd
                ? x.funds > 0 && x.registrations > 0
                : x.funds === null && x.registrations === null),
          ),
          "External series coverage",
        );
      check(coverage(selection, extended).valid, "Coverage mismatch");
      publicCoverage.checks += base.stats.length;
      const audit = evidenceBook(selection, meta, evidenceIndex);
      check(audit.valid, "Evidence breakdown");
      for (const n of [1, 5, 10]) {
        const adjusted = sensitivity(selection, n);
        check(
          adjusted &&
            equal(sum([adjusted.selected, adjusted.removed]), selection.cur.total) &&
            equal(sum([adjusted.global, adjusted.removed]), selection.global),
          "Selection sensitivity",
        );
      }
    }
    const softwareRows = [];
    const tagSets = themes.map((t) => new Set(themeBook(leaf, t.id).known.map((d) => d.id)));
    for (const part of splitLeaf(data, cut, leaf) ?? []) {
      if (part.residual || !part.total.n) continue;
      const rows = rowScope(leaf.rows, null, part.id);
      check(equal(totalRows(rows), part.total), "Segment drill");
      softwareRows.push(...rows);
      segmentPaths++;
      for (const [i, t] of themes.entries()) {
        const subset = rowScope(rows, t.id, null);
        const tagged = rows.filter((d) => tagSets[i].has(d.id));
        check(sameIds(subset, tagged), "Theme subset");
      }
    }
    check(sameIds(softwareRows, leaf.rows), "Segment coverage");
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
      // Rebuild the most active portfolios directly from deal records in each role.
      const active = [...index.values()]
        .map((x) => ({ name: x.name, rows: lead ? x.leads : x.rounds }))
        .filter((x) => x.rows.length)
        .sort((a, b) => b.rows.length - a.rows.length);
      for (const x of active.slice(0, 3)) {
        const history = investorHistory(l.rows, x.name, lead);
        check(sameIds(x.rows, history) && equal(totalRows(x.rows), totalRows(history)), "Investor history");
        historyPaths++;
      }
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
    reference,
    history,
    rolling,
    publicCoverage,
    sourcePassed: meta.checks.filter((c) => c.status === "pass").length,
    sourceTotal: meta.checks.length,
    defaultScenarios: primary.length,
    historyScenarios: full.length,
    themeChecks: count,
    softwareChecks: scenarios.length,
    investorChecks: 2 * scenarios.length,
    stageGaps: gaps.length,
    stageChecks,
    segmentPaths,
    historyPaths,
    filingCount: filings.length,
    matched: rollup(complete.items),
    topTen: rollup(complete.items.slice(0, 10)),
    topFifty: rollup(complete.items.slice(0, 50)),
    flags: rollup(flagged),
    short: complete.amounts.short.n,
    excess: complete.amounts.excess.n,
    nonpositive: complete.amounts.nonpositive.n,
    paired: complete.pairs.n,
    evidenceChecks: scenarios.length * 2,
    evidenceRounds: complete.amounts.all.n,
    issuerCandidates: complete.amounts.sources.n,
    priceFlags: complete.amounts.mismatch.n,
    repeatFinancings: complete.amounts.repeat.n,
    priorPricing: {
      paired: complete.amounts.repriced.n,
      higher: complete.amounts.higher.n,
      lower: complete.amounts.lower.n,
      flat: complete.amounts.flat.n,
    },
    boundsChecked: auditBounds(input).checked,
  };
}
