"use client";
import { useEffect } from "react";
import Link from "next/link";
import { useData } from "./DataProvider";
import p from "./page.module.css";

const SITE = "Venture deal activity";

/** Set the document title for pages whose title depends on loaded data (scope, company or theme name). */
export function useDocumentTitle(title: string | null) {
  useEffect(() => {
    if (title) document.title = `${title} | ${SITE}`;
  }, [title]);
}

/** Placeholder while the data loads or after it failed; the live announcement is in the layout's status line. */
export function Pending({ title }: { title?: string }) {
  const d = useData();
  return (
    <div className={p.pageHead}>
      {title && <h1>{title}</h1>}
      <p className={p.status}>
        {d.status === "error"
          ? "This page needs the data, which could not be loaded."
          : d.status === "ready" && d.rows === "error"
            ? "This page needs the deal rows, which could not be loaded."
            : d.status === "ready"
              ? "Waiting for the deal rows to load."
              : "Waiting for the data to load."}
      </p>
    </div>
  );
}

/** Not-found message with a link back. Used for unknown paths, companies and themes. */
export function NotFound({ title, text, back, backLabel }: { title: string; text: string; back: string; backLabel: string }) {
  return (
    <div className={p.notFound}>
      <h1>{title}</h1>
      <p>{text}</p>
      <p>
        <Link href={back}>{backLabel}</Link>
      </p>
    </div>
  );
}
