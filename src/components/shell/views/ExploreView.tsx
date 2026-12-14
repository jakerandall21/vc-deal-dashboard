"use client";
import { useMemo } from "react";
import { useParams } from "next/navigation";
import { parseScopePath, scopeName } from "@/lib/v2";
import { useDataset } from "../DataProvider";
import { useGlobalState } from "../useGlobalState";
import { ScopeTemplate } from "../ScopeTemplate";
import { NotFound, Pending, useDocumentTitle } from "../common";

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** /explore/[[...path]]: All VC, a branch, a leaf or a segment, all in the one template. */
export function ExploreView() {
  const ds = useDataset();
  const url = useGlobalState(ds);
  const params = useParams<{ path?: string[] }>();
  const raw = params?.path;
  const key = (raw ?? []).join("/");
  const path = useMemo(() => (key ? key.split("/").map(decode) : []), [key]);
  const scope = useMemo(() => (ds ? parseScopePath(ds, path) : null), [ds, path]);
  useDocumentTitle(ds ? (scope ? `${scopeName(ds, scope)} | Explore` : "Not found | Explore") : null);

  if (!ds || !url.state) return <Pending />;
  if (!scope)
    return (
      <NotFound
        title="This part of the industry tree is not in the data"
        text={`No branch, leaf or segment matches the address /explore/${path.join("/")}. Names in the address may have changed, or a leaf may sit under a different branch.`}
        back={url.href("/explore")}
        backLabel="Go to Explore at All VC"
      />
    );
  return <ScopeTemplate ds={ds} url={url} scope={scope} />;
}
