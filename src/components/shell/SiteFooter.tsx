"use client";
import { monthLabel } from "@/lib/query";
import { useDataset } from "./DataProvider";
import s from "./shell.module.css";

/** Footer with the source line from meta. */
export function SiteFooter() {
  const ds = useDataset();
  return (
    <footer className={s.footer}>
      <div className={s.frame}>
        {ds ? (
          <p>
            Source: PitchBook Data, Inc. {ds.meta.universe} Run {ds.meta.runId}, pulled {ds.meta.pulledOn}. Months from{" "}
            {monthLabel(ds.meta.preliminaryFrom)} are preliminary. Internal use only.
          </p>
        ) : (
          <p>Source: PitchBook Data, Inc. Internal use only.</p>
        )}
      </div>
    </footer>
  );
}
