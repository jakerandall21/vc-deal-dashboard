import type { Metadata } from "next";
import { Suspense } from "react";
import { ThemesView } from "@/components/shell/views/ThemesView";
import { RouteFallback } from "@/components/shell/RouteFallback";

export const metadata: Metadata = { title: "Themes" };

/** Server page shell: the client view reads the URL and the loaded data inside Suspense. */
export default function Page() {
  return (
    <Suspense fallback={<RouteFallback title="Themes" />}>
      <ThemesView />
    </Suspense>
  );
}
