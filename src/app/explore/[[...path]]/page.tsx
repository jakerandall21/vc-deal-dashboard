import type { Metadata } from "next";
import { Suspense } from "react";
import { ExploreView } from "@/components/shell/views/ExploreView";
import { RouteFallback } from "@/components/shell/RouteFallback";

export const metadata: Metadata = { title: "Explore" };

/** Server page shell: the client view reads the URL and the loaded data inside Suspense. */
export default function Page() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <ExploreView />
    </Suspense>
  );
}
