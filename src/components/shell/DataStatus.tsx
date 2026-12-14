"use client";
import { capText } from "@/lib/v2";
import { useData } from "./DataProvider";
import s from "./shell.module.css";

/**
 * Always-mounted live regions for the data load. role="status" announces loading progress
 * politely; role="alert" carries load failures. Both are visible text.
 */
export function DataStatus() {
  const d = useData();
  let status = "";
  let alert = "";
  if (d.status === "loading") status = "Loading PitchBook data.";
  else if (d.status === "error") alert = `The data could not be loaded (${d.error}). Reload the page to try again.`;
  else if (d.rows === "loading")
    status = `Deal rows of ${capText(d.ds.meta.dealFloor)} or more are still loading. Totals from the pivot tables are ready; panels that need deal rows fill in when they arrive.`;
  else if (d.rows === "error")
    alert = `Deal rows could not be loaded (${d.rowsError}). Totals from the pivot tables are shown; panels that need deal rows say so. Reload the page to try again.`;
  return (
    <div className={s.frame} data-print="hide">
      <p role="status" className={s.status}>
        {status}
      </p>
      <p role="alert" className={s.alert}>
        {alert}
      </p>
    </div>
  );
}
