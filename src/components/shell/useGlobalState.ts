"use client";
import { useCallback, useMemo } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { GLOBAL_KEYS, parseGlobalState, patchQuery, queryString, type Dataset, type GlobalState } from "@/lib/v2";

export type LocalPatch = Record<string, string | number | null | undefined>;

export interface UrlState {
  /** Parsed global state; null until the Dataset is ready. */
  state: GlobalState | null;
  /** Current query params (read-only). */
  params: URLSearchParams;
  pathname: string;
  /** Apply a global and/or page-local patch to the current URL (pushes a history entry unless replace). */
  update: (patch: Partial<GlobalState>, local?: LocalPatch, opts?: { replace?: boolean }) => void;
  /** Href for an internal path that carries the current global state (and optional page-local params). */
  href: (path: string, local?: LocalPatch) => string;
  /** Href for the current path with a patch applied (for links that set a filter). */
  patchHref: (patch: Partial<GlobalState>, local?: LocalPatch) => string;
}

/** Query string of the global keys only, used before meta has loaded. */
function rawGlobalQuery(sp: URLSearchParams): string {
  const out = new URLSearchParams();
  for (const k of GLOBAL_KEYS) {
    const v = sp.get(k);
    if (v !== null) out.set(k, v);
  }
  const q = out.toString();
  return q ? `?${q}` : "";
}

/**
 * Global page state lives in the URL. Reading uses parseGlobalState; writing uses patchQuery
 * and the History API, which Next.js folds into its router so useSearchParams updates without
 * a server round trip. Links are built with queryString so the state travels across pages.
 */
export function useGlobalState(ds: Dataset | null): UrlState {
  const sp = useSearchParams();
  const pathname = usePathname();
  const params = useMemo(() => new URLSearchParams(sp.toString()), [sp]);
  const state = useMemo(() => (ds ? parseGlobalState(ds.meta, params) : null), [ds, params]);

  const update = useCallback<UrlState["update"]>(
    (patch, local, opts) => {
      if (!ds) return;
      const q = patchQuery(ds.meta, window.location.search, patch, local);
      const url = `${window.location.pathname}${q}`;
      if (opts?.replace) window.history.replaceState(null, "", url);
      else window.history.pushState(null, "", url);
    },
    [ds],
  );

  const href = useCallback<UrlState["href"]>(
    (path, local) => {
      if (!ds || !state) return `${path}${rawGlobalQuery(params)}`;
      return `${path}${queryString(ds.meta, state, local)}`;
    },
    [ds, state, params],
  );

  const patchHref = useCallback<UrlState["patchHref"]>(
    (patch, local) => (ds ? `${pathname}${patchQuery(ds.meta, params, patch, local)}` : pathname),
    [ds, params, pathname],
  );

  return { state, params, pathname, update, href, patchHref };
}
