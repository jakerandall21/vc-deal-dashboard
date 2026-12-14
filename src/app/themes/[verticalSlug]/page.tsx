import type { Metadata } from "next";
import { Suspense } from "react";
import { ThemeView } from "@/components/shell/views/ThemeView";
import { RouteFallback } from "@/components/shell/RouteFallback";

export const metadata: Metadata = { title: "Theme" };

/** Server page shell: the client view reads the URL and the loaded data inside Suspense. */
export default function Page() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <ThemeView />
    </Suspense>
  );
}
