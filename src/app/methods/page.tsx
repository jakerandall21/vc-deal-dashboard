import type { Metadata } from "next";
import { Suspense } from "react";
import { MethodsView } from "@/components/shell/views/MethodsView";
import { RouteFallback } from "@/components/shell/RouteFallback";

export const metadata: Metadata = { title: "Methods" };

/** Server page shell: the client view reads the URL and the loaded data inside Suspense. */
export default function Page() {
  return (
    <Suspense fallback={<RouteFallback title="Methods" />}>
      <MethodsView />
    </Suspense>
  );
}
