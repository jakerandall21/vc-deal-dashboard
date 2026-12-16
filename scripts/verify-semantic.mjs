// Protected prebuild only. Never write vectors, prompts, IDs, source text or
// generated answers to logs. Only the authenticated ciphertext leaves memory.
import { randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const insist = (ok) => {
  if (!ok) throw Error();
};
const host = "atlas.invalid";
function post(path, body, origin = "https://" + host) {
  return new Request("https://" + host + path, {
    method: "POST",
    headers: { host, origin, "sec-fetch-site": "same-origin", "content-type": "application/json" },
    body,
  });
}

export async function verifySemantic(input, dir) {
  let stage = "configuration";
  try {
    const secret = process.env.DATA_KEY;
    insist(process.env.VERCEL_ENV === "preview" && process.env.ATLAS_NEURAL === "1" && secret);
    const { deals, meta } = input;
    const release = meta.runId;
    const load = (file) => require(resolve(dir, file + ".js"));
    const { buildIndex, sealIndex, unsealIndex, documentText } = load("server/vectorIndex");
    const { extractAnswer, embed, width } = load("server/models");
    const { prompts, groundedSpan, verifiedPassage, locateEvidence } = load("lib/publicBrief");
    const { POST: semantic } = load("app/api/semantic/route");
    const { POST: brief } = load("app/api/brief/route");
    const { auditCoverage } = load("lib/ledger");
    const { startingPlan } = load("lib/askPlan");
    const { auditAnswer } = load("lib/askEvidence");
    const { executePlan, retrievalMode, answerWithSearch } = load("lib/answerWithSearch");
    const { fixedAnswer, replay } = load("lib/replay");

    stage = "index";
    const { index, count } = await buildIndex(release, deals);
    const target = resolve("work/models/index.enc");
    const temporary = target + "." + randomUUID();
    await writeFile(temporary, sealIndex(index, secret), { flag: "wx", mode: 0o600 });
    await rename(temporary, target);
    const saved = unsealIndex(await readFile(target), secret);
    insist(
      saved.release === release && saved.ids.length === deals.length && saved.checksum === index.checksum,
    );
    insist(count > 0 && saved.bank.length === count * width);
    const texts = new Map();
    for (const [i, deal] of deals.entries()) {
      const text = documentText(deal);
      if (text && !texts.has(text)) texts.set(text, texts.size);
      insist(saved.ids[i] === deal.id && saved.offsets[i] === (text ? texts.get(text) : -1));
    }
    insist(texts.size === count);
    for (let i = 0; i < count; i++) {
      const vector = saved.bank.subarray(i * width, (i + 1) * width);
      insist(Math.abs(Math.hypot(...vector) - 1) < 1e-5);
    }

    stage = "similarity";
    const topic = "insurance software";
    const query = { release, topic };
    const response = await semantic(post("/api/semantic", JSON.stringify(query)));
    insist(response.ok && response.headers.get("cache-control")?.includes("no-store"));
    const result = await response.json();
    insist(
      result.release === release &&
        result.ids.length === deals.length &&
        result.scores.length === deals.length,
    );
    insist(
      result.ranks.length === deals.length &&
        result.ranks.some((x) => x !== null) &&
        result.ranks.every((x) => x === null || (x >= 0 && x <= 1)),
    );
    // Independently reconstruct each rounded cosine in the original release order.
    const [embedding] = await embed([topic]);
    for (const [i, score] of result.scores.entries()) {
      const offset = saved.offsets[i] * width;
      const dot = offset < 0 ? 0 : embedding.reduce((sum, v, j) => sum + v * saved.bank[offset + j], 0);
      insist(result.ids[i] === deals[i].id && Number.isFinite(score) && Math.abs(score) <= 1);
      insist(Math.abs(score - dot) <= 0.0000501);
    }

    stage = "reader";
    // The reader may correctly abstain on any actual record. Check a known
    // positive in isolation, never inserting it into the release or chart totals.
    const passage =
      "Provider of insurance claims automation software for independent brokers. The company’s software automates claims workflows and improves response times.";
    const control = groundedSpan(passage, await extractAnswer(prompts.product, passage));
    insist(verifiedPassage(passage, control)?.hit.includes("insurance claims"));
    const sample = deals.filter((d) => d.desc?.trim()).slice(0, 3);
    insist(sample.length);
    const question = { release, ids: sample.map((d) => d.id), kind: "product" };
    const answer = await brief(post("/api/brief", JSON.stringify(question)));
    insist(answer.ok && answer.headers.get("cache-control")?.includes("no-store"));
    const { sources, kind, release: version } = await answer.json();
    insist(kind === question.kind && version === release && sources.length === sample.length);
    let spans = 0;
    for (const [i, { id, span }] of sources.entries()) {
      const { desc } = sample[i];
      insist(id === sample[i].id);
      const expected = groundedSpan(desc, await extractAnswer(prompts.product, desc));
      if (!expected) insist(span === null);
      else {
        insist(span.start === expected.start && span.end === expected.end && verifiedPassage(desc, span));
        spans++;
      }
    }

    const highlighted = sources.filter(({ span }, i) =>
      locateEvidence(sample[i].desc, "product", span),
    ).length;
    let explicitProducts = 0;
    for (const d of deals) {
      if (!d.desc) continue;
      const cue = locateEvidence(d.desc, "product");
      if (!cue) continue;
      insist(verifiedPassage(d.desc, cue));
      explicitProducts++;
    }

    stage = "request boundaries";
    for (const [route, path, payload] of [
      [semantic, "/api/semantic", query],
      [brief, "/api/brief", question],
    ]) {
      const stale = await route(post(path, JSON.stringify({ ...payload, release: randomUUID() })));
      insist(stale.status === 409);
      const foreign = await route(post(path, JSON.stringify(payload), "https://other.invalid"));
      insist(foreign.status === 400);
    }

    stage = "audited replay";
    const f = {
      from: 0,
      to: meta.months.length - 1,
      gran: "month",
      measure: "cap",
      branch: null,
      leaf: null,
      geo: null,
      stage: null,
      band: null,
    };
    const plan = { ...startingPlan(f, "all"), topic, kind: "rounds" };
    const { gaps } = auditCoverage(input);
    // Route the browser's relative POST back into this build. No network access.
    const prior = globalThis.fetch;
    let calls = 0;
    try {
      globalThis.fetch = async (url, init) => {
        insist(url === "/api/semantic" && init.method === "POST");
        calls++;
        return semantic(post(url, init.body));
      };
      const live = await executePlan(input, gaps, plan, "hybrid");
      insist(retrievalMode(live) === "hybrid" && auditAnswer(input, live).valid);
      const { snapshot } = await fixedAnswer(input, live, "Preview check");
      const savedAnswer = await replay(input, gaps, JSON.parse(JSON.stringify(snapshot)));
      insist(retrievalMode(savedAnswer) === "hybrid" && auditAnswer(input, savedAnswer).valid && calls === 2);
      stage = "discovery follow-ups";
      const base = startingPlan(f, "all");
      const search = (q, parent) => answerWithSearch(input, gaps, base, q, parent?.plan);
      const samples = [];
      for (const product of [
        "merchant payment processors",
        "warehouse robots",
        "cyber threat detection",
        "medical devices",
        "insurance software",
      ]) {
        const start = performance.now();
        const example = await search("Find companies building " + product);
        samples.push(performance.now() - start);
        insist(retrievalMode(example) === "hybrid" && auditAnswer(input, example).valid);
      }
      samples.sort((a, b) => a - b);
      console.log(
        "Atlas semantic timings",
        JSON.stringify({
          probes: samples.length,
          medianMs: Math.round(samples[2]),
          maxMs: Math.round(samples.at(-1)),
        }),
      );
      const discovery = await search("Find companies building insurance software");
      const ai = await search("Only AI", discovery);
      const leads = await search("Who led these rounds?", ai);
      for (const a of [discovery, ai, leads])
        insist(retrievalMode(a) === "hybrid" && auditAnswer(input, a).valid);
      const all = new Set(discovery.selection.ids);
      insist(
        ai.selection.ids.every((id) => all.has(id)) &&
          ai.plan.theme &&
          ai.plan.topic === discovery.plan.topic,
      );
      insist(leads.plan.leads && leads.plan.kind === "investors" && leads.plan.theme === ai.plan.theme);
      insist(
        JSON.stringify([...ai.selection.ids].sort()) === JSON.stringify([...leads.selection.ids].sort()),
      );
      stage = "five-round handoff";
      const five = await search("Show the top five rounds");
      const selected = await search("Who led these rounds?", five);
      const ids = deals
        .slice()
        .sort((a, b) => b.size - a.size || b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
        .slice(0, 5)
        .map((d) => d.id);
      for (const a of [five, selected])
        insist(a.selection.ids.length === ids.length && ids.every((id) => a.selection.ids.includes(id)));
      const handoff = await fixedAnswer(input, selected, "Lead coverage");
      const reopened = await replay(input, gaps, JSON.parse(JSON.stringify(handoff.snapshot)));
      insist(auditAnswer(input, reopened).valid && reopened.plan.leads);
    } finally {
      globalThis.fetch = prior;
    }
    return {
      rows: deals.length,
      vectors: count,
      scores: result.scores.length,
      reranked: result.ranks.filter((x) => x !== null).length,
      passages: sample.length,
      spans,
      highlighted,
      explicitProducts,
      refusals: 4,
      replay: 2,
    };
  } catch {
    throw Error("Atlas preview withheld. Semantic check failed at " + stage + ".");
  }
}
