import { useState, useSyncExternalStore, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Dialog, Icon, type Props } from "./Atlas";
import { companyKey, saveView, viewPath, type SavedView } from "@/lib/research";
import { CopyView } from "./CopyView";
import { rangeText } from "./views/util";
import type { Deal } from "@/lib/types";
import s from "./views/Research.module.css";

type Library = {
  scenarios?: { name: string; keys: string[] }[];
  pins?: string[];
  recent?: string[];
  views: SavedView[];
  watched: string[];
};
function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener("atlas:change", update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener("atlas:change", update);
  };
}
export function useLibrary(p: Props) {
  const key = "atlas.v1." + (p.data.meta.runId === "SYNTHETIC" ? "demo" : "market");
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const [error, fail] = useState("");
  const store = useMemo<Library>(() => {
    try {
      const parsed = JSON.parse(raw ?? "null");
      if (Array.isArray(parsed?.views) && Array.isArray(parsed.watched)) return parsed;
    } catch {}
    return { views: [], watched: [] };
  }, [raw]);
  function update(patch: Partial<Library>) {
    try {
      localStorage.setItem(key, JSON.stringify({ ...store, ...patch }));
      window.dispatchEvent(new Event("atlas:change"));
      fail("");
      return true;
    } catch {
      fail("Unable to save. Allow storage for this site.");
      return false;
    }
  }
  return { ...store, update, error };
}
export function Watch({ p, deal }: { p: Props; deal: Deal }) {
  const { watched, update, error } = useLibrary(p);
  const id = companyKey(deal);
  const on = watched.includes(id);
  return (
    <>
      <button
        className={s.watch}
        aria-pressed={on}
        onClick={() => update({ watched: on ? watched.filter((k) => k !== id) : [...watched, id] })}
      >
        <Icon name="bookmark" />
        {on ? "Watching" : "Watch"}
      </button>
      {error && <small role="alert">{error}</small>}
    </>
  );
}
export function Saved({ p }: { p: Props }) {
  const [open, show] = useState(false);
  const [name, rename] = useState("");
  const [rolling, roll] = useState(!p.st.deal);
  const { views, update, error, watched, scenarios = [] } = useLibrary(p);
  const sp = useSearchParams(),
    meta = p.data.meta;
  const taken = views.some((v) => v.name.toLowerCase() === name.trim().toLowerCase());
  return (
    <>
      <button className={s.action} onClick={() => show(true)}>
        <Icon name="bookmark" />
        Saved Views{views.length ? " · " + views.length : ""}
      </button>
      {open && (
        <Dialog title="Saved Views" close={() => show(false)}>
          <div className="row">
            <CopyView p={p} />
            <button
              className="txt"
              disabled={!p.data.deals || p.blocked}
              onClick={() => {
                show(false);
                p.model();
              }}
            >
              Scenarios · {scenarios.length} <Icon name="arrow" />
            </button>
          </div>
          <form
            className={s.save}
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim() || taken) return;
              if (update({ views: [...views, saveView(name.trim(), sp.toString(), meta, p.st.f, rolling)] }))
                rename("");
            }}
          >
            <label>
              View Name
              <input
                maxLength={55}
                placeholder="Name This View"
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <label>
              Period
              <select
                value={rolling ? "rolling" : "fixed"}
                onChange={(e) => roll(e.target.value === "rolling")}
              >
                <option value="fixed">{rangeText(meta, p.st.f)} · Fixed</option>
                <option value="rolling">Rolling · Last {p.st.f.to - p.st.f.from + 1} Months</option>
              </select>
            </label>
            {taken && <small>Choose a unique name.</small>}
            <button disabled={taken || !name.trim()} className="btn primary">
              Save Current View
            </button>
          </form>
          {error && <p role="alert">{error}</p>}
          {views.map((v) => {
            const path = viewPath(v, meta);
            return (
              <div key={v.name} className={s.line}>
                {path ? (
                  <Link href={path} onClick={() => show(false)}>
                    {v.name}
                    <small>{v.months ? "Rolling · " + v.months + " mo" : "Fixed Dates"}</small>
                  </Link>
                ) : (
                  <span>{v.name} · Unavailable</span>
                )}
                <button
                  className="txt"
                  aria-label={"Remove " + v.name}
                  onClick={() => update({ views: views.filter((x) => x !== v) })}
                >
                  Remove
                </button>
              </div>
            );
          })}
          <button
            className="txt"
            onClick={() => {
              show(false);
              p.set({ v: "deals", desk: "watch" });
            }}
          >
            Watchlist · {watched.length}
            <Icon name="arrow" />
          </button>
          <p className="small">
            Saved on this browser and site. Views remember URL filters and dates. Rolling views open the
            latest matching period. Copy Link includes the current market, period and release ID. Local review
            decisions stay in this browser.
          </p>
        </Dialog>
      )}
    </>
  );
}
