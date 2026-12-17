"use client";
import { evidenceLevels } from "@/lib/financing";
import { queues, type Queue } from "@/lib/evidence";
import { axes, type Axis } from "@/lib/intelligence";
import { useMemo, useCallback } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { lensLabels, exclusionKeys, type Lens } from "@/lib/surface";
import { supported } from "@/lib/query";
import { segments, software, themes } from "@/lib/classification";
import type { Meta, Filters } from "@/lib/types";
export const pages = {
  overview: "Market",
  industries: "Industries",
  deals: "Companies",
  explore: "Research",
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
    "v",
    "ms",
    "g",
    "returnDates",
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
    "omit",
    "quality",
    "driver",
    "issuers",
    "expand",
    "asof",
    "end",
    "depth",
    "stat",
    "returnView",
    "find",
    "cohort",
    "pool",
    "quick",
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
    "pin",
    "cell",
    "first100",
    "take",
    "desk",
    "space",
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
  const to = index("to", meta.months, last)!;
  if (!["cap", "n"].includes(sp.get("ms") ?? "cap")) errors.push("Unknown measure.");
  if (!["m", "q", "y"].includes(sp.get("g") ?? "m")) errors.push("Unknown time grouping.");
  if (sp.get("axis") && !Object.hasOwn(axes, sp.get("axis")!)) errors.push("Unknown comparison dimension.");
  const f: Filters = {
    from: index("from", meta.months, Math.max(0, to - 11))!,
    to,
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
  if (!Object.hasOwn(lensLabels, ex)) errors.push("Unknown round exclusion.");
  if (ex === "custom") {
    try {
      const keys = JSON.parse(sp.get("omit") ?? "null");
      if (!exclusionKeys(keys)) throw Error();
      f.omit = keys.sort();
    } catch {
      errors.push("Invalid company or round selection.");
    }
  } else if (sp.get("omit") !== null) errors.push("Exclusion list requires a custom scenario.");
  const end = sp.get("end");
  const inspected = end ? meta.months.indexOf(end) : f.to;
  if (end && (inspected < f.to - f.from || inspected > f.to))
    errors.push("Window is outside the selected history.");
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
  const pool = sp.get("pool")?.split(",") ?? null;
  if (
    pool &&
    (view !== "deals" ||
      sp.get("asof") !== meta.runId ||
      pool.length > 250 ||
      new Set(pool).size !== pool.length ||
      pool.some((id) => !/^[-.:_a-zA-Z0-9]{1,100}$/.test(id)))
  )
    errors.push("Invalid or outdated financing selection. Open the current release.");
  if (!["tracked", "period"].includes(sp.get("cohort") ?? "period"))
    errors.push("Unknown leadership ranking.");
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
    quick: sp.get("quick") === "1",
    pool,
    cohort: sp.get("cohort") === "tracked" ? ("tracked" as const) : ("period" as const),
    find: sp.get("find") ?? "",
    returnView: sp.get("returnView"),
    inspected,
    asof: sp.get("asof"),
    stat: sp.get("stat"),
    driver: sp.get("driver"),
    quality: sp.get("quality"),
    issuers: sp.get("issuers") === "1",
    expand: sp.get("expand"),
    depth: Math.max(5, Math.min(10000, Math.floor(Number(sp.get("depth")) || 5))),
    peers,
    axis: (Object.hasOwn(axes, sp.get("axis") ?? "") ? sp.get("axis") : "geo") as Axis,
    against: sp.get("vs"),
    benchmark: (["top10", "top50", "m100", "m500", "b1", "custom"] as const).find(
      (x) => sp.get("benchmark") === x,
    ),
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
    space: sp.get("space"),
    desk:
      ["leadership", "companies", "investors", "compare", "watch"].find((x) => x === sp.get("desk")) ??
      "rounds",
    reviewList:
      (["all", "public", "mismatch", "repriced"] as const).find((v) => v === sp.get("reviewList")) ?? "all",
    flow: sp.get("flow") ?? "current",
    focusRound: sp.get("focusRound"),
    cell: sp.get("cell"),
    first100: view === "overview" && sp.get("first100") === "1",
    pin: view === "overview" ? sp.get("pin") : null,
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
        "structure",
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
    path = usePathname();
  const raw = useMemo(() => (meta ? parseState(meta, sp) : null), [meta, sp]);
  // The market is unchanged during scrubbing, table expansion and search.
  const signature = JSON.stringify(raw?.f ?? null);
  const filters = useMemo(() => JSON.parse(signature) as Filters | null, [signature]);
  const state = useMemo(() => (raw && filters ? { ...raw, f: filters } : null), [raw, filters]);
  const set = useCallback<Setter>(
    (patch, replace = false) => {
      const p = new URLSearchParams(window.location.search);
      p.delete("answer");
      // Monthly Changes is a one-month report. Remember the multi-month
      // dashboard selection through report navigation and round drill-down.
      if (meta && patch.chart === "monitor" && !(p.get("chart") === "monitor" && p.get("v") === "explore")) {
        const { f } = parseState(meta, p);
        if (f.from !== f.to)
          p.set(
            "returnDates",
            [
              meta.months[f.from],
              meta.months[f.to],
              f.compareFrom == null ? "" : meta.months[f.compareFrom],
            ].join(","),
          );
        patch = {
          ...patch,
          from: meta.months[f.to],
          to: meta.months[f.to],
          compare: f.from === f.to ? p.get("compare") : null,
        };
      } else if (
        p.has("returnDates") &&
        patch.origin !== "explore" &&
        (("chart" in patch && patch.chart !== "monitor") || ("v" in patch && patch.v !== "explore"))
      ) {
        const [from, to, compare] = p.get("returnDates")!.split(",");
        if (!("from" in patch || "to" in patch)) patch = { ...patch, from, to, compare: compare || null };
        p.delete("returnDates");
      }
      if (
        p.get("axis") === "period" &&
        ("from" in patch || "to" in patch || "compare" in patch) &&
        !("vs" in patch)
      )
        p.delete("vs");
      if (
        "v" in patch ||
        "ex" in patch ||
        "from" in patch ||
        "to" in patch ||
        "st" in patch ||
        "geo" in patch ||
        "l" in patch ||
        "b" in patch ||
        "band" in patch ||
        patch.deal === null
      )
        p.delete("returnView");
      if (
        "v" in patch ||
        "desk" in patch ||
        "st" in patch ||
        "geo" in patch ||
        "b" in patch ||
        "from" in patch ||
        "to" in patch ||
        "l" in patch ||
        "band" in patch ||
        "theme" in patch ||
        "seg" in patch
      ) {
        p.delete("find");
        p.delete("pool");
        p.delete("quick");
      }
      if ("v" in patch || "desk" in patch) p.delete("cohort");
      if ("ex" in patch || "omit" in patch || "cohort" in patch) p.delete("pool");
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
      if (("desk" in patch || "v" in patch) && !("space" in patch)) p.delete("space");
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
      if ("ex" in patch && patch.ex !== "custom") p.delete("omit");
      if (
        ["from", "to"].some((k) => k in patch) ||
        ("chart" in patch && patch.chart !== "rolling") ||
        ("v" in patch && patch.v !== "explore" && patch.origin !== "explore")
      )
        p.delete("end");
      if (
        ["flow", "end", "ex", "b", "l", "geo", "band", "st", "from", "to", "compare", "chart"].some(
          (k) => k in patch,
        ) ||
        ("v" in patch && patch.origin !== "explore" && patch.v !== "explore")
      )
        for (const k of ["quality", "driver", "depth", "issuers", "expand"]) p.delete(k);
      if ("chart" in patch && patch.chart !== "structure") p.delete("stat");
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
      const marketProfile =
        (patch.v === "deals" && patch.origin === "overview") ||
        (patch.v === "overview" && p.get("origin") === "overview");
      if (
        !marketProfile &&
        ("v" in patch || ["b", "l", "st", "geo", "band", "theme", "seg", "ex"].some((k) => k in patch))
      )
        p.delete("pin");
      if (("v" in patch && !marketProfile) || "b" in patch || "l" in patch) p.delete("cell");
      if ("v" in patch && !marketProfile) p.delete("first100");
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
      // The entire dashboard is a single client route. Commit search parameters
      // synchronously so a second action always sees the previous one. Next's
      // patched History API also updates useSearchParams and back/forward.
      if (replace) window.history.replaceState(null, "", url);
      else if (url !== path + window.location.search) window.history.pushState(null, "", url);
      if (
        ("v" in patch && !(patch.v === "overview" && "cell" in patch)) ||
        "deal" in patch ||
        (("b" in patch || "l" in patch) && !("cell" in patch)) ||
        ("page" in patch && !("find" in patch))
      )
        window.scrollTo(0, 0);
    },
    [path, meta],
  );
  return [state, set] as const;
}
