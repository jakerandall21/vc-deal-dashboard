import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { InferenceSession, Tensor } from "onnxruntime-node";
import { Tokenizer } from "@huggingface/tokenizers";

const file = (name: string) => join(process.cwd(), "work", "models", name);
const session = (name: string) =>
  InferenceSession.create(file(name), {
    executionProviders: ["cpu"],
    intraOpNumThreads: 2,
    interOpNumThreads: 1,
  });
const tokenizer = async (name: string) => new Tokenizer(JSON.parse(await readFile(file(name), "utf8")), {});
const tokens = (values: number[], count = 1) =>
  new Tensor("int64", BigInt64Array.from(values.map(BigInt)), [count, values.length / count]);
const openEncoder = () => Promise.all([session("mini.onnx"), tokenizer("mini.json")]);
let encoder: ReturnType<typeof openEncoder> | undefined;

const openBge = () => Promise.all([session("bge.onnx"), tokenizer("cross.json")]);
let bge: ReturnType<typeof openBge> | undefined;
export const width = 384;
export async function embed(texts: string[], mode: "document" | "query" | "baseline" = "query") {
  const [model, lex] = await (mode === "baseline" ? (encoder ??= openEncoder()) : (bge ??= openBge()));
  if (!texts.length) return [];
  const batch = texts.map((t) => {
    const prefix = mode === "query" ? "Represent this sentence for searching relevant passages: " : "";
    const ids = lex.encode(prefix + t.slice(0, 2048)).ids;
    return ids.length > 128 ? [...ids.slice(0, 127), 102] : ids;
  });
  const length = Math.max(...batch.map((x) => x.length));
  const padded = batch.flatMap((x) => x.concat(Array(length - x.length).fill(0)));
  const feeds = {
    input_ids: tokens(padded, batch.length),
    attention_mask: tokens(
      padded.map((x) => Number(x !== 0)),
      batch.length,
    ),
    token_type_ids: tokens(
      padded.map(() => 0),
      batch.length,
    ),
  };
  const output = (await model.run(feeds)).last_hidden_state.data as Float32Array;
  if (output.length !== batch.length * width * length) throw Error("Embedding width mismatch");
  return batch.map((ids, i) => {
    const v = new Float32Array(width);
    // BGE uses CLS pooling. The MiniLM comparison uses mean pooling.
    for (let j = 0; j < (mode === "baseline" ? ids.length : 1); j++) {
      const off = (i * length + j) * width;
      for (let k = 0; k < width; k++) v[k] += output[off + k];
    }
    const norm = Math.hypot(...v);
    if (!Number.isFinite(norm) || norm === 0) throw Error("Invalid vector");
    return v.map((x) => x / norm);
  });
}

const openReader = () =>
  Promise.all([
    session("encoder_model_quantized.onnx"),
    session("decoder_model_quantized.onnx"),
    tokenizer("tokenizer.json"),
  ]);
let reader: ReturnType<typeof openReader> | undefined;
// FLAN-T5 answers a question over a retrieved passage. Decoded text is untrusted.
// Only a literal occurrence in the source can become an answer, never a new financial fact.
export async function extractAnswer(question: string, passage: string) {
  const [enc, dec, lex] = await (reader ??= openReader());
  const ids = lex.encode("question: " + question.slice(0, 140) + " context: " + passage.slice(0, 1000)).ids;
  if (ids.length > 512) return null;
  const mask = tokens(ids.map(() => 1));
  const encoded = await enc.run({ input_ids: tokens(ids), attention_mask: mask });
  const generated = [0];
  for (let i = 0; i < 32; i++) {
    const { logits } = await dec.run(
      {
        input_ids: tokens(generated),
        encoder_attention_mask: mask,
        encoder_hidden_states: encoded.last_hidden_state,
      },
      ["logits"],
    );
    const output = logits.data as Float32Array;
    const first = output.length - logits.dims[2];
    let best = first;
    for (let j = first + 1; j < output.length; j++) if (output[j] > output[best]) best = j;
    const next = best - first;
    if (next === 0 || next === 1) break;
    generated.push(next);
  }
  return (
    lex
      .decode(generated.slice(1))
      .replace(/^["'\s]+|[."'\s]+$/g, "")
      .trim() || null
  );
}
