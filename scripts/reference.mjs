// Standalone audit. No imports from the application. Decimal strings become
// BigInt cents here. The callbacks supply observed results only, never expectations.
function insist(ok) {
  if (!ok) throw Error("Independent source comparison failed");
}
function cents(value) {
  insist(Number.isFinite(value));
  const [whole, part = ""] = Math.abs(value).toFixed(8).split(".");
  const result = BigInt(whole) * 100000000n + BigInt(part);
  insist(Math.abs(Number(result) / 1e8 - Math.abs(value)) < 1e-9);
  return value < 0 ? -result : result;
}
const zero = () => ({ n: 0, cap: 0n });
function add(a, n, amount) {
  a.n += n;
  a.cap += amount;
}
function same(expected, actual) {
  insist(expected.n === (actual?.n ?? 0) && expected.cap === cents(actual?.cap ?? 0));
}
const domains = (array) => [null, ...array.map((_, i) => i)];
const sparse = (array) => Array.from({ length: array.length }, zero);

// Build all legal marginal cells directly from the four raw column sets.
// Every month is checked separately, including empty periods and shared margins.
export function verifyCuts({ meta, cubes }, observe) {
  const months = meta.months;
  const stages = domains(meta.stages),
    geos = domains(meta.geos),
    bands = domains(meta.bands);
  const industries = [
    null,
    ...meta.leaves.map((l) => ({ leaf: l.id, branch: l.branch })),
    ...meta.branches.map((b) => ({ leaf: null, branch: b.id })),
  ];
  const expected = new Map();
  const key = (industry, stage, geo, band) =>
    [industry?.leaf ? "l" + industry.leaf : industry ? "b" + industry.branch : "*", stage, geo, band].join(
      "|",
    );
  for (const name of ["is", "it", "ig", "tgs"]) {
    const c = cubes[name];
    const local = new Map();
    for (let i = 0; i < c.m.length; i++) {
      const m = c.m[i],
        n = c.n[i],
        money = cents(c.cap[i]);
      insist(Number.isSafeInteger(n) && n >= 0 && Number.isInteger(m) && !!months[m]);
      const l = name !== "tgs" ? meta.leaves[c.leaf[i]] : null;
      const groups = l ? [null, { leaf: l.id }, { branch: l.branch }] : [null];
      for (const a of groups)
        for (const b of name === "tgs" || name === "it" ? [null, c.stage[i]] : [null])
          for (const d of name === "tgs" || name === "ig" ? [null, c.geo[i]] : [null])
            for (const e of name === "tgs" || name === "is" ? [null, c.band[i]] : [null]) {
              const id = key(a, b, d, e);
              if (!local.has(id)) local.set(id, sparse(months));
              add(local.get(id)[m], n, money);
            }
    }
    for (const [k, v] of local) {
      const other = expected.get(k);
      if (other) insist(v.every((x, i) => x.cap === other[i].cap && x.n === other[i].n));
      expected.set(k, v);
    }
  }
  let accepted = 0,
    refused = 0;
  for (const path of industries)
    for (const stage of stages)
      for (const geo of geos)
        for (const band of bands) {
          const f = {
            from: 0,
            to: months.length - 1,
            leaf: null,
            branch: null,
            ...path,
            stage,
            geo,
            band,
            measure: "cap",
            gran: "month",
          };
          const result = observe(f);
          if (path && [stage, geo, band].filter((x) => x !== null).length > 1) {
            insist(result === null);
            refused++;
            continue;
          }
          insist(result != null);
          const cells = expected.get(key(path, stage, geo, band)) ?? sparse(months);
          const total = zero();
          cells.forEach((cell, m) => {
            same(cell, result.byKey.get(m));
            add(total, cell.n, cell.cap);
          });
          same(total, result.total);
          accepted++;
        }
  return { accepted, refused, months: accepted * months.length };
}

// Use the industry × size cube instead of the default worldwide market cube.
// Independently construct the population, ranking, remainders and edge months.
export function verifyWindows({ meta, cubes, deals }, f, observe) {
  const raw = cubes.is,
    months = meta.months;
  const floor = meta.bands.findIndex((b) => b.id === "ge100");
  insist(floor >= 0 && meta.dealFloor === 100);
  const monthly = sparse(months),
    low = sparse(months);
  for (let i = 0; i < raw.m.length; i++) {
    add(monthly[raw.m[i]], raw.n[i], cents(raw.cap[i]));
    if (raw.band[i] !== floor) add(low[raw.m[i]], raw.n[i], cents(raw.cap[i]));
  }
  const sorted = deals
    .slice()
    .sort((a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const company = sorted.find((d) => d.companyId)?.companyId;
  const round = sorted.find((d) => d.companyId !== company) ?? sorted[0];
  const omit = [
    ...new Set([
      ...(company ? ["company/" + company, "deal/" + sorted.find((d) => d.companyId === company).id] : []),
      ...(round ? ["deal/" + round.id] : []),
    ]),
  ];
  const choices = ["all", "top10", "top50", "b1", "m500", "m100", ...(omit.length ? ["custom"] : [])];
  let windows = 0;
  for (const lens of choices) {
    const run = observe(lens, lens === "custom" ? { ...f, omit } : f);
    const length = f.to - f.from + 1;
    insist(run.points.length === f.from + 1);
    for (let start = 0; start <= f.from; start++) {
      const stop = start + length - 1,
        point = run.points[start];
      insist(point && point.from === start && point.to === stop);
      const total = zero(),
        out = zero(),
        incoming = zero(),
        under = zero(),
        middle = zero(),
        big = zero();
      for (let i = start; i <= stop; i++) {
        add(total, monthly[i].n, monthly[i].cap);
        add(under, low[i].n, low[i].cap);
      }
      add(out, monthly[start].n, monthly[start].cap);
      add(incoming, monthly[stop].n, monthly[stop].cap);
      same(total, point.gross);
      let ordinal = 0;
      const ids = new Set();
      for (const d of sorted) {
        if (d.m < start || d.m > stop) continue;
        ordinal++;
        const remove = {
          all: false,
          top10: ordinal <= 10,
          top50: ordinal <= 50,
          b1: d.size >= 1000,
          m500: d.size >= 500,
          m100: true,
          custom: (company && d.companyId === company) || d.id === round?.id,
        }[lens];
        const amount = cents(d.size);
        if (remove) {
          add(total, -1, -amount);
          if (d.m === start) add(out, -1, -amount);
          if (d.m === stop) add(incoming, -1, -amount);
        } else {
          add(d.size >= 1000 ? big : middle, 1, amount);
          ids.add(d.id);
        }
      }
      insist(ids.size === point.rows.length && point.rows.every((d) => ids.delete(d.id)) && !ids.size);
      same(total, point.total);
      same(under, point.lower);
      same(big, point.mega);
      same(middle, point.middle);
      same(out, point.first.total);
      same(incoming, point.last.total);
      windows++;
    }
  }
  return { windows, scenarios: choices.length };
}
