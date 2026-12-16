import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Deal } from "../lib/types";
import { rerank } from "./reranker";
import { embed, width } from "./models";

export const encoderVersion = "BGE-small/ea104da/MS-MARCO/a091443/product-v2";
export type SearchIndex = {
  release: string;
  model: string;
  ids: string[];
  offsets: number[];
  passages: string[];
  vectors: string;
  checksum: string;
};
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
// No financing amounts, investor lists or unrelated synopsis language in the product embedding.
export function documentText(d: Deal) {
  return [d.desc, d.keywords, d.spaces, d.verticals].filter(Boolean).join(" · ").trim().slice(0, 1800);
}
export async function buildIndex(release: string, rows: Deal[]) {
  const texts = new Map<string, number>();
  const offsets = rows.map((d) => {
    const text = documentText(d);
    if (!text) return -1;
    if (!texts.has(text)) texts.set(text, texts.size);
    return texts.get(text)!;
  });
  const input = Array.from(texts.keys());
  const bank = new Float32Array(texts.size * width);
  // Similar lengths share a batch to bound padding. The release order stays immutable.
  const order = input.map((text, id) => ({ text, id })).sort((a, b) => a.text.length - b.text.length);
  for (let i = 0; i < order.length; i += 16) {
    const batch = order.slice(i, i + 16);
    const output = await embed(
      batch.map((x) => x.text),
      "document",
    );
    output.forEach((v, j) => bank.set(v, batch[j].id * width));
  }
  const ids = rows.map((d) => d.id);
  const index = {
    release,
    model: encoderVersion,
    ids,
    offsets,
    passages: input,
    vectors: Buffer.from(bank.buffer).toString("base64"),
    checksum: hash(JSON.stringify([ids, offsets, input])),
  };
  return { index, count: input.length };
}
function key(secret: string) {
  const raw = Buffer.from(secret, "base64");
  if (raw.length !== 32) throw Error("Index unavailable");
  return Buffer.from(hkdfSync("sha256", raw, "atlas/index", encoderVersion, 32));
}
export function sealIndex(index: SearchIndex, secret: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(secret), nonce);
  const body = Buffer.concat([cipher.update(JSON.stringify(index)), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]);
}
export function unsealIndex(bytes: Buffer, secret: string) {
  const reader = createDecipheriv("aes-256-gcm", key(secret), bytes.subarray(0, 12));
  reader.setAuthTag(bytes.subarray(12, 28));
  const index: SearchIndex = JSON.parse(
    Buffer.concat([reader.update(bytes.subarray(28)), reader.final()]).toString(),
  );
  const v = Buffer.from(index.vectors, "base64");
  const bank = new Float32Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.length));
  if (
    index.model !== encoderVersion ||
    index.ids.length !== index.offsets.length ||
    new Set(index.ids).size !== index.ids.length ||
    index.passages.length !== bank.length / width ||
    hash(JSON.stringify([index.ids, index.offsets, index.passages])) !== index.checksum ||
    bank.length % width !== 0 ||
    index.offsets.some((i) => !Number.isInteger(i) || i < -1 || i >= bank.length / width)
  )
    throw Error("Index mismatch");
  return {
    passages: index.passages,
    release: index.release,
    ids: index.ids,
    offsets: index.offsets,
    bank,
    checksum: index.checksum,
  };
}
export type ActiveIndex = ReturnType<typeof unsealIndex>;
let live: Promise<ActiveIndex> | undefined;
export function readIndex() {
  return (live ??= readFile(join(process.cwd(), "work/models/index.enc")).then((bytes) =>
    unsealIndex(bytes, process.env.DATA_KEY ?? ""),
  ));
}
export async function similarities(index: ActiveIndex, topic: string) {
  const [q] = await embed([topic]);
  return index.offsets.map((i) => {
    if (i < 0) return 0;
    let cos = 0;
    for (let k = 0; k < width; k++) cos += q[k] * index.bank[i * width + k];
    return Math.max(-1, Math.min(1, Math.round(cos * 10000) / 10000));
  });
}

// Rerank unique documents, not individual rounds. A frequent issuer cannot
// crowd out the other candidates. No part of this shortlist limits the ledger.
export async function pairRanks(index: ActiveIndex, topic: string, scores: number[]) {
  const unique = new Map<number, number>();
  index.offsets.forEach((k, i) => {
    if (k >= 0) unique.set(k, scores[i]);
  });
  const best = [...unique].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 24);
  const logits = await rerank(
    topic,
    best.map(([i]) => index.passages[i]),
  );
  const byDocument = new Map(best.map(([i], k) => [i, logits[k]]));
  return index.offsets.map((i) => byDocument.get(i) ?? null);
}
