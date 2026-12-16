// Offline staging only. No key, filesystem writes or network calls.
import { isDeepStrictEqual } from "node:util";

const dimensions = { m: "months", leaf: "leaves", stage: "stages", geo: "geos" };
function stable(record, meta, field) {
  const value = record[field],
    domain = dimensions[field];
  if (!domain || value == null) return value;
  const entry = meta[domain]?.[value];
  if (entry === undefined) throw Error("Unknown dimension in snapshot");
  return domain === "months" ? entry : entry.id;
}

function unique(rows) {
  const entries = new Map();
  for (const row of rows) {
    if (typeof row.id !== "string" || !row.id.trim() || row.id !== row.id.trim() || entries.has(row.id))
      throw Error("Missing or duplicate deal ID");
    entries.set(row.id, row);
  }
  return entries;
}

// The optional observer builds a minimal encrypted revision index at release time.
// A missing ID could be a re-key, a move below the floor, or an incomplete refresh.
export function differences(previous, current, note) {
  const prior = unique(previous.deals),
    next = unique(current.deals);
  const added = [],
    fields = new Map();
  let changed = 0;
  for (const [id, row] of next) {
    const old = prior.get(id);
    if (!old) {
      added.push(id);
      note?.(id, "added", []);
      continue;
    }
    const revised = [];
    for (const field of new Set([...Object.keys(old), ...Object.keys(row)])) {
      if (!isDeepStrictEqual(stable(old, previous.meta, field), stable(row, current.meta, field))) {
        revised.push(field);
        fields.set(field, (fields.get(field) ?? 0) + 1);
      }
    }
    if (revised.length) {
      changed++;
      note?.(id, "changed", revised.sort(), old, row);
    }
  }
  if (note) for (const id of prior.keys()) if (!next.has(id)) note(id, "absent", []);
  const shared = next.size - added.length;
  return {
    added,
    revisions: {
      previous: prior.size,
      current: next.size,
      missing: prior.size - shared,
      changed,
      unchanged: shared - changed,
      fields: Object.fromEntries([...fields].sort()),
    },
  };
}

export function checkRecordedCells({ meta, cubes, deals }) {
  const band = meta.bands.findIndex((x) => x.id === "ge100");
  const cube = cubes.is;
  if (band < 0 || meta.dealFloor !== 100 || !cube.leaf || cube.m.length !== cube.band.length)
    throw Error("Missing recorded-size control");
  const balances = new Map();
  function apply(m, leaf, n, amount, direction) {
    const cents = Math.round(amount * 1e8);
    if (
      !Number.isInteger(m) ||
      !Number.isInteger(leaf) ||
      !meta.months[m] ||
      !meta.leaves[leaf] ||
      !Number.isSafeInteger(n) ||
      n < 0 ||
      !Number.isFinite(amount) ||
      amount < 0 ||
      !Number.isSafeInteger(cents) ||
      Math.abs(cents / 1e8 - amount) >= 1e-9
    )
      throw Error("Invalid control cell");
    const key = m + "/" + leaf;
    const v = balances.get(key) ?? { n: 0, cents: 0 };
    v.n += direction * n;
    v.cents += direction * cents;
    if (!Number.isSafeInteger(v.cents)) throw Error("Invalid control total");
    balances.set(key, v);
  }
  cube.m.forEach((m, i) => {
    if (cube.band[i] === band) apply(m, cube.leaf[i], cube.n[i], cube.cap[i], 1);
  });
  for (const d of deals) {
    if (d.size < 100 || d.date?.slice(0, 7) !== meta.months[d.m]) throw Error("Invalid deal size or month");
    apply(d.m, d.leaf, 1, d.size, -1);
  }
  if ([...balances.values()].some((v) => v.n || v.cents)) throw Error("Month and industry controls disagree");
}

export function summarize({ meta, cubes, deals }) {
  unique(deals);
  if (!meta.runId || !meta.months.length || meta.checks.some((c) => c.status === "fail"))
    throw Error("Invalid source run");
  function roll(c, band = null) {
    const totals = meta.months.map(() => ({ n: 0, cents: 0 }));
    for (let i = 0; i < c.m.length; i++) {
      if (band !== null && c.band[i] !== band) continue;
      const z = totals[c.m[i]],
        amount = c.cap[i];
      const cents = Math.round(amount * 1e8);
      if (
        !z ||
        !Number.isSafeInteger(c.n[i]) ||
        c.n[i] < 0 ||
        amount < 0 ||
        Math.abs(cents / 1e8 - amount) >= 1e-9 ||
        !Number.isSafeInteger(cents + z.cents)
      )
        throw Error("Invalid monthly amount");
      z.n += c.n[i];
      z.cents += cents;
    }
    return totals;
  }
  const monthly = roll(cubes.tgs);
  for (const dim of ["it", "ig", "is"])
    if (JSON.stringify(roll(cubes[dim])) !== JSON.stringify(monthly)) throw Error("Monthly cubes disagree");
  const floor = meta.bands.findIndex((b) => b.id === "ge100");
  const ids = new Set(deals.map((d) => d.id));
  const actual = roll({ m: deals.map((d) => d.m), cap: deals.map((d) => d.size), n: deals.map(() => 1) });
  if (
    floor < 0 ||
    meta.dealFloor !== 100 ||
    ids.size !== deals.length ||
    deals.some((d) => !d.id || d.size < 100) ||
    JSON.stringify(actual) !== JSON.stringify(roll(cubes.is, floor))
  )
    throw Error("Incomplete recorded rounds");
  checkRecordedCells({ meta, cubes, deals });
  return {
    run: meta.runId,
    pulled: meta.pulledOn,
    monthly: meta.months.map((month, i) => ({ month, cap: monthly[i].cents / 1e8, n: monthly[i].n })),
  };
}

// Explicit changes only. Holds if index definitions moved, the reference changed,
// a removal lacks a reason, or a patch fails to reproduce the new controls.
export function stageRefresh(previous, { base, meta, cubes, upserts, removals = [] }) {
  if (
    !base ||
    base !== previous.meta.runId ||
    !meta.runId ||
    meta.runId === base ||
    !meta.pulledOn ||
    meta.pulledOn < previous.meta.pulledOn
  )
    throw Error("Invalid refresh reference");
  for (const domain of [...Object.values(dimensions), "bands"]) {
    const original = previous.meta[domain];
    if (!isDeepStrictEqual(original, meta[domain].slice(0, original.length)))
      throw Error("Dimension definitions changed. Stage a complete snapshot.");
  }
  summarize(previous);
  const records = unique(previous.deals),
    updates = unique(upserts);
  const removed = unique(removals);
  const rollback = { base, run: meta.runId, restore: [], discard: [] };
  for (const [id, r] of removed) {
    if (!records.has(id) || updates.has(id) || typeof r.reason !== "string" || !r.reason.trim())
      throw Error("Unverified or conflicting removal");
    rollback.restore.push(records.get(id));
    records.delete(id);
  }
  for (const [id, row] of updates) {
    const old = records.get(id);
    if (old) {
      if (Object.keys(old).some((k) => !Object.hasOwn(row, k))) throw Error("Incomplete replacement row");
      rollback.restore.push(old);
    } else rollback.discard.push(id);
    records.set(id, row);
  }
  const candidate = structuredClone({ meta, cubes, deals: [...records.values()] });
  summarize(candidate);
  return { candidate, changes: differences(previous, candidate), rollback: structuredClone(rollback) };
}
