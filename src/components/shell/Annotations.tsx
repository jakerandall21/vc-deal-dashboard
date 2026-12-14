"use client";
import Link from "next/link";
import { pctText, type Coverage, type Crumb, type DataWarning, type LensInfo, type OverlapCaveat, type Source } from "@/lib/v2";
import { CoverageTag as VizCoverageTag } from "@/components/viz";
import { useData } from "./DataProvider";
import s from "./page.module.css";
import t from "./table.module.css";

const SOURCE_TEXT: Record<Source, string> = {
  pivot: "pivot tables",
  rows: "deal rows",
};

const SOURCE_EXPLAIN: Record<Source, string> = {
  pivot: "Totals from the PitchBook pivot tables, which cover deals of every size.",
  rows: "Built from individual deal records. Smaller deals are not in the records, so totals are lower than for all deals.",
};

/**
 * Coverage tag rendered by every panel: the viz tag (label, share detail, disclosure with
 * the full coverage text). `inline` drops the paragraph wrapper, for a chart frame's meta slot.
 */
export function CoverageTag({ coverage, mixed, inline }: { coverage: Coverage; mixed?: boolean; inline?: boolean }) {
  const detail = coverage.source === "rows" && coverage.share != null ? `${pctText(coverage.share)} of capital` : undefined;
  const explanation = `${coverage.text}. From the ${SOURCE_TEXT[coverage.source]}. ${SOURCE_EXPLAIN[coverage.source]}${mixed ? " This panel mixes pivot totals with deal rows; the notes say how." : ""}`;
  const tag = <VizCoverageTag variant={coverage.source === "pivot" ? "all" : "large"} detail={detail} explanation={explanation} />;
  return inline ? (
    <span data-coverage={coverage.source}>{tag}</span>
  ) : (
    <p className={s.coverage} data-coverage={coverage.source}>
      {tag}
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
