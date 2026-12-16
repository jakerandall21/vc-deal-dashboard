// Run after npm run test:semantic. The comparison uses the same pool, labels,
// documents and compute settings for both encoders. No source data required.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { corpus, probes, score } from "../tests/relevance/gold.mjs";
import { searches } from "../tests/relevance/questions.mjs";
import { documentText } from "../work/model-compile/server/vectorIndex.js";
import { embed } from "../work/model-compile/server/models.js";
import { pairScorer } from "../work/model-compile/server/reranker.js";

const verify = (name, hash) => {
  const bytes = readFileSync("work/models/" + name);
  if (createHash("sha256").update(bytes).digest("hex") !== hash) throw Error("Check " + name);
  return bytes;
};
const cls = (texts, query = false) => embed(texts, query ? "query" : "document");
const tasks = [
  ...searches.map(([q]) => [q, q]),
  ...Object.entries(probes).map(([n, q]) => [searches[n - 1][0], q]),
];
const docs = corpus.map(documentText);
const bank = async (encode) => {
  const vectors = [];
  for (let i = 0; i < docs.length; i += 16) vectors.push(...(await encode(docs.slice(i, i + 16))));
  return vectors;
};
const report = (label, results) => {
  const summary = (list) => ({
    hits: list.reduce((n, t) => n + t.supported, 0),
    slots: list.length * 5,
    ndcg5: +(list.reduce((n, t) => n + t.ndcg, 0) / list.length).toFixed(4),
  });
  console.log(
    label,
    JSON.stringify({ standard: summary(results.slice(0, 30)), variants: summary(results.slice(30)) }),
  );
};
const pools = {};
for (const [name, encode] of [
  ["MiniLM", (texts) => embed(texts, "baseline")],
  ["BGE-small", cls],
]) {
  const pool = (pools[name] = []);
  const vectors = await bank(encode);
  const runs = [];
  for (const [truth, query] of tasks) {
    const [q] = await encode([query], true);
    const order = vectors
      .map((v, i) => [i, q.reduce((n, x, j) => n + x * v[j], 0)])
      .sort((a, b) => b[1] - a[1])
      .map(([i]) => i);
    runs.push(
      score(
        truth,
        order.map((i) => corpus[i].id),
      ),
    );
    pool.push(order.slice(0, 24));
  }
  report(name, runs);
}
for (const [base, pool] of Object.entries(pools))
  for (const name of ["tiny", "cross"]) {
    verify(
      name + ".onnx",
      name === "tiny"
        ? "026c2ec3257cd351696e45bbd6040bb83cf818ba89059b4344bd6350138b62ce"
        : "e9d8ebf845c413e981c175bfe49a3bfa9b3dcce2a3ba54875ee5df5a58639fbe",
    );
    const scorer = await pairScorer(name);
    const runs = [],
      times = [];
    for (const [i, [truth, q]] of tasks.entries()) {
      const t = performance.now();
      const scores = await scorer(
        q,
        pool[i].map((j) => docs[j]),
      );
      times.push(performance.now() - t);
      const order = pool[i]
        .map((j, k) => [j, scores[k]])
        .sort((a, b) => b[1] - a[1])
        .map(([j]) => corpus[j].id);
      runs.push(score(truth, order));
    }
    report(base + "/" + name, runs);
    console.log("Median rerank ms", Math.round(times.sort((a, b) => a - b)[19]));
  }
