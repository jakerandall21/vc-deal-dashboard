// Run against the actual encrypted release inside the protected preview build.
// Exercise the same data handler used by the browser. Only check counts enter build logs.
import { createHash } from "node:crypto";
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
      "src/lib/assisted.ts",
      "src/lib/researchQuestion.ts",
      "src/lib/chatkit.ts",
      "src/lib/atlasConversation.ts",
      "src/lib/askEvidence.ts",
      "src/lib/replay.ts",
      "src/lib/publicBrief.ts",
      "src/app/api/data/[name]/route.ts",
      "src/app/api/workspace/route.ts",
      "src/app/api/plan/route.ts",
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
  const { evaluateResearch } = await import("./evaluate-research.mjs");
  console.log("Atlas audited questions", JSON.stringify(await evaluateResearch(input, resolve(dir, "lib"))));
  if (process.env.ATLAS_CANDIDATE === "1") {
    const { researchQuestion } = require(resolve(dir, "lib/researchQuestion.js"));
    const { startingPlan } = require(resolve(dir, "lib/askPlan.js"));
    const { auditCoverage } = require(resolve(dir, "lib/ledger.js"));
    const base = startingPlan(
      {
        from: 0,
        to: input.meta.months.length - 1,
        measure: "cap",
        gran: "month",
        stage: null,
        geo: null,
        band: null,
        branch: null,
        leaf: null,
      },
      "all",
    );
    const { gaps } = auditCoverage(input);
    if (process.env.NEXT_PUBLIC_ATLAS_LEADERSHIP === "1") {
      const { verifyLeadership } = await import("./verify-leadership.mjs");
      await verifyLeadership(input, resolve(dir, "lib"), read);
    }
    const { evaluateConversation } = await import("./evaluate-conversation.mjs");
    const conversations = await evaluateConversation(input, resolve(dir, "lib"), gaps);
    console.log("Atlas conversation scope verified", JSON.stringify(conversations));
    if (process.env.NEXT_PUBLIC_ATLAS_CHATKIT_DOMAIN_KEY) {
      const { verifyChatkit } = await import("./verify-chatkit.mjs");
      const checks = await verifyChatkit(input, resolve(dir, "lib"), gaps).catch(() => {
        throw Error("Atlas preview withheld. ChatKit selection or evidence mismatch.");
      });
      console.log("Atlas ChatKit verified", JSON.stringify(checks));
    }
    const hasBiotech = input.deals.some((d) => d.code?.toLowerCase() === "biotechnology");
    const year = Number(input.meta.dataEnd.slice(0, 4)) - 2;
    const chain = [
      "Show me the largest Series A rounds last year",
      ...(hasBiotech ? ["Exclude biotech"] : []),
      "Which investors appeared multiple times?",
      "Compare their activity with " + year,
      "Show me the underlying companies",
    ];
    const steps = await researchQuestion(input, gaps, base, chain.join(" then ")).catch(() => {
      throw Error("Preview withheld. Investor thread unavailable.");
    });
    const first = steps[0].result;
    const eligible = new Set(
      input.deals.filter((r) => !hasBiotech || r.code?.toLowerCase() !== "biotechnology").map((r) => r.id),
    );
    const pinned = first.selection.ids.filter((id) => eligible.has(id));
    if (
      first.selection.ids.length !== 10 ||
      steps.length !== chain.length ||
      steps.slice(1).some((t) => JSON.stringify(t.result.selection.ids) !== JSON.stringify(pinned)) ||
      steps.at(-2).result.plan.investorView !== "comparison"
    )
      throw Error("Preview withheld. Investor thread changed the pinned IDs.");
    console.log(
      "Atlas investor thread verified",
      JSON.stringify({ steps: steps.length, primaryIndustryAvailable: hasBiotech }),
    );
  }
  if (process.env.ATLAS_SERIES_SHA256) {
    // The offline workbook receipt covers every prior-year Series A record.
    // No identifiers, dates, prices or question text enter the build logs.
    const year = Number(input.meta.dataEnd.slice(0, 4)) - 1;
    const annual = input.deals.filter((d) => d.date.startsWith(year + "-"));
    const exact = annual
      .filter((d) => d.series === "Series A")
      .sort((a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    const receipt = JSON.stringify([
      year,
      annual.length,
      annual.filter((d) => !d.series).length,
      exact.map((d) => [d.id, d.date, Math.round(d.size * 1e8), !!d.est]),
    ]);
    if (
      !exact.length ||
      createHash("sha256").update(receipt).digest("hex") !== process.env.ATLAS_SERIES_SHA256
    )
      throw Error("Atlas preview withheld. Series A workbook mismatch.");
    console.log("Atlas Series A workbook verified · counts, IDs, order, dates, estimates and amounts");
  }
  if (process.env.ATLAS_PLANNER) {
    const { verifyPlanner } = await import("./verify-planner.mjs");
    console.log("Atlas question planner verified", JSON.stringify(await verifyPlanner(input, dir)));
  }
  if (process.env.ATLAS_SEED_SHA256) {
    const year = input.meta.dataEnd.slice(0, 4);
    const eligible = input.deals
      .filter(
        (d) =>
          d.type === "Seed Round" &&
          d.date.startsWith(year + "-") &&
          d.date.slice(0, 7) <= input.meta.dataEnd,
      )
      .sort((a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    const selection = eligible.slice(0, 10);
    const receipt = [
      input.meta.dataEnd,
      eligible.length,
      selection.length,
      Math.round(selection.reduce((n, d) => n + d.size, 0) * 100),
      selection.filter((d) => d.est).length,
    ].join("|");
    if (createHash("sha256").update(receipt).digest("hex") !== process.env.ATLAS_SEED_SHA256)
      throw Error("Atlas preview withheld. Seed control mismatch.");
    console.log("Atlas Seed receipt verified · match count, top ten, rounded capital, estimates");
  }
  // Compare the independently supplied release receipt without printing dollar figures.
  if (process.env.ATLAS_CONTROL_SHA256) {
    const expected = process.env.ATLAS_CONTROL_SHA256;
    const distinct = new Set(input.deals.map((row) => row.id)).size;
    const cubes = Object.values(input.cubes);
    if (cubes.length !== 4) throw Error("Missing release controls");
    for (const { n, cap } of cubes) {
      const count = n.reduce((a, b) => a + b, 0);
      const cents = cap.reduce((a, m) => a + BigInt(Math.round(m * 1e8)), 0n);
      const tenths = (cents + 5_000_000_000n) / 10_000_000_000n;
      const receipt = [input.meta.dataEnd, count, tenths, distinct].join("|");
      if (createHash("sha256").update(receipt).digest("hex") !== expected)
        throw Error("Atlas preview withheld. External control mismatch.");
    }
    console.log("Atlas external receipt verified · 4 cubes, global count, rounded capital, distinct IDs");
  }
  if (neural) {
    const { verifySemantic } = await import("./verify-semantic.mjs");
    console.log("Atlas semantic search verified", JSON.stringify(await verifySemantic(input, dir)));
  }
  if (process.env.ATLAS_PILOT_HOST) {
    const { verifyWorkspace } = await import("./verify-workspace.mjs");
    await verifyWorkspace(dir, process.env.ATLAS_PILOT_HOST);
  }
}
