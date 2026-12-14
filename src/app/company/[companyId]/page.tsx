import type { Metadata } from "next";
import { Suspense } from "react";
import { CompanyView } from "@/components/shell/views/CompanyView";
import { RouteFallback } from "@/components/shell/RouteFallback";

export const metadata: Metadata = { title: "Company" };

/** Server page shell: the client view reads the URL and the loaded data inside Suspense. */
export default function Page() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <CompanyView />
    </Suspense>
  );
}
