// Independent controls for the path from the market map to its records.
// The reference side reads the raw pivot columns and the published taxonomy.
// It does not use query(), rowScope(), the exclusion planner or chart totals.
function check(ok, step) {
  if (!ok) throw Error("Industry drill mismatch: " + step);
}
const cents = (x) => BigInt(x.toFixed(8).replace(".", ""));
const zero = () => ({ n: 0, cap: 0n });
function add(x, n, cap) {
  x.n += n;
  x.cap += cap;
  return x;
}
const sum = (xs) => xs.reduce((x, y) => add(x, y.n, y.cap), zero());
function compare(actual, ref, step) {
  check(
    actual?.n === ref.n &&
      ref.n >= 0 &&
      ref.cap >= 0n &&
      (ref.n || !ref.cap) &&
      Number.isSafeInteger(Number(ref.cap)) &&
      actual.cap === Number(ref.cap) / 1e8,
    step,
  );
}
function shares(cell, m, current, previous, total, prior) {
  if (!total[m] || !prior?.[m]) {
    check(cell.shift === null, "missing denominator");
    return;
  }
  const share = (part, whole) => Number(part[m]) / Number(whole[m]);
  const expected = 100 * (share(current, total) - share(previous, prior));
  check(typeof cell.shift === "number" && Math.abs(cell.shift - expected) < 1e-10, "tile share");
}
function roster(actual, expected) {
  const pending = new Map(expected.map((d) => [d.id, d]));
  check(pending.size === expected.length && actual.length === pending.size, "record count");
  for (const d of actual) {
    const source = pending.get(d.id);
    check(
      source &&
        source.size === d.size &&
        source.m === d.m &&
        source.leaf === d.leaf &&
        source.date === d.date &&
        source.geo === d.geo &&
        source.stage === d.stage &&
        source.companyId === d.companyId &&
        pending.delete(d.id),
      "record identity",
    );
  }
}
function entry(entries, id) {
  const matching = entries.filter((e) => e.id === id);
  check(matching.length === 1, "category identity");
  return matching[0];
}
const inWindow = (d, f) => d.m >= f.from && d.m <= f.to;
function exclusions(sorted, f, lens) {
  const rows = sorted.filter((d) => inWindow(d, f));
  if (lens === "all") return [];
  if (lens === "top10" || lens === "top50") return rows.slice(0, lens === "top10" ? 10 : 50);
  if (lens === "custom")
    return rows.filter(
      (d) => f.omit.includes("deal/" + d.id) || (!!d.companyId && f.omit.includes("company/" + d.companyId)),
    );
  return rows.filter((d) => d.size >= { b1: 1000, m500: 500, m100: 100 }[lens]);
}
function calendar(meta, f) {
  const indices = new Map();
  const byMonth = [];
  for (let m = f.from; m <= f.to; m++) {
    const [year, month] = meta.months[m].split("-").map(Number);
    const key = f.gran === "month" ? m : f.gran === "year" ? year : year * 4 + Math.floor((month - 1) / 3);
    if (!indices.has(key)) indices.set(key, indices.size);
    byMonth[m] = indices.get(key);
  }
  return { byMonth, blank: () => Array.from({ length: indices.size }, zero) };
}
function reference({ meta, cubes }, sorted, f, lens) {
  const { byMonth, blank } = calendar(meta, f);
  const dim = f.geo !== null ? "geo" : f.stage !== null ? "stage" : "band";
  const c = { geo: cubes.ig, stage: cubes.it, band: cubes.is }[dim];
  const floor = meta.bands.findIndex((b) => b.id === "ge100");
  const leaves = meta.leaves.map(() => ({ trend: blank(), rows: [], low: dim === "band" ? blank() : null }));
  for (let i = 0; i < c.m.length; i++) {
    const j = byMonth[c.m[i]];
    if (j === undefined || (f[dim] !== null && c[dim][i] !== f[dim])) continue;
    const leaf = leaves[c.leaf[i]];
    const cap = cents(c.cap[i]);
    add(leaf.trend[j], c.n[i], cap);
    if (leaf.low && c.band[i] !== floor) add(leaf.low[j], c.n[i], cap);
  }
  const omitted = exclusions(sorted, f, lens);
  const removed = new Set(omitted.map((d) => d.id));
  for (const d of sorted) {
    const j = byMonth[d.m];
    if (j === undefined || (f[dim] !== null && (dim === "band" ? floor : d[dim]) !== f[dim])) continue;
    const leaf = leaves[d.leaf];
    if (removed.has(d.id)) add(leaf.trend[j], -1, -cents(d.size));
    else leaf.rows.push(d);
  }
  return { leaves, omitted, byMonth, blank };
}

export function verifyDrill(input, f, gaps, api) {
  const { meta, deals } = input;
  const {
    marketMap,
    leafMap,
    ledger,
    partition,
    project,
    splitLeaf,
    rowScope,
    segments,
    themes,
    sw,
    segmentEvidence,
    tagEvidence,
  } = api;
  const stats = {
    windows: 0,
    branches: 0,
    leaves: 0,
    segments: 0,
    overlays: 0,
    verified: 0,
    unverified: 0,
    refused: 0,
  };
  const sorted = [...deals].sort(
    (a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
  );
  const assignment = new Map();
  const tags = new Map();
  for (const d of deals) {
    if (meta.leaves[d.leaf].id === sw.id) assignment.set(d.id, segmentEvidence(d).decision.id);
    tags.set(d.id, new Set(tagEvidence(d).map((t) => t.id)));
  }
  function series(actual, expected) {
    check(actual?.length === expected.length, "period count");
    expected.forEach((x, j) => compare(actual[j], x, "period"));
  }
  function slice(actual, expected) {
    series(actual.trend, expected);
    compare(actual.total, sum(expected), "subtotal");
  }
  function drill(data, cut, book, ref, leaf, previous, oldLeaf) {
    const { blank, byMonth } = ref;
    const soft = cut.leaf === sw.id;
    const parts = splitLeaf(data, cut, book);
    const tiles = leafMap(data, cut, book, previous);
    const domain = soft ? segments : [{ id: "all" }];
    check(parts?.length === domain.length + 1 && tiles?.length === parts.length, "split cardinality");
    const market = sum(leaf.trend);
    const prior = oldLeaf && sum(oldLeaf.trend);
    function tile(id, rows, total, oldRows, oldTotal) {
      const x = entry(tiles, id);
      const residual = id === "residual";
      check(
        x.branch === cut.branch && !!x.residual === residual && x.name === entry(parts, id).name,
        "tile basis",
      );
      function side(value, expected, records) {
        compare(value.total, expected, "tile amount");
        check(value.largest?.id === records[0]?.id, "tile winner");
        if (residual && leaf.low) compare(value.below, expected, "tile lower bands");
        else check(value.below === null, "unverified tile lower bands");
      }
      side(x.now, total, rows);
      if (prior) side(x.old, oldTotal, oldRows);
      else check(x.old === null, "unexpected comparison");
      shares(x, cut.measure, total, oldTotal, market, prior);
    }
    const remainder = leaf.trend.map((x) => ({ ...x }));
    const oldRemainder = prior && { ...prior };
    for (const { id } of domain) {
      const inside = (d) => !soft || assignment.get(d.id) === id;
      const rows = leaf.rows.filter(inside);
      const oldRows = oldLeaf?.rows.filter(inside) ?? [];
      const oldTotal = oldRows.reduce((x, d) => add(x, 1, cents(d.size)), zero());
      if (oldRemainder) add(oldRemainder, -oldTotal.n, -oldTotal.cap);
      const trend = blank();
      for (const d of rows) {
        const cap = cents(d.size);
        add(trend[byMonth[d.m]], 1, cap);
        add(remainder[byMonth[d.m]], -1, -cap);
      }
      const part = entry(parts, id);
      check(!part.residual, "recorded segment");
      slice(part, trend);
      tile(id, rows, sum(trend), oldRows, oldTotal);
      const segment = soft ? id : null;
      roster(rowScope(book.rows, null, segment), rows);
      for (const t of themes) {
        roster(
          rowScope(book.rows, t.id, segment),
          rows.filter((d) => tags.get(d.id).has(t.id)),
        );
        stats.overlays++;
      }
      if (soft) stats.segments++;
    }
    const residual = entry(parts, "residual");
    check(
      residual.residual && residual.name === (leaf.low ? "Deals under $100M" : "Unverified Remainder"),
      "residual basis",
    );
    slice(residual, remainder);
    tile("residual", [], sum(remainder), [], oldRemainder);
    if (leaf.low) {
      slice(residual, leaf.low);
      compare(book.low, sum(leaf.low), "lower bands");
      stats.verified++;
    } else {
      check(book.low === null, "unavailable lower bands");
      stats.unverified++;
    }
    stats.leaves++;
  }
  function run(cut, lens = "all") {
    const start = cut.compareFrom ?? cut.from - (cut.to - cut.from + 1);
    const old = start < 0 ? null : { ...cut, from: start, to: start + cut.to - cut.from };
    const now = reference(input, sorted, cut, lens);
    const before = old && reference(input, sorted, old, lens);
    const data = project(input, cut, lens);
    roster(data.removed ?? [], now.omitted.concat(before?.omitted ?? []));
    const book = ledger(data, cut, gaps);
    const prev = old && ledger(data, old, gaps);
    const columns = marketMap(data, cut, book, prev);
    const branches = partition(data, cut, "leaf");
    check(columns?.length === meta.branches.length && branches?.length === columns.length, "branch count");
    const combined = (leaves) => now.blank().map((_, j) => sum(leaves.map((x) => x.trend[j])));
    const root = combined(now.leaves);
    const market = sum(root);
    const oldMarket = before && sum(before.leaves.map((x) => sum(x.trend)));
    compare(book.cur.total, market, "market");
    if (before) compare(prev.cur.total, oldMarket, "previous market");
    series(
      book.series.map((x) => x.v),
      root,
    );
    for (const b of meta.branches) {
      const fBranch = { ...cut, branch: b.id };
      const indexes = meta.leaves.flatMap((leaf, i) => (leaf.branch === b.id ? [i] : []));
      const trend = combined(indexes.map((i) => now.leaves[i]));
      const branch = sum(trend);
      const oldBranch = before && sum(indexes.map((i) => sum(before.leaves[i].trend)));
      const column = entry(columns, b.id);
      compare(column.total, sum(trend), "column");
      slice(entry(branches, b.id), trend);
      const bBook = ledger(data, fBranch, gaps);
      const bPrev = old && ledger(data, { ...old, branch: b.id }, gaps);
      const selected = marketMap(data, fBranch, bBook, bPrev);
      check(selected?.length === 1 && selected[0].id === b.id, "branch focus");
      compare(bBook.cur.total, sum(trend), "branch");
      if (before) compare(bPrev.cur.total, oldBranch, "previous branch");
      compare(selected[0].total, sum(trend), "focused column");
      const children = partition(data, fBranch, "leaf");
      check(
        [children, column.cells, selected[0].cells].every((x) => x?.length === indexes.length),
        "leaf count",
      );
      for (const i of indexes) {
        const leaf = now.leaves[i];
        const id = meta.leaves[i].id;
        const fLeaf = { ...fBranch, leaf: id };
        const l = ledger(data, fLeaf, gaps);
        check(!l.issues.length, "leaf coverage");
        compare(l.cur.total, sum(leaf.trend), "leaf");
        series(
          l.series.map((x) => x.v),
          leaf.trend,
        );
        roster(l.rows, leaf.rows);
        slice(entry(children, id), leaf.trend);
        for (const [cells, total, prior] of [
          [column.cells, market, oldMarket],
          [selected[0].cells, branch, oldBranch],
        ]) {
          const cell = entry(cells, id);
          check(cell.branch === b.id && !!cell.old === !!before, "ancestry or comparison");
          function value(actual, expected) {
            compare(actual.total, sum(expected.trend), "map value");
            if (expected.low) compare(actual.below, sum(expected.low), "map residual");
            else check(actual.below === null, "unavailable map split");
            check(actual.largest?.id === expected.rows[0]?.id, "largest round");
          }
          value(cell.now, leaf);
          if (before) value(cell.old, before.leaves[i]);
          shares(cell, cut.measure, sum(leaf.trend), before && sum(before.leaves[i].trend), total, prior);
        }
        const previous = old && ledger(data, { ...old, branch: b.id, leaf: id }, gaps);
        drill(data, fLeaf, l, now, leaf, previous, before?.leaves[i]);
      }
      stats.branches++;
    }
    stats.windows++;
  }
  // Every published category over every month, including zero cells.
  run({ ...f, from: 0 });
  for (const dim of ["stage", "geo", "band"])
    meta[dim + "s"].forEach((_, i) => {
      run({ ...f, from: 0, [dim]: i, measure: "n" });
      // Comparisons use the denominator of each focused parent. Omit only a
      // known stage here, since unmapped exclusions cannot be allocated.
      const sample = sorted.find(
        (d) => inWindow(d, f) && d.stage !== null && (dim === "band" || d[dim] === i),
      );
      if (sample) run({ ...f, [dim]: i, omit: ["deal/" + sample.id] }, "custom");
      else run({ ...f, [dim]: i });
    });
  for (const lens of ["all", "top10", "top50", "b1", "m500", "m100"]) run(f, lens);
  const first = sorted.find((d) => inWindow(d, f) && d.companyId) ?? sorted[0];
  if (first) {
    const omit = ["deal/" + first.id];
    if (first.companyId) omit.push("company/" + first.companyId);
    run({ ...f, omit, geo: first.geo }, "custom");
  }
  run({ ...f, from: f.to, measure: "n" });
  run({ ...f, gran: "year", band: meta.bands.findIndex((b) => b.id === "ge100") }, "top10");
  if (f.to >= 14) run({ ...f, from: f.to - 2, compareFrom: f.to - 14, gran: "quarter", geo: 0 }, "m500");
  for (const dims of [
    { stage: 0, geo: 0 },
    { stage: 0, band: 0 },
    { geo: 0, band: 0 },
    { stage: 0, geo: 0, band: 0 },
  ]) {
    const invalid = { ...f, ...dims, from: 0 };
    check(
      marketMap(input, invalid, ledger(input, invalid, gaps), null) === null &&
        partition(input, invalid, "leaf") === null,
      "unsupported intersection",
    );
    stats.refused++;
  }
  return stats;
}
