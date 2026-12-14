"use client";
import { useMemo } from "react";
import { useParams } from "next/navigation";
import { overlapNote, parseThemeSlug } from "@/lib/v2";
import { useData } from "../DataProvider";
import { useGlobalState } from "../useGlobalState";
import { ScopeTemplate } from "../ScopeTemplate";
import { NotFound, Pending, useDocumentTitle } from "../common";
import p from "../page.module.css";

/** /themes/[verticalSlug]: the Explore template over $100M+ rows for one PitchBook vertical. */
export function ThemeView() {
  const d = useData();
  const ds = d.status === "ready" ? d.ds : null;
  const url = useGlobalState(ds);
  const params = useParams<{ verticalSlug: string }>();
  const slug = params?.verticalSlug ?? "";
  const scope = useMemo(() => (ds ? parseThemeSlug(ds, slug) : null), [ds, slug]);
  useDocumentTitle(ds?.index ? (scope && scope.kind === "theme" ? `${scope.vertical} | Themes` : "Not found | Themes") : null);

  if (!ds || !url.state) return <Pending />;
  if (!ds.index) return <Pending title="Theme" />;
  if (!scope)
    return (
      <NotFound
        title="This theme is not in the data"
        text={`No PitchBook vertical in the deal rows matches "${slug}".`}
        back={url.href("/themes")}
        backLabel="See all themes"
      />
    );
  return (
    <ScopeTemplate
      ds={ds}
      url={url}
      scope={scope}
      themeSlug={slug}
      intro={
        <p className={p.caveat} data-overlap="">
          <strong>Read with care.</strong> {overlapNote(ds.meta.dealFloor)}
        </p>
      }
    />
  );
}
