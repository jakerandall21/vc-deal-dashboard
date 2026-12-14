"use client";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { Cubes, Deal, Meta } from "@/lib/types";
import { createDataset, type Dataset } from "@/lib/v2";

/** Load one data file. Production serves gzip bytes flagged by X-Data-Gzip; the browser gunzips them. */
async function load<T>(name: string): Promise<T> {
  const r = await fetch(`/api/data/${name}`, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${name} returned ${r.status}`);
  if (r.headers.get("x-data-gzip") === "1" && r.body) {
    return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).json();
  }
  return r.json();
}

/** Loading state of the deal rows, which arrive after meta and cubes. */
export type RowsStatus = "loading" | "ready" | "error";

export type DataState =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "ready"; ds: Dataset; rows: RowsStatus; rowsError: string | null };

const DataContext = createContext<DataState>({ status: "loading" });

interface Raw {
  meta: Meta;
  cubes: Cubes;
  deals: Deal[] | null;
  rows: RowsStatus;
  rowsError: string | null;
}

/**
 * Loads meta.json and cubes.json, then deals.json, once per session. Mounted in the root
 * layout so route changes never refetch. The Dataset is rebuilt when the deal rows arrive.
 */
export function DataProvider({ children }: { children: React.ReactNode }) {
  const [raw, setRaw] = useState<Raw | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([load<Meta>("meta.json"), load<Cubes>("cubes.json")])
      .then(([meta, cubes]) => {
        if (!live) return;
        setRaw({ meta, cubes, deals: null, rows: "loading", rowsError: null });
        load<Deal[]>("deals.json")
          .then((deals) => live && setRaw((r) => (r ? { ...r, deals, rows: "ready" } : r)))
          .catch((e: unknown) => live && setRaw((r) => (r ? { ...r, rows: "error", rowsError: String(e instanceof Error ? e.message : e) } : r)));
      })
      .catch((e: unknown) => live && setError(String(e instanceof Error ? e.message : e)));
    return () => {
      live = false;
    };
  }, []);

  const value = useMemo<DataState>(() => {
    if (error) return { status: "error", error };
    if (!raw) return { status: "loading" };
    return { status: "ready", ds: createDataset(raw.meta, raw.cubes, raw.deals), rows: raw.rows, rowsError: raw.rowsError };
  }, [raw, error]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

/** The data state: loading, error, or ready with the Dataset and the deal-row status. */
export function useData(): DataState {
  return useContext(DataContext);
}

/** The Dataset when ready, else null. */
export function useDataset(): Dataset | null {
  const d = useData();
  return d.status === "ready" ? d.ds : null;
}
