import { createRequire } from "node:module";
import { verifyCuts, verifyWindows } from "./reference.mjs";
import { verifyDrill } from "./verify-drill.mjs";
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

// Independent reference for both the map and the first-financing screen.
// Keep the earliest two observations per company to detect ambiguous dates.
function verifyMarketMap(input, f, gaps, { marketMap, firstRecorded, ledger, project }) {
  const { meta, deals, cubes } = input;
  const check = (ok) => {
    if (!ok) throw Error("Industry map or financing cohort differs from source");
  };
  const stats = { windows: 0, cohorts: 0, areas: 0, refused: 0 };
  const dates = new Map();
  for (const d of [...deals].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!d.companyId) continue;
    if (!dates.has(d.companyId)) dates.set(d.companyId, []);
    if (dates.get(d.companyId).length < 2) dates.get(d.companyId).push(d.date);
  }
  const classify = firstRecorded(deals);
  const floor = meta.bands.findIndex((b) => b.id === "ge100");
  const ranked = [...deals].sort(
    (a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
  );
  const cents = (x) => Math.round(x * 1e8);
  const same = (a, b) => a?.n === b.n && a.cap === b.cap / 1e8;
  const zero = () => ({ n: 0, cap: 0 });
  for (const [dims, cube, lens = "all"] of [
    [{ from: 0 }, cubes.is],
    [{}, cubes.is],
    [{ stage: 0 }, cubes.it],
    [{ geo: 0 }, cubes.ig],
    [{ band: floor }, cubes.is],
    [{ band: meta.bands.findIndex((b) => b.id !== "ge100") }, cubes.is],
    [f.to >= 14 ? { from: f.to - 2, compareFrom: f.to - 14 } : {}, cubes.is, "top10"],
  ]) {
    const cut = { ...f, ...dims };
    const data = project(input, cut, lens);
    const length = cut.to - cut.from + 1;
    const windows = [cut.from, cut.compareFrom ?? cut.from - length].filter((m) => m >= 0).map((from) => {
      const to = from + length - 1;
      const book = ledger(data, { ...cut, from, to }, gaps);
      const cells = meta.leaves.map(() => ({ total: zero(), below: zero(), largest: null }));
      const inside = (m, stage, geo, band) => m >= from && m <= to &&
        (cut.stage === null || cut.stage === stage) && (cut.geo === null || cut.geo === geo) &&
        (cut.band === null || cut.band === band);
      for (let i = 0; i < cube.m.length; i++) {
        if (!inside(cube.m[i], cube.stage?.[i], cube.geo?.[i], cube.band?.[i])) continue;
        const c = cells[cube.leaf[i]];
        c.total.n += cube.n[i];
        c.total.cap += cents(cube.cap[i]);
        if (cube === cubes.is && cube.band[i] !== floor) {
          c.below.n += cube.n[i];
          c.below.cap += cents(cube.cap[i]);
        }
      }
      const expected = new Map();
      let rank = 0;
      for (const d of ranked) {
        if (d.m < from || d.m > to) continue;
        rank++;
        if (!inside(d.m, d.stage, d.geo, floor)) continue;
        const c = cells[d.leaf];
        if (lens === "top10" && rank <= 10) {
          c.total.n--;
          c.total.cap -= cents(d.size);
          continue;
        }
        c.largest ??= d.id;
        const [first, next] = dates.get(d.companyId) ?? [];
        const status = !first ? "unknown" : d.date !== first ? "repeat" : next === first ? "tied" : "first";
        expected.set(d.id, { status, d });
      }
      const groups = classify(book.rows);
      const covered = zero();
      for (const status of ["first", "repeat", "tied", "unknown"]) {
        for (const d of groups[status]) {
          const match = expected.get(d.id);
          check(match?.status === status && match.d.companyId === d.companyId && match.d.size === d.size);
          expected.delete(d.id);
          covered.n++;
          covered.cap += cents(d.size);
        }
        stats.cohorts++;
      }
      check(!expected.size && same(book.recorded, covered));
      stats.windows++;
      return { book, cells };
    });
    const [now, old] = windows;
    for (const measure of ["cap", "n"]) {
      const columns = marketMap(data, { ...cut, measure }, now.book, old?.book ?? null);
      const pending = new Map(meta.leaves.map((l, i) => [l.id, i]));
      const total = now.book.cur.total[measure], previous = old?.book.cur.total[measure];
      let area = 0;
      for (const col of columns) {
        const branch = zero();
        for (const cell of col.cells) {
          const i = pending.get(cell.id);
          check(pending.delete(cell.id) && meta.leaves[i].branch === col.id && cell.branch === col.id);
          for (const [j, w] of windows.entries()) {
            const value = j ? cell.old : cell.now, ref = w.cells[i];
            check(same(value.total, ref.total) && (value.largest?.id ?? null) === ref.largest);
            check(cube === cubes.is ? same(value.below, ref.below) : value.below === null);
          }
          if (!old) check(cell.old === null);
          const v = now.cells[i].total;
          branch.n += v.n;
          branch.cap += v.cap;
          const fraction = total ? (measure === "n" ? v.n : v.cap / 1e8) / total : 0;
          const size = total && col.total[measure]
            ? (col.total[measure] / total) * (cell.now.total[measure] / col.total[measure]) : 0;
          check(Math.abs(size - fraction) < 1e-12);
          check(total && previous
            ? Math.abs(cell.shift - 100 * (fraction - cell.old.total[measure] / previous)) < 1e-9 && cell.shift !== null
            : cell.shift === null);
          area += size;
          stats.areas++;
        }
        check(same(col.total, branch));
      }
      check(!pending.size && Math.abs(area - Number(total > 0)) < 1e-12);
    }
  }
  for (const dims of [{ stage: 0, geo: 0 }, { geo: 0, band: floor }, { stage: 0, band: floor }]) {
    const cut = { ...f, from: 0, ...dims };
    check(marketMap(input, cut, ledger(input, cut, gaps), null) === null);
    stats.refused++;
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
    prior,
    partition,
    splitLeaf,
    rowScope,
    sum,
    equal,
    totalRows,
  } = require(resolve(lib, "ledger.js"));
  const { scenarioChecks, project } = require(resolve(lib, "surface.js"));
  const { software, themes, segments, segmentEvidence, tagEvidence } = require(resolve(lib, "classification.js"));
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
    return ids.size === left.length && left.length === right.length && right.every((d) => ids.delete(d.id));
  };
  // Compare the rolling implementation with a fresh pass through Atlas's
  // ordinary query planner for every endpoint and every global exclusion.
  const { rollingSeries, attribution, companyChanges } = require(resolve(lib, "rolling.js"));
  const { capitalIndex, quality } = require(resolve(lib, "capital.js"));
  const { lenses } = require(resolve(lib, "surface.js"));
  const { query } = require(resolve(lib, "query.js"));
  const { structure, acceleration } = require(resolve(lib, "structure.js"));
  const { marketHistory, matchesWindow } = require(resolve(lib, "marketHistory.js"));
  const { presets, windowEnding } = require(resolve(lib, "periods.js"));
  const periods = verifyPeriods(input, f, {presets, windowEnding, prior, ledger, rollingSeries});
  const { marketMap, leafMap, firstRecorded } = require(resolve(lib, "marketMap.js"));
  const map = verifyMarketMap(input, f, gaps, { marketMap, firstRecorded, ledger, project });
  const drill = verifyDrill(input, f, gaps, {
    marketMap, leafMap, ledger, partition, project, splitLeaf, rowScope, segments, themes, sw,
    segmentEvidence, tagEvidence,
  });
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
    ask: verifyAsk(input, f, gaps, lib),
    audit: verifyQuestionAudit(input, f, gaps, lib),
    reference,
    periods,
    history,
    map,
    drill,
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

// Reconstruct the time axis from raw industry × size cents, independently
// of the dashboard query, period selection, and rolling-window functions.
export function verifyPeriods(input, f, { presets, windowEnding, prior, ledger, rollingSeries }) {
  const { meta, cubes } = input;
  const months = meta.months;
  const raw = months.map(() => ({ n: 0, cents: 0 }));
  const cube = cubes.is;
  for (let j = 0; j < cube.m.length; j++) {
    const target = raw[cube.m[j]];
    target.n += cube.n[j];
    target.cents += Math.round(cube.cap[j] * 1e8);
  }
  function check(ok) {
    if (!ok) throw Error("Calendar or period disagreement");
  }
  function matches(value, start, end) {
    const source = raw.slice(start, end + 1);
    const cents = source.reduce((total, x) => total + x.cents, 0);
    return Number.isSafeInteger(cents) && value?.cap === cents / 1e8 &&
      value.n === source.reduce((total, x) => total + x.n, 0);
  }
  const stats = { presets: 0, windows: 0, pairs: 0, withoutBase: 0 };
  const firstMonth = months.findIndex((m) => m.slice(0,4) === meta.dataEnd.slice(0,4));
  const lengths = { "1M": 1, "3M": 3, YTD: months.length - firstMonth, "12M": 12, "3Y": 36, All: months.length };
  for (const { key, from, to, compareFrom } of presets(meta)) {
    const length = lengths[key];
    if (from < 0) { check(length > months.length || key === "YTD"); continue; }
    check(to === months.length - 1 && from === months.length - length);
    const cut = { ...f, from, to, compareFrom };
    check(matches(ledger(input, cut).cur.total, from, to));
    const series = rollingSeries(input, cut, "all", []);
    // Short presets pair the same calendar months across years when possible.
    const offset = length < 12 && from >= 12 ? 12 : length;
    for (let i = 0; i <= from; i++) {
      const end = i + length - 1, a = windowEnding(cut, end), b = prior(a);
      check(a.from === i && a.to === end && matches(series.points[i]?.total, i, end));
      stats.windows++;
      if (i < offset) {
        check(b === null);
        stats.withoutBase++;
      } else {
        check(b && b.from === i - offset && b.to === end - offset && b.to < i);
        check(matches(series.points[b.from]?.total, b.from, b.to));
        if (offset === 12) {
          check(months[b.from].slice(5) === months[i].slice(5) && months[b.to].slice(5) === months[end].slice(5));
        }
        stats.pairs++;
      }
    }
    stats.presets++;
  }
  return stats;
}

// Exercise the actual question path. Independent controls read the raw monthly columns
// and individual round sizes, including the ranks in each side of a comparison.
export function verifyAsk(input, f, gaps, lib) {
  const { answer } = require(resolve(lib, "ask.js"));
  const { startingPlan } = require(resolve(lib, "askPlan.js"));
  const { monthLabel } = require(resolve(lib, "query.js"));
  const { deals, cubes, meta } = input;
  const base = startingPlan(f, "all");
  const ask = (question, prior) => answer(input, gaps, base, question, prior?.plan);
  const check = (ok) => {
    if (!ok) throw Error("Question differs from release controls");
  };
  const cents = (n) => Math.round(n * 1e8);
  const total = (rows) => rows.reduce((acc, d) => acc + cents(d.size), 0);
  const monthly = meta.months.map(() => ({ n: 0, cap: 0 }));
  const cube = cubes.is;
  for (let i = 0; i < cube.m.length; i++) {
    monthly[cube.m[i]].cap += cents(cube.cap[i]);
    monthly[cube.m[i]].n += cube.n[i];
  }
  const compare = (result, from, to, drop) => {
    if (from < 0) return check(!result);
    const removed = drop ? deals.filter((d) => d.m >= from && d.m <= to)
      .sort((a, b) => b.size - a.size).slice(0, drop) : [];
    const cells = monthly.slice(from, to + 1);
    check(result.n === cells.reduce((sum, x) => sum + x.n, 0) - removed.length);
    check(cents(result.cap) === cells.reduce((sum, x) => sum + x.cap, 0) - total(removed));
  };
  const stats = { months: 0, trailing: 0, exclusions: 0, records: 0, flags: 0 };
  for (const [end, label] of meta.months.entries()) {
    for (const width of end < 11 ? [1] : [1, 12]) {
      const start = end + 1 - width;
      const result = ask("What drove funding in " + (width === 1 ? "" : "LTM ") + monthLabel(label) + "?");
      const verify = (a, drop) => {
        check(a.plan.f.from === start && a.plan.f.to === end);
        compare(a.now, start, end, drop);
        compare(a.then, start - 12, end - 12, drop);
        if (a.then) check(a.lines.reduce((sum, x) => sum + cents(x.value), 0) === cents(a.now.cap) - cents(a.then.cap));
      };
      verify(result, 0);
      stats[width === 1 ? "months" : "trailing"]++;
      if (end === f.to && start >= 12 && [start, start - 12].every((m) =>
        deals.filter((d) => d.m >= m && d.m < m + width).length >= 3)) {
        verify(ask("Exclude the three largest rounds", result), 3);
        stats.exclusions++;
      }
    }
  }
  const all = ask("Show the largest rounds across all history");
  const ids = new Set(all.lines.map((x) => x.ids[0]));
  check(all.now.n === deals.length && cents(all.now.cap) === total(deals));
  check(ids.size === deals.length && deals.every((d) => ids.has(d.id)));
  stats.records = ids.size;
  const flags = ask("Show valuation discrepancies across all history");
  const flagged = new Set(flags.lines.map((x) => x.ids[0]));
  for (const d of deals) {
    const expected = d.post > 0 && d.pre > 0 && Math.abs(d.post - d.pre - d.size) > Math.max(1, d.size * 0.05) + 1e-9;
    check(expected === flagged.has(d.id));
  }
  stats.flags = flagged.size;
  const { tags } = require(resolve(lib, "classification.js"));
  const { parties } = require(resolve(lib, "research.js"));
  const byLead = new Map();
  for (const d of deals) {
    if (d.m < f.from || d.m > f.to || !tags(d).some((t) => t.id === "ai")) continue;
    for (const name of parties(d.leads)) {
      if (!byLead.has(name)) byLead.set(name, new Set());
      byLead.get(name).add(d.id);
    }
  }
  const leaders = ask("Who led the most AI rounds?");
  check(leaders.lines.length === byLead.size);
  for (const line of leaders.lines) {
    const ids = byLead.get(line.name);
    check(line.value === ids?.size && line.ids.every((id) => ids.has(id)));
  }
  const { discover } = require(resolve(lib, "askSearch.js"));
  // Never assume the first mention of a product is affirmative. Check a source
  // span on an explicitly eligible record, even when a word also appears on
  // unrelated rounds or in negative statements elsewhere in the corpus.
  const term = /\b(?:software|insurance|payments|robotics)\b/i;
  const negation = /\b(no|not|never|without|lack\w*|exclud\w*|neither|nor|unrelated|unavailable|discontinued|unsupported|plan\w*|intend\w*|cannot|doesn|won)\b/i;
  const sample = deals.find((d) => term.test(d.desc ?? "") &&
    ![d.desc, d.verticals, d.keywords, d.spaces].some((value) => negation.test(value ?? "")));
  if (sample) {
    const word = sample.desc.match(term)[0];
    const { matches } = discover(deals, deals, word);
    const span = matches.find((x) => x.deal.id === sample.id)?.source;
    check(span && span.quote.length > 0 && sample[span.field].slice(span.start, span.end) === span.quote);
  }
  return stats;
}

// Independently derive the records preceding and following each question directly
// from the release rows. No question text, IDs, names or amounts enter the receipt.
export function verifyQuestionAudit(input, f, gaps, lib) {
  const { answer } = require(resolve(lib, "ask.js"));
  const { startingPlan } = require(resolve(lib, "askPlan.js"));
  const { auditAnswer, exportEvidence } = require(resolve(lib, "askEvidence.js"));
  const { AskError } = require(resolve(lib, "askPeriod.js"));
  const { meta, deals } = input;
  const base = startingPlan(f, "all");
  const report = { answers: 0, membership: 0, exports: 0, refusals: 0 };
  const insist = (ok) => {
    if (!ok) throw Error("Release answer differs from the independent source check");
  };
  const run = (prompt, parent) => {
    const a = answer(input, gaps, base, prompt, parent?.plan);
    insist(auditAnswer(input, a).valid);
    insist(a.selection.release === meta.runId);
    report.answers++;
    return a;
  };
  const byRank = (x, y) => y.size - x.size || y.date.localeCompare(x.date) || x.id.localeCompare(y.id);
  const length = f.to - f.from + 1;
  const records = (start) =>
    start < 0 ? [] : deals.filter((d) => d.m >= start && d.m < start + length).sort(byRank);
  const current = records(f.from),
    previous = records(f.from - length);
  const expected = (reported, rows) => {
    const ids = new Set(reported);
    insist(ids.size === reported.length && ids.size === rows.length && rows.every((d) => ids.has(d.id)));
    report.membership++;
  };
  const cents = (amount) => Math.round(amount * 1e8);
  const pair = (a, now, prior) => {
    insist(a.plan.f.from === f.from && a.plan.f.to === f.to && Boolean(a.then) === (f.from >= length));
    for (const [side, rows, ids] of [
      [a.now, now, a.selection.ids],
      [a.then, prior, a.selection.priorIds],
    ]) {
      expected(ids, rows);
      if (side)
        insist(side.n === rows.length && cents(side.cap) === rows.reduce((n, d) => n + cents(d.size), 0));
    }
  };
  // A ledger can balance for the wrong stage. Derive membership independently
  // from the primary deal type and deal date, never the interpreted stage index.
  if (deals.some((d) => d.type === "Seed Round")) {
    const year = meta.dataEnd.slice(0, 4);
    const seed = run("What were the top 10 seed deals in " + year + "?");
    const eligible = deals.filter(
      (d) => d.type === "Seed Round" && d.date.startsWith(year + "-") && d.date.slice(0, 7) <= meta.dataEnd,
    ).sort(byRank);
    const ranked = eligible.slice(0, 10);
    expected(seed.selection.matchedIds, eligible);
    expected(seed.selection.ids, ranked);
    insist(seed.lines.length === ranked.length && seed.lines.every((l, i) => l.ids?.[0] === ranked[i].id));
    insist(cents(seed.now.cap) === ranked.reduce((n, d) => n + cents(d.size), 0));
  }
  const top = run("Show the top 5 rounds");
  const leaders = run("Who led these rounds?", top);
  const selected = current.slice(0, 5),
    prior = previous.slice(0, 5);
  for (const a of [top, leaders]) pair(a, selected, prior);
  expected(top.selection.matchedIds, current);
  expected(top.selection.priorMatchedIds, previous);
  insist(
    top.lines.length === selected.length && top.lines.every((line, i) => line.ids?.[0] === selected[i].id),
  );
  insist(leaders.plan.kind === "investors" && leaders.plan.leads === true);
  // A selected export and the broader population must stay distinct, even on ties.
  for (const mode of ["selection", "matches"]) {
    const [header, ...records] = exportEvidence(input, top, mode);
    const key = header.indexOf("Deal ID"),
      membership = header.indexOf("Included in Selection");
    insist(key >= 0 && membership >= 0);
    const included = [...selected, ...prior];
    expected(
      records.map((r) => r[key]),
      mode === "selection" ? included : [...current, ...previous],
    );
    expected(
      records.filter((r) => r[membership] === "Yes").map((r) => r[key]),
      included,
    );
    report.exports++;
  }
  for (const [q, predicate] of [
    ["List $100M+ rounds", (d) => d.size >= 100],
    ["List rounds over $100M", (d) => d.size > 100],
    ["List $1B+ rounds", (d) => d.size >= 1000],
  ])
    pair(run(q), current.filter(predicate), previous.filter(predicate));
  const price = run("Median post-money valuation");
  pair(price, current, previous);
  const priced = current.filter((d) => d.post > 0).sort((x, y) => x.post - y.post);
  expected(price.valuation.pricedIds, priced);
  const n = priced.length,
    median = n ? (priced[Math.floor((n - 1) / 2)].post + priced[Math.floor(n / 2)].post) / 2 : null;
  insist(price.valuation.median === median && price.valuation.missing === current.length - n);
  const change = run("What drove the change in funding?");
  expected(change.selection.ids, current);
  expected(change.selection.priorIds, previous);
  if (current.length >= 3 && previous.length >= 3) {
    const adjusted = run("Exclude the three largest rounds", change);
    expected(adjusted.selection.ids, current.slice(3));
    expected(adjusted.selection.priorIds, previous.slice(3));
    expected(adjusted.selection.excludedIds, [...current.slice(0, 3), ...previous.slice(0, 3)]);
  }
  for (const q of [
    "Show individual financings below $100M",
    "Show daily VC totals",
    "Show me funding in 2026-08-01",
  ]) {
    try {
      answer(input, gaps, base, q);
    } catch (error) {
      insist(error instanceof AskError);
      report.refusals++;
      continue;
    }
    insist(false);
  }
  return report;
}
