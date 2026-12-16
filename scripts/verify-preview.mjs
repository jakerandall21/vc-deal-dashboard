// Run against the actual encrypted release inside the protected preview build.
// Exercise the same data handler used by the browser. Only check counts enter build logs.
import { execFileSync } from "node:child_process";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { verifyContext } from "./verify-context.mjs";

verifyContext();

if (process.env.VERCEL_ENV === "preview") {
  if (!process.env.DATA_KEY) throw Error("Preview requires the encrypted snapshot key.");
  const require = createRequire(import.meta.url);
  const dir = "work/preview-checks";
  const neural = process.env.ATLAS_NEURAL === "1";
  if (neural)
    execFileSync(process.execPath, ["scripts/search-models.mjs", "--offline"], { stdio: "inherit" });
  execFileSync(
    process.execPath,
    [
      require.resolve("typescript/bin/tsc"),
      "--target",
      "es2022",
      "--module",
      "commonjs",
      "--esModuleInterop",
      "--resolveJsonModule",
      "--skipLibCheck",
      "--outDir",
      dir,
      "src/lib/signals.ts",
      "src/lib/evidence.ts",
      "src/lib/coverage.ts",
      "src/lib/rolling.ts",
      "src/lib/capital.ts",
      "src/lib/structure.ts",
      "src/lib/marketHistory.ts",
      "src/lib/marketMap.ts",
      "src/lib/periods.ts",
      "src/lib/ask.ts",
      "src/lib/askEvidence.ts",
      "src/lib/replay.ts",
      "src/lib/publicBrief.ts",
      "src/app/api/data/[name]/route.ts",
      "src/app/api/workspace/route.ts",
      ...(neural ? ["src/app/api/semantic/route.ts", "src/app/api/brief/route.ts"] : []),
    ],
    { stdio: "inherit" },
  );
  const { GET } = require(resolve(dir, "app/api/data/[name]/route.js"));
  const { verify } = await import("./verify-release.mjs");
  const read = async (name) => {
    const response = await GET(new Request("http://localhost/api/data/" + name), {
      params: Promise.resolve({ name: name + ".json" }),
    });
    if (!response.ok || !response.headers.get("X-Data-Gzip")) throw Error("Encrypted release unavailable.");
    return JSON.parse(gunzipSync(Buffer.from(await response.arrayBuffer())));
  };
  let report, input;
  try {
    const meta = await read("meta");
    if (meta.runId === "SYNTHETIC") throw Error();
    input = {
      meta,
      cubes: await read("cubes"),
      deals: await read("deals"),
      publicSet: await read("form-d"),
      registry: await read("issuers"),
    };
    report = verify(input, resolve(dir, "lib"));
  } catch {
    throw Error("Atlas preview withheld. Check decryption, source coverage and reconciliation.");
  }
  console.log("Atlas encrypted release verified", JSON.stringify(report));
  if (neural) {
    const { verifySemantic } = await import("./verify-semantic.mjs");
    console.log("Atlas semantic search verified", JSON.stringify(await verifySemantic(input, dir)));
  }
  if (process.env.ATLAS_PILOT_HOST) {
    const { verifyWorkspace } = await import("./verify-workspace.mjs");
    await verifyWorkspace(dir, process.env.ATLAS_PILOT_HOST);
  }
}
