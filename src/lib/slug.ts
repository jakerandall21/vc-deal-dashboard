import type { Meta } from "./types";

/**
 * Kebab-case slug of a display name: lowercase ASCII letters and digits joined by single
 * hyphens. "Business & productivity software" -> "business-productivity-software".
 */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Slug lookups for the industry tree, built once from Meta. Slugs are unique per level. */
export interface SlugMaps {
  /** Slug per branch, aligned with meta.branches. */
  branchSlug: string[];
  /** Slug per leaf, aligned with meta.leaves. */
  leafSlug: string[];
  /** Branch slug -> index into meta.branches. */
  branchBySlug: Map<string, number>;
  /** Leaf slug -> index into meta.leaves. */
  leafBySlug: Map<string, number>;
  /** Branch id -> index into meta.branches. */
  branchById: Map<string, number>;
  /** Leaf id -> index into meta.leaves. */
  leafById: Map<string, number>;
}

/**
 * Give every name a unique slug within its list. A collision gets the item id appended
 * ("other-1-4"), so slugs stay stable as long as names and ids do.
 */
export function uniqueSlugs(items: { id: string; name: string }[]): string[] {
  const base = items.map((x) => slugify(x.name) || slugify(x.id) || "item");
  const count = new Map<string, number>();
  for (const b of base) count.set(b, (count.get(b) ?? 0) + 1);
  const out: string[] = [];
  const used = new Set<string>();
  items.forEach((x, i) => {
    let s = base[i];
    if (count.get(s)! > 1) s = `${s}-${slugify(x.id)}`;
    while (used.has(s)) s = `${s}-${i}`;
    used.add(s);
    out.push(s);
  });
  return out;
}

/** Build branch and leaf slug maps from Meta. */
export function buildSlugMaps(meta: Meta): SlugMaps {
  const branchSlug = uniqueSlugs(meta.branches);
  const leafSlug = uniqueSlugs(meta.leaves);
  return {
    branchSlug,
    leafSlug,
    branchBySlug: new Map(branchSlug.map((s, i) => [s, i])),
    leafBySlug: new Map(leafSlug.map((s, i) => [s, i])),
    branchById: new Map(meta.branches.map((b, i) => [b.id, i])),
    leafById: new Map(meta.leaves.map((l, i) => [l.id, i])),
  };
}
