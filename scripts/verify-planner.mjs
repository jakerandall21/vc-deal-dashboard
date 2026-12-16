import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

// The one simulated boundary is the same-origin HTTP hop to our route.
// The OpenAI request, the release, the planner and the calculations are real.
export async function verifyPlanner(input, dir) {
  const { POST } = require(resolve(dir, "app/api/plan/route.js"));
  const { askAssisted } = require(resolve(dir, "lib/assisted.js"));
  const { startingPlan } = require(resolve(dir, "lib/askPlan.js"));
  const { auditCoverage } = require(resolve(dir, "lib/ledger.js"));
  const { meta, deals } = input;
  const { gaps } = auditCoverage(input);
  const base = startingPlan(
    {
      from: 0,
      to: meta.months.length - 1,
      gran: "month",
      measure: "cap",
      stage: null,
      geo: null,
      band: null,
      branch: null,
      leaf: null,
    },
    "all",
  );
  const year = meta.dataEnd.slice(0, 4);
  const prompts = [
    "What were the top 10 seed deals in " + year + "?",
    "Which ten seed raises took home the most cash in " + year + "?",
    "What are the ten largest Series A rounds from last year?",
  ];
  const seed = deals
    .filter(
      (d) => d.type === "Seed Round" && d.date.startsWith(year + "-") && d.date.slice(0, 7) <= meta.dataEnd,
    )
    .sort((a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const lastYear = Number(year) - 1;
  const seriesA = deals
    .filter((d) => d.series === "Series A" && d.date.startsWith(lastYear + "-"))
    .sort((a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const original = globalThis.fetch;
  let calls = 0,
    phase = "inputs",
    status = 0,
    upstream = 0;
  try {
    globalThis.fetch = async (url, init) => {
      if (url === "/api/plan") {
        const payload = JSON.parse(init.body);
        if (!prompts.includes(payload.question) || Object.keys(payload).length !== 2) throw Error();
        calls++;
        const response = await POST(
          new Request("https://atlas.invalid/api/plan", {
            ...init,
            headers: { ...init.headers, host: "atlas.invalid", origin: "https://atlas.invalid" },
          }),
        );
        status = response.status;
        return response;
      }
      if (
        !["https://api.openai.com/v1/responses", "https://ai-gateway.vercel.sh/v1/responses"].includes(url) ||
        !prompts.includes(JSON.parse(init.body).input)
      )
        throw Error();
      const response = await original(url, init);
      upstream = response.status;
      return response;
    };
    const verifyIds = (answer, raw) => {
      const top = raw.slice(0, 10);
      const expected = top.map((d) => d.id);
      if (
        JSON.stringify(answer.selection.ids) !== JSON.stringify(expected) ||
        Math.round(answer.now.cap * 1e8) !== top.reduce((s, d) => s + Math.round(d.size * 1e8), 0)
      )
        throw Error();
    };
    if (!seed.length || !seriesA.length) throw Error();
    for (const question of prompts) {
      phase = "intent-" + (prompts.indexOf(question) + 1);
      status = upstream = 0;
      const raw = question.includes("Series A") ? seriesA : seed;
      const { result, planner } = await askAssisted(input, gaps, base, question, undefined, true);
      phase += "-" + planner;
      if (planner !== "assisted" || result.selection.matchedIds.length !== raw.length) throw Error();
      if (
        raw === seriesA &&
        (result.plan.series !== "Series A" ||
          result.plan.f.stage !== null ||
          meta.months[result.plan.f.from] !== lastYear + "-01" ||
          meta.months[result.plan.f.to] !== lastYear + "-12")
      )
        throw Error();
      phase += "-membership";
      verifyIds(result, raw);
      const followup = await askAssisted(input, gaps, base, "Who led these rounds?", result.plan, true);
      if (followup.planner !== "rules") throw Error();
      verifyIds(followup.result, raw);
    }
    if (calls !== prompts.length) throw Error();
    return { questions: prompts.length, followups: prompts.length, calls };
  } catch {
    throw Error(
      "Atlas preview withheld. Planner " + phase + " (HTTP " + status + ", upstream " + upstream + ").",
    );
  } finally {
    globalThis.fetch = original;
  }
}
