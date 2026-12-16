import { lensLabels } from "@/lib/surface";
import { segments, themes, taxonomyVersion } from "@/lib/classification";
import { prior } from "@/lib/ledger";
import type { Props } from "../Atlas";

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
  return parts.length ? parts.join(", ") : "Global VC";
}

export function scopeFields(p: Props) {
  const {
    st,
    data: { meta },
  } = p;
  const old = prior(st.f);
  const investor = st.view === "deals" && st.desk === "investors";
  const topic = st.view === "explore" && st.chart === "themes";
  const theme = themes.find((t) => t.id === (topic ? st.topic : st.view === "deals" ? st.theme : null));
  return {
    "Release ID":meta.runId,
    "Custom Exclusion IDs":st.f.omit?.join(" ")??"",
    Period: rangeText(meta, st.f),
    Comparison: old ? rangeText(meta, old) : "",
    Market: filterText(meta, st.f),
    Exclusions: st.lens === "all" ? "No Round Exclusions" : lensLabels[st.lens],
    Theme: theme ? (topic && st.without ? "Without " : "With ") + theme.name + " Tag · Recorded $100M+" : "",
    Segment: segments.find((s) => s.id === st.segment)?.name ?? "",
    Role: investor ? (st.role === "leads" ? "Lead Rounds" : "All Participants") : "",
    Ranking: investor && st.fresh && old ? "New vs Prior" : "",
    "Data Floor": "$100M+ Records",
    "Taxonomy Version": taxonomyVersion,
    "Local Reviews": p.reviews ? (p.st.reviewSet ?? "Local") : "None",
    "Data Through": meta.dataEnd,
    "Preliminary From": meta.preliminaryFrom,
  };
}

export function scoped(rows: (string | number | null)[][], p: Props) {
  const fields = scopeFields(p);
  return rows.map((row, i) => [...row, ...(i ? Object.values(fields) : Object.keys(fields))]);
}
