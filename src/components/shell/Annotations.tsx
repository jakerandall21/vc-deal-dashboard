"use client";
import Link from "next/link";
import type { Coverage, Crumb, DataWarning, LensInfo, OverlapCaveat, Source } from "@/lib/v2";
import { useData } from "./DataProvider";
import s from "./page.module.css";
import t from "./table.module.css";

const SOURCE_TEXT: Record<Source, string> = {
  pivot: "pivot tables",
  rows: "deal rows",
};

/** Coverage tag: source and coverage text, rendered by every panel. */
export function CoverageTag({ coverage, mixed }: { coverage: Coverage; mixed?: boolean }) {
  return (
    <p className={s.coverage} data-coverage={coverage.source}>
      <strong>Coverage:</strong> {coverage.text}. From the {SOURCE_TEXT[coverage.source]}.
      {mixed ? " Mixes pivot totals with deal rows; the text says how." : ""}
    </p>
  );
}

/** Everything a result says about itself besides its numbers: lens, warnings, notes and the theme overlap caveat. */
export function ResultNotes({
  lens,
  warnings,
  notes,
  overlap,
}: {
  lens?: LensInfo | null;
  warnings?: DataWarning[];
  notes?: string[];
  overlap?: OverlapCaveat | null;
}) {
  const items: { key: string; cls?: string; node: React.ReactNode }[] = [];
  if (overlap) items.push({ key: "overlap", cls: s.warning, node: overlap.text });
  if (lens) items.push({ key: "lens", cls: s.lens, node: lens.text });
  (warnings ?? []).forEach((w, i) =>
    items.push({
      key: `w${i}`,
      cls: s.warning,
      node: (
        <>
          <strong>Data warning:</strong> {w.text}
        </>
      ),
    }),
  );
  (notes ?? []).forEach((n, i) => items.push({ key: `n${i}`, node: n }));
  if (!items.length) return null;
  return (
    <ul className={s.notes}>
      {items.map((x) => (
        <li key={x.key} className={x.cls}>
          {x.node}
        </li>
      ))}
    </ul>
  );
}

/** Visible explanation when the data cannot answer. Adds a line when the deal rows failed to load. */
export function UnavailableNote({ reason }: { reason: string }) {
  const d = useData();
  const failed = d.status === "ready" && d.rows === "error";
  return (
    <p className={s.unavailable} data-unavailable="">
      {reason}
      {failed && /loading/i.test(reason) ? " The deal rows failed to load, so this will not fill in until the page is reloaded." : ""}
    </p>
  );
}

/** Breadcrumb: nav with an ordered list of links; the last item is the current page. */
export function Breadcrumb({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className={s.crumbs}>
      <ol>
        {crumbs.map((c) => (
          <li key={c.href}>
            {c.current ? (
              <span aria-current="page">{c.label}</span>
            ) : (
              <Link href={c.href}>{c.label}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Focusable, labelled scroll container so wide tables never widen the page. */
export function TableScroll({ label, tall, children, scrollRef }: { label: string; tall?: boolean; children: React.ReactNode; scrollRef?: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={scrollRef} className={tall ? `${t.scroll} ${t.tall}` : t.scroll} role="group" aria-label={label} tabIndex={0} data-table-scroll="">
      {children}
    </div>
  );
}
