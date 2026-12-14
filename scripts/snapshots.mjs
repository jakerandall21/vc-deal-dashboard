// Only derived monthly totals and the most recent ID changes travel with the
// encrypted dataset. Full prior snapshots remain versioned in Git as ciphertext.
export function summarize({ meta, cubes, deals }) {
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
  return {
    run: meta.runId,
    pulled: meta.pulledOn,
    monthly: meta.months.map((month, i) => ({ month, cap: monthly[i].cents / 1e8, n: monthly[i].n })),
  };
}
export function versions(current, previous, archive) {
  const now = summarize(current);
  if (!previous) return { runs: [now], added: [] };
  const before = summarize(previous);
  if (archive && archive.runs.at(-1).run !== before.run) throw Error("Archive does not match the previous run");
  const ids = new Set(previous.deals.map((d) => d.id));
  if (before.run === now.run) {
    if (JSON.stringify(before) !== JSON.stringify(now) || current.deals.some((d) => !ids.has(d.id)))
      throw Error("A changed snapshot requires a new run ID");
    return archive ?? { runs: [now], added: [] };
  }
  if (now.pulled < before.pulled || archive?.runs.some((r) => r.run === now.run))
    throw Error("Out-of-order source run");
  return {
    runs: [...(archive?.runs ?? [before]), now],
    added: current.deals.filter((d) => !ids.has(d.id)).map((d) => d.id),
  };
}
