import type { Metadata } from "next";
import { Suspense } from "react";
import { CompaniesView } from "@/components/shell/views/CompaniesView";
import { RouteFallback } from "@/components/shell/RouteFallback";

export const metadata: Metadata = { title: "Companies and deals" };

/** Server page shell: the client view reads the URL and the loaded data inside Suspense. */
export default function Page() {
  return (
    <Suspense fallback={<RouteFallback title="Companies and deals" />}>
      <CompaniesView />
    </Suspense>
  );
}
