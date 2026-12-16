import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { InferenceSession, Tensor } from "onnxruntime-node";
import { Tokenizer } from "@huggingface/tokenizers";

// Run only over a bounded shortlist. Evidence and eligibility are checked
// separately. A high logit is never an inclusion decision.
const file = (name: string) => join(process.cwd(), "work", "models", name);
export async function pairScorer(modelName: "cross" | "tiny" = "cross") {
  const model = await InferenceSession.create(file(modelName + ".onnx"), {
    executionProviders: ["cpu"],
    intraOpNumThreads: 2,
    interOpNumThreads: 1,
  });
  const tokenizer = new Tokenizer(JSON.parse(await readFile(file("cross.json"), "utf8")), {});
  const tokenize = (text: string) => tokenizer.encode(text).ids.slice(1, -1);
  return async (query: string, passages: string[]) => {
    if (!passages.length) return [];
    if (passages.length > 32) throw Error("Shortlist limit");
    const prefix = [101, ...tokenize(query).slice(0, 40), 102];
    const pairs = passages.map((text) => [...prefix, ...tokenize(text).slice(0, 159 - prefix.length), 102]);
    const results: number[] = [];
    for (let start = 0; start < pairs.length; start += 8) {
      const chunk = pairs.slice(start, start + 8);
      const length = Math.max(...chunk.map((x) => x.length));
      const input = chunk.flatMap((x) => x.concat(Array(length - x.length).fill(0)));
      const pack = (v: number[]) =>
        new Tensor("int64", BigInt64Array.from(v.map(BigInt)), [chunk.length, length]);
      const { logits } = await model.run({
        input_ids: pack(input),
        attention_mask: pack(input.map((x) => Number(x !== 0))),
        token_type_ids: pack(input.map((x, i) => Number(x !== 0 && i % length >= prefix.length))),
      });
      for (const value of logits.data as Float32Array)
        results.push(Math.round(10000 / (1 + Math.exp(-value))) / 10000);
    }
    if (results.length !== pairs.length || !results.every(Number.isFinite)) throw Error("Invalid rerank");
    return results;
  };
}
let live: ReturnType<typeof pairScorer> | undefined;
export async function rerank(query: string, passages: string[]) {
  const scorer = await (live ??= pairScorer());
  return scorer(query, passages);
}
