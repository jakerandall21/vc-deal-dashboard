import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Data files are server-only: traced into the data route, never served from /public.
  outputFileTracingIncludes: {
    "/api/data/*": [
      "./data/**/*.json",
      "./data-enc/**/*.enc",
      "./research/form-d.json.gz",
      "./research/issuers.json.gz",
    ],
  },
};

export default nextConfig;
