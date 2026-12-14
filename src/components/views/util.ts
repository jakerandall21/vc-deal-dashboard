import type { Filters, Meta } from "@/lib/types";
import { monthLabel } from "@/lib/query";
export function rangeText(meta: Meta, f: Filters) {
  return f.from === f.to
    ? monthLabel(meta.months[f.from])
    : `${monthLabel(meta.months[f.from])} to ${monthLabel(meta.months[f.to])}`;
}

export function filterText(meta: Meta, f: Filters) {
  const parts: string[] = [];
  if (f.leaf) parts.push(meta.leaves.find((l) => l.id === f.leaf)!.name);
  else if (f.branch) parts.push(meta.branches.find((b) => b.id === f.branch)!.name);
  if (f.stage !== null) parts.push(meta.stages[f.stage].name);
  if (f.geo !== null) parts.push(meta.geos[f.geo].name);
  if (f.band !== null) parts.push(`deals ${meta.bands[f.band].name}`);
  return parts.length ? parts.join(", ") : "All VC deals, global";
}
