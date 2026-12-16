"use client";
import { evidenceLevels } from "@/lib/financing";
import { queues, type Queue } from "@/lib/evidence";
import { axes, type Axis } from "@/lib/intelligence";
import { useMemo, useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { lenses, type Lens } from "@/lib/surface";
import { supported } from "@/lib/query";
import { segments, software, themes } from "@/lib/classification";
import type { Meta, Filters } from "@/lib/types";
export const pages = {
  overview: "Overview",
  industries: "Industries",
  deals: "Deals",
  explore: "Analysis",
  methods: "Methods",
};
export type View = keyof typeof pages;
export type Patch = Record<string, string | number | null | undefined>;
export type Setter = (patch: Patch, replace?: boolean) => void;
export const clear = { b: null, l: null, geo: null, st: null, band: null, theme: null, seg: null };
export const mixKeys = ["leaf", "stage", "geo", "band", "theme"] as const;
export function parseState(meta: Meta, sp: Pick<URLSearchParams, "get" | "getAll">) {
  const errors: string[] = [];
  for (const key of [
    "from",
    "to",
    "b",
    "l",
    "st",
    "geo",
    "band",
    "theme",
    "seg",
    "deal",
    "round",
    "ex",
    "compare",
    "chart",
    "flow",
    "field",
    "missing",
    "queue",
    "gapOrder",
    "proof",
    "issuer",
    "backer",
    "breakdowns",
    "reviewList",
    "focusRound",
    "take",
    "desk",
    "peers",
    "axis",
    "vs",
    "investor",
    "role",
    "panel",
    "invMix",
    "fresh",
    "backTheme",
    "reviews",
    "topic",
    "without",
    "detail",
    "trend",
    "benchmark",
    "trail",
  ]) {
    if (sp.getAll(key).length > 1) errors.push("Duplicate filter: " + key);
  }
  const index = (key: string, list: string[], fallback: number | null = null) => {
    const id = sp.get(key);
    if (!id) return fallback;
    const value = list.indexOf(id);
    if (value < 0) {
      errors.push("Unknown " + key + " in link");
      return fallback;
    }
    return value;
  };
  const leaf = meta.leaves.find((l) => l.id === sp.get("l"));
  const branch = sp.get("b") || leaf?.branch || null;
  if (
    (sp.get("l") && !leaf) ||
    (branch && !meta.branches.some((b) => b.id === branch)) ||
    (leaf && branch !== leaf.branch)
  )
    errors.push("Check the industry path.");
  const last = meta.months.length - 1;
  const f: Filters = {
    from: index("from", meta.months, Math.max(0, last - 11))!,
    to: index("to", meta.months, last)!,
    gran: sp.get("g") === "y" ? "year" : sp.get("g") === "q" ? "quarter" : "month",
    measure: sp.get("ms") === "n" ? "n" : "cap",
    branch,
    leaf: leaf?.id ?? null,
    stage: index(
      "st",
      meta.stages.map((x) => x.id),
    ),
    geo: index(
      "geo",
      meta.geos.map((x) => x.id),
    ),
    band: index(
      "band",
      meta.bands.map((x) => x.id),
    ),
  };
  if (sp.get("v") === "explore" && sp.get("chart") === "monitor" && !sp.get("from")) f.from = f.to;
  const compare = index("compare", meta.months);
  if (compare !== null) {
    if (compare + f.to - f.from >= f.from) errors.push("Choose a comparison that ends before the selection.");
    else f.compareFrom = compare;
  }
  const ex = sp.get("ex") ?? "all";
  if (!Object.hasOwn(lenses, ex)) errors.push("Unknown round exclusion.");
  if (f.from > f.to) errors.push("Start month must precede the end month.");
  if (!supported(f)) errors.push("Industry can be paired with only one of stage, geography or size.");
  const theme = sp.get("theme"),
    segment = sp.get("seg");
  if (
    theme &&
    (!themes.some((t) => t.id === theme) || (f.band !== null && meta.bands[f.band].id !== "ge100"))
  )
    errors.push("Choose a theme with $100M+ coverage.");
  if (
    segment &&
    (sp.get("v") !== "deals" ||
      !software(meta, f.leaf) ||
      !segments.some((s) => s.id === segment) ||
      (f.band !== null && meta.bands[f.band].id !== "ge100"))
  )
    errors.push("This segment requires software deals with $100M+ coverage.");
  if (sp.get("topic") && !themes.some((t) => t.id === sp.get("topic"))) errors.push("Unknown theme in link.");
  const panel = sp.get("panel") ?? "profile";
  const invMix = sp.get("invMix") ?? "industry";
  if (
    !["profile", "partners", "similar", "repeat"].includes(panel) ||
    !["industry", "geo", "stage"].includes(invMix) ||
    !["rounds", "leads"].includes(sp.get("role") ?? "rounds") ||
    !["0", "1"].includes(sp.get("fresh") ?? "0")
  )
    errors.push("Unknown investor view.");
  const backTheme = sp.get("backTheme");
  if (backTheme && !themes.some((t) => t.id === backTheme)) errors.push("Unknown return theme.");
  const v = sp.get("v") ?? "";
  const view: View = Object.hasOwn(pages, v) ? (v as View) : "overview";
  let peers: string[] = [];
  if (sp.get("peers"))
    try {
      const ids: unknown = JSON.parse(sp.get("peers")!);
      if (
        !Array.isArray(ids) ||
        ids.length > 5 ||
        ids.some((id) => typeof id !== "string" || !id.match(/^(company|deal)\//))
      )
        throw Error();
      peers = [...new Set<string>(ids)];
    } catch {
      errors.push("Invalid company comparison.");
    }
  const queue = sp.get("queue") ?? "all";
  const proof = sp.get("proof") ?? "all";
  if (!Object.hasOwn(evidenceLevels, proof) && !["all", "public", "debt", "split", "gap"].includes(proof))
    errors.push("Unknown evidence filter.");
  const take = Number(sp.get("take") ?? 10);
  if (!Object.hasOwn(queues, queue) || ![1, 5, 10].includes(take)) errors.push("Unknown evidence selection.");
  const n = Number(sp.get("n")),
    pg = Number(sp.get("page"));
  return {
    f,
    view,
    lens: ex as Lens,
    peers,
    axis: (Object.hasOwn(axes, sp.get("axis") ?? "") ? sp.get("axis") : "geo") as Axis,
    against: sp.get("vs"),
    benchmark: (["top10", "top50", "m100", "m500", "b1"] as const).find((x) => sp.get("benchmark") === x),
    trend:
      (["cap", "n", "average", "growth", "concentration"] as const).find((x) => sp.get("trend") === x) ??
      "cap",
    trail: sp.get("trail") === "1",
    detail: sp.get("detail") === "leaves",
    investor: sp.get("investor"),
    panel,
    invMix: invMix as "industry" | "geo" | "stage",
    fresh: sp.get("fresh") === "1",
    backTheme,
    reviewSet: sp.get("reviews"),
    role: sp.get("role") === "leads" ? "leads" : "rounds",
    topic: sp.get("topic") ?? theme ?? "ai",
    without: sp.get("without") === "1",
    desk: ["investors", "compare", "watch"].find((x) => x === sp.get("desk")) ?? "rounds",
    reviewList:
      (["all", "public", "mismatch", "repriced"] as const).find((v) => v === sp.get("reviewList")) ?? "all",
    flow: sp.get("flow") ?? "current",
    focusRound: sp.get("focusRound"),
    breakdowns: sp.get("breakdowns") === "1",
    issuer: sp.get("issuer"),
    backer: sp.get("backer"),
    queue: queue as Queue,
    proof,
    gapOrder: sp.get("gapOrder") === "1" && queue !== "largest",
    take,
    field: sp.get("field"),
    missing: sp.get("missing") === "1",
    chart:
      [
        "coverage",
        "context",
        "review",
        "concentration",
        "rolling",
        "research",
        "evidence",
        "themes",
        "breadth",
        "compare",
        "migration",
        "momentum",
        "attribution",
        "monitor",
      ].find((k) => k === sp.get("chart")) ?? "review",
    companies: sp.get("unit") === "companies",
    relative: sp.get("relative") === "1",
    theme: view === "explore" && sp.get("chart") === "themes" ? null : theme,
    segment,
    errors,
    origin: sp.get("origin"),
    deal: sp.get("deal"),
    round: sp.get("round"),
    mix: mixKeys.find((x) => x === sp.get("mix")) ?? ("leaf" as const),
    topN: [10, 25, 50, 100].includes(n) ? n : 10,
    page: Number.isSafeInteger(pg) && pg > 0 ? pg : 1,
    sort: ["company", "latest"].find((k) => k === sp.get("sort")) ?? "size",
  };
}
export type UrlState = ReturnType<typeof parseState>;
export function useUrlState(meta: Meta | undefined) {
  const sp = useSearchParams(),
    router = useRouter(),
    path = usePathname();
  const state = useMemo(() => (meta ? parseState(meta, sp) : null), [meta, sp]);
  const set = useCallback<Setter>(
    (patch, replace = false) => {
      const p = new URLSearchParams(sp.toString());
      // Upgrade older theme links before applying the user's new selection.
      if (p.get("v") === "explore" && p.get("chart") === "themes" && p.has("theme")) {
        if (!p.has("topic")) p.set("topic", p.get("theme")!);
        p.delete("theme");
      }
      const resets = [
        "v",
        "b",
        "l",
        "from",
        "to",
        "geo",
        "band",
        "st",
        "theme",
        "seg",
        "n",
        "sort",
        "desk",
        "ex",
        "compare",
      ].some((k) => k in patch);
      if (("desk" in patch || "v" in patch) && !("investor" in patch)) p.delete("investor");
      if (("v" in patch || "desk" in patch) && !("role" in patch)) p.delete("role");
      if ("v" in patch || "desk" in patch) for (const key of ["invMix", "panel", "fresh"]) p.delete(key);
      if (["b", "l", "v", "theme", "band"].some((k) => k in patch)) p.delete("backTheme");
      if (("chart" in patch && patch.chart !== "research") || ("v" in patch && patch.v !== "explore")) {
        p.delete("issuer");
        p.delete("backer");
        p.delete("breakdowns");
      }
      if (
        ("chart" in patch && patch.chart !== "rolling") ||
        ("v" in patch && patch.v !== "explore" && patch.origin !== "explore") ||
        ("ex" in patch && ["removed", "restored"].includes(p.get("flow") ?? ""))
      )
        p.delete("flow");
      if ("chart" in patch && patch.chart !== "coverage") {
        p.delete("field");
        p.delete("missing");
      }
      if ("chart" in patch && patch.chart !== "evidence") {
        p.delete("queue");
        p.delete("gapOrder");
        p.delete("proof");
        p.delete("take");
      }
      if (
        ("chart" in patch && patch.chart !== "review") ||
        ("v" in patch && patch.v !== "explore" && patch.origin !== "explore")
      ) {
        p.delete("reviewList");
        p.delete("focusRound");
      }
      if (["ex", "st", "geo", "from", "to", "b", "l", "band", "reviewList"].some((k) => k in patch))
        p.delete("focusRound");
      if ("ex" in patch && !("benchmark" in patch)) p.delete("benchmark");
      if ("axis" in patch && !("vs" in patch)) p.delete("vs");
      if (resets) {
        p.delete("deal");
        p.delete("round");
        p.delete("page");
        p.delete("origin");
      }
      if (("from" in patch || "to" in patch) && !("compare" in patch)) p.delete("compare");
      if ("deal" in patch) p.delete("round");
      if ("v" in patch && patch.v === "deals" && !("desk" in patch)) p.delete("desk");
      if ("l" in patch || "b" in patch || ("v" in patch && patch.v !== "deals")) p.delete("seg");
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === "") p.delete(key);
        else p.set(key, String(value));
      }
      // Theme Intelligence compares both sides of a tag, so never stack a deal-only filter on it.
      if (p.get("v") === "explore" && p.get("chart") === "themes" && p.has("theme")) {
        if (!("topic" in patch)) p.set("topic", p.get("theme")!);
        if (!("without" in patch)) p.delete("without");
        p.delete("theme");
      }
      const url = path + (p.size ? "?" + p : "");
      if (replace) router.replace(url, { scroll: false });
      else router.push(url, { scroll: false });
      if ("v" in patch || "deal" in patch || "b" in patch || "l" in patch || "page" in patch)
        window.scrollTo(0, 0);
    },
    [path, sp, router],
  );
  return [state, set] as const;
}
