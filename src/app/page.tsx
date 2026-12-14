import type { Metadata } from "next";
import { Suspense } from "react";
import { BriefView } from "@/components/shell/views/BriefView";
import { RouteFallback } from "@/components/shell/RouteFallback";

// The root segment shares the layout, so the layout title template does not apply here.
export const metadata: Metadata = { title: { absolute: "Brief | Venture deal activity" } };

/** Server page shell: the client view reads the URL and the loaded data inside Suspense. */
export default function Page() {
  return (
    <Suspense fallback={<RouteFallback title="Brief" />}>
      <BriefView />
    </Suspense>
  );
}
