import { describe, expect, it } from "vitest";
import { fixture, st, tiny } from "./helpers";
import { buildSlugMaps, slugify, uniqueSlugs } from "../slug";
import { breadcrumb, children, legacyRedirect, parentScope, parseCompanyId, parseScopePath, parseThemeSlug, scopeHref, scopePath, type Scope } from "../scope";
import { activePreset, defaultGlobalState, parseGlobalState, patchQuery, presetRange, PRESETS, serializeGlobalState, type GlobalState } from "../urlState";

describe("slugs", () => {
  it("kebab-cases names", () => {
    expect(slugify("Business & productivity software")).toBe("business-productivity-software");
    expect(slugify("Industrials, energy & mobility")).toBe("industrials-energy-mobility");
    expect(slugify("Consumer services, travel & hospitality")).toBe("consumer-services-travel-hospitality");
    expect(slugify("Cryptocurrency/Blockchain")).toBe("cryptocurrency-blockchain");
  });

  it("are unique per level for the production tree", () => {
    const ds = fixture();
    const s = buildSlugMaps(ds.meta);
    expect(new Set(s.branchSlug).size).toBe(ds.meta.branches.length);
    expect(new Set(s.leafSlug).size).toBe(ds.meta.leaves.length);
    expect(s.branchSlug[0]).toBe("software");
    expect(s.leafSlug[1]).toBe("business-productivity-software");
  });

  it("disambiguate collisions with the id", () => {
    expect(uniqueSlugs([{ id: "a", name: "Other" }, { id: "b", name: "Other" }, { id: "c", name: "Third" }])).toEqual(["other-a", "other-b", "third"]);
  });

  it("round-trip every explore scope through its path and href", () => {
    const ds = fixture();
    const scopes: Scope[] = [{ kind: "all" }];
    for (const b of ds.meta.branches) scopes.push({ kind: "branch", branch: b.id });
    for (const l of ds.meta.leaves) {
      scopes.push({ kind: "leaf", leaf: l.id });
      scopes.push({ kind: "segment", leaf: l.id, segment: "ai" });
      scopes.push({ kind: "segment", leaf: l.id, segment: "other" });
    }
    for (const s of scopes) {
      const p = scopePath(ds, s)!;
      expect(parseScopePath(ds, p)).toEqual(s);
      const href = scopeHref(ds, s);
      expect(parseScopePath(ds, href.split("/").slice(2).filter(Boolean))).toEqual(s);
    }
    expect(parseScopePath(ds, ["software", "business-productivity-software", "ai"])).toEqual({ kind: "segment", leaf: "1.2", segment: "ai" });
  });

  it("round-trip companies and themes", () => {
    const ds = fixture();
    for (const id of [...ds.index!.byCompany.keys()].slice(0, 50)) {
      const href = scopeHref(ds, { kind: "company", companyId: id });
      expect(parseCompanyId(ds, href.split("/")[2])).toEqual({ kind: "company", companyId: id });
    }
    for (const t of ds.themes) expect(parseThemeSlug(ds, scopeHref(ds, { kind: "theme", vertical: t.name }).split("/")[2])).toEqual({ kind: "theme", vertical: t.name });
    expect(ds.themes.find((t) => t.name === "Artificial Intelligence & Machine Learning")!.slug).toBe("artificial-intelligence-machine-learning");
  });

  it("reject unknown, misplaced and non-drillable paths", () => {
    const ds = fixture();
    expect(parseScopePath(ds, ["nope"])).toBeNull();
    expect(parseScopePath(ds, ["hardware-semiconductors", "business-productivity-software"])).toBeNull();
    expect(parseScopePath(ds, ["software", "business-productivity-software", "under-floor"])).toBeNull();
    expect(parseScopePath(ds, ["software", "business-productivity-software", "ai", "x"])).toBeNull();
    expect(parseCompanyId(ds, "no-such-company")).toBeNull();
  });
});

describe("tree navigation", () => {
  it("parents, children and breadcrumbs", () => {
    const ds = tiny();
    const seg: Scope = { kind: "segment", leaf: "1.2", segment: "ai" };
    expect(parentScope(ds, seg)).toEqual({ kind: "leaf", leaf: "1.2" });
    expect(parentScope(ds, { kind: "leaf", leaf: "1.2" })).toEqual({ kind: "branch", branch: "1" });
    expect(parentScope(ds, { kind: "branch", branch: "1" })).toEqual({ kind: "all" });
    expect(parentScope(ds, { kind: "all" })).toBeNull();
    expect(parentScope(ds, { kind: "company", companyId: "c1" })).toEqual({ kind: "segment", leaf: "1.1", segment: "ai" });
    expect(children(ds, { kind: "all" }).map((c) => c.key)).toEqual(["1", "2", "U"]);
    expect(children(ds, { kind: "branch", branch: "1" }).map((c) => c.key)).toEqual(["1.1", "1.2"]);
    const segs = children(ds, { kind: "leaf", leaf: "1.2" });
    expect(segs.map((c) => [c.key, c.drillable])).toEqual([["ai", true], ["other", true], ["under-floor", false]]);
    expect(segs[2].name).toBe("Deals under $100M");
    expect(children(ds, seg).map((c) => c.key)).toEqual(["c2", "c4"]);
    expect(children(ds, { kind: "company", companyId: "c1" }).map((c) => c.hash)).toEqual(["deal-d4", "deal-d5"]);
    const bc = breadcrumb(ds, { kind: "company", companyId: "c1" }, st(ds, { gran: "year" }));
    expect(bc.map((c) => c.label)).toEqual(["All VC", "Software", "Infrastructure & developer software", "AI and machine learning (PitchBook vertical)", "Company c1"]);
    expect(bc[1].href).toBe("/explore/software?g=y");
    expect(bc[4]).toMatchObject({ href: "/company/c1?g=y", current: true });
    expect(breadcrumb(ds, { kind: "theme", vertical: "SaaS" })[0]).toMatchObject({ label: "Themes", href: "/themes" });
  });
});

describe("URL state", () => {
  const ds = fixture();
  const meta = ds.meta;

  it("defaults to Jan 2019 to data end, quarterly, capital", () => {
    const d = parseGlobalState(meta, "");
    expect(d).toEqual(defaultGlobalState(meta));
    expect(meta.months[d.from]).toBe("2019-01");
    expect(d.to).toBe(meta.months.length - 1);
    expect(d.gran).toBe("quarter");
    expect(serializeGlobalState(meta, d).toString()).toBe("");
  });

  it("keeps v1 names and validates against Meta", () => {
    const s = parseGlobalState(meta, "from=2024-01&to=2022-06&g=m&ms=n&st=later&geo=asia&band=ge100&split=geo&x=25");
    expect(s).toMatchObject({ from: meta.months.indexOf("2022-06"), to: meta.months.indexOf("2024-01"), gran: "month", measure: "n", stage: 3, geo: 2, band: 5, split: "geo", exclude: 25 });
    const bad = parseGlobalState(meta, { from: "1999-01", g: "w", ms: "x", st: "mega", geo: ["mars"], band: "huge", split: "leaf", x: "-3" });
    expect(bad).toEqual(defaultGlobalState(meta));
    expect(parseGlobalState(meta, "x=0").exclude).toBeNull();
    expect(parseGlobalState(meta, "x=2.5").exclude).toBeNull();
  });

  it("round-trips any valid state", () => {
    const grans: GlobalState["gran"][] = ["month", "quarter", "year"];
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let k = 0; k < 500; k++) {
      const a = rnd(meta.months.length);
      const b = rnd(meta.months.length);
      const pick = <T,>(xs: T[]) => xs[rnd(xs.length)];
      const s: GlobalState = {
        from: Math.min(a, b),
        to: Math.max(a, b),
        gran: pick(grans),
        measure: pick(["cap", "n"] as const),
        split: pick([null, "stage", "geo", "band"] as const),
        stage: pick([null, 0, 1, 2, 3]),
        geo: pick([null, 0, 1, 2, 3]),
        band: pick([null, 0, 1, 2, 3, 4, 5]),
        exclude: pick([null, 1, 10, 25, 1000]),
      };
      expect(parseGlobalState(meta, serializeGlobalState(meta, s))).toEqual(s);
      expect(parseGlobalState(meta, `?${serializeGlobalState(meta, s).toString()}`)).toEqual(s);
    }
  });

  it("patches keep page-local params", () => {
    const q = patchQuery(meta, "q=abc&g=y&st=seed", { stage: null, exclude: 10 }, { sort: "size" });
    const sp = new URLSearchParams(q.slice(1));
    expect(sp.get("q")).toBe("abc");
    expect(sp.get("sort")).toBe("size");
    expect(sp.get("st")).toBeNull();
    expect(sp.get("g")).toBe("y");
    expect(sp.get("x")).toBe("10");
  });

  it("presets", () => {
    const last = meta.months.length - 1;
    expect(presetRange(meta, "ytd")).toEqual([meta.months.indexOf("2026-01"), last]);
    expect(presetRange(meta, "t12m")).toEqual([last - 11, last]);
    expect(presetRange(meta, "l3y")).toEqual([meta.months.indexOf("2023-01"), last]);
    expect(presetRange(meta, "since2019")).toEqual([0, last]);
    expect(activePreset(meta, defaultGlobalState(meta))).toBe("since2019");
    expect(PRESETS).toHaveLength(4);
  });

  it("redirects v1 links", () => {
    expect(legacyRedirect(ds, "v=industries&b=1&l=1.2&g=y")).toBe("/explore/software/business-productivity-software?g=y");
    expect(legacyRedirect(ds, "v=deals&st=later")).toBe("/companies?st=later");
    expect(legacyRedirect(ds, "b=4")).toBe("/explore/healthcare-life-sciences");
    expect(legacyRedirect(ds, "g=y")).toBeNull();
  });
});
