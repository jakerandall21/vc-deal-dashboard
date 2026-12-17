// Only probe anonymous access. Never request a bypass or follow an SSO redirect.
const url = new URL(process.argv[2]);
if (
  url.protocol !== "https:" ||
  url.port ||
  url.username ||
  url.password ||
  (!/^vc-deal-dashboard-[a-z0-9-]+\.vercel\.app$/.test(url.hostname) &&
    !["atlas-vc-pilot.vercel.app", "atlas-vc-research.vercel.app"].includes(url.hostname))
)
  throw Error("Expected an Atlas preview hostname");
for (const path of [
  "/",
  "/?v=explore&chart=structure",
  "/?v=explore&chart=rolling",
  "/?v=deals&desk=investors",
  "/?v=deals&desk=watch&space=team",
  "/api/workspace",
  "/api/brief",
  "/api/semantic",
  "/api/plan",
  "/api/chatkit",
  "/?v=deals&desk=companies",
  ...["deals", "cubes", "meta", "leadership", "form-d", "issuers", "versions"].map(
    (k) => "/api/data/" + k + ".json",
  ),
]) {
  const res = await fetch(url.origin + path, {
    method: ["/api/brief", "/api/semantic", "/api/plan", "/api/chatkit"].includes(path) ? "POST" : "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  await res.body?.cancel();
  const location = new URL(res.headers.get("location") || "/", url.origin);
  if (
    res.status !== 302 ||
    location.origin !== "https://vercel.com" ||
    !location.pathname.startsWith("/sso-api")
  )
    throw Error("Expected Vercel authentication on " + path);
  console.log("Authentication required", path);
}
