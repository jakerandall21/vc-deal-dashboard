"use client";
import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Filters, Meta } from "@/lib/types";

export type View = "overview" | "industries" | "deals" | "methods";

export interface UrlState {
  view: View;
  f: Filters;
  pct: boolean;
  heat: "level" | "change";
  topN: number;
}

export function defaultRange(meta: Meta): [number, number] {
  // Default: last three complete calendar years plus year to date.
  const last = meta.months.length - 1;
  const y = Number(meta.dataEnd.slice(0, 4)) - 3;
  const from = Math.max(0, meta.months.indexOf(`${y}-01`));
  return [from, last];
}

export function useUrlState(meta: Meta | null) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const state: UrlState | null = useMemo(() => {
    if (!meta) return null;
    const idx = (k: string, d: number) => {
      const v = sp.get(k);
      const i = v ? meta.months.indexOf(v) : -1;
      return i >= 0 ? i : d;
    };
    const [d0, d1] = defaultRange(meta);
    const num = (k: string, list: { id: string }[]) => {
      const v = sp.get(k);
      const i = v ? list.findIndex((x) => x.id === v) : -1;
      return i >= 0 ? i : null;
    };
    const g = sp.get("g");
    const leaf = sp.get("l");
    const branch = sp.get("b");
    const f: Filters = {
      from: idx("from", d0),
      to: idx("to", d1),
      gran: g === "m" ? "month" : g === "q" ? "quarter" : "year",
      measure: sp.get("ms") === "n" ? "n" : "cap",
      branch: branch && meta.branches.some((b) => b.id === branch) ? branch : null,
      leaf: leaf && meta.leaves.some((l) => l.id === leaf) ? leaf : null,
      stage: num("st", meta.stages),
      geo: num("geo", meta.geos),
      band: num("band", meta.bands),
    };
    if (f.from > f.to) [f.from, f.to] = [f.to, f.from];
    const v = sp.get("v");
    return {
      view: (["overview", "industries", "deals", "methods"].includes(v ?? "") ? v : "overview") as View,
      f,
      pct: sp.get("pct") === "1",
      heat: sp.get("heat") === "change" ? "change" : "level",
      topN: [10, 25, 50, 100].includes(Number(sp.get("n"))) ? Number(sp.get("n")) : 25,
    };
  }, [sp, meta]);

  const set = useCallback(
    (patch: Record<string, string | number | null | undefined>) => {
      const p = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined || v === "") p.delete(k);
        else p.set(k, String(v));
      }
      const q = p.toString();
      router.push(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [sp, router, pathname],
  );
  return [state, set] as const;
}
