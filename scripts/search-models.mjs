// Public model installation only. See docs/model-licenses.md.
// Pin one tokenizer and model revision as a unit. Do not accept floating refs.
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, rename, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { Readable, Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

const mini =
  "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/751bff37182d3f1213fa05d7196b954e230abad9";
const flan = "https://huggingface.co/Xenova/flan-t5-small/resolve/311454e83bc784267fd7eef5940ee854144abbec";
const bge =
  "https://huggingface.co/Xenova/bge-small-en-v1.5/resolve/ea104dacec62c0de699686887e3f920caeb4f3e3";
const cross =
  "https://huggingface.co/Xenova/ms-marco-MiniLM-L-6-v2/resolve/a09144355adeed5f58c8ed011d209bf8ee5a1fec";
const files = [
  {
    name: "bge.onnx",
    url: bge + "/onnx/model_quantized.onnx",
    bytes: 34014426,
    hash: "6c9c6101a956d62dfb5e7190c538226c0c5bb9cb27b651234b6df063ee7dbfe4",
  },
  {
    name: "cross.onnx",
    url: cross + "/onnx/model_quantized.onnx",
    bytes: 23143499,
    hash: "e9d8ebf845c413e981c175bfe49a3bfa9b3dcce2a3ba54875ee5df5a58639fbe",
  },
  {
    name: "cross.json",
    url: cross + "/tokenizer.json",
    bytes: 711396,
    hash: "d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66",
  },
  ...(process.argv.includes("--benchmark")
    ? [
        {
          name: "tiny.onnx",
          url: "https://huggingface.co/Xenova/ms-marco-TinyBERT-L-2-v2/resolve/b76bb5e1fefd66aa36cd108622d768e86c015ff1/onnx/model_quantized.onnx",
          bytes: 4496298,
          hash: "026c2ec3257cd351696e45bbd6040bb83cf818ba89059b4344bd6350138b62ce",
        },
      ]
    : []),
  {
    name: "mini.json",
    url: mini + "/tokenizer.json",
    bytes: 711661,
    hash: "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0",
  },
  {
    name: "mini.onnx",
    url: mini + "/onnx/model_quantized.onnx",
    bytes: 22972370,
    hash: "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
  },
  {
    name: "tokenizer.json",
    url: flan + "/tokenizer.json",
    bytes: 2422164,
    hash: "d7af4599a1914d04aaf44839418757f40ccca4c78033edeba369484978378335",
  },
  {
    name: "encoder_model_quantized.onnx",
    url: flan + "/onnx/encoder_model_quantized.onnx",
    bytes: 35759127,
    hash: "968ce399b8dcdfd4c36833db51e9f78f327f7272ee9e2777fc2b3c8693208e90",
  },
  {
    name: "decoder_model_quantized.onnx",
    url: flan + "/onnx/decoder_model_quantized.onnx",
    bytes: 58943318,
    hash: "7f090cbd1281a9c896a070b424ceb18df45da6e78d16895a14c72387708db216",
  },
];

const dir = resolve(import.meta.dirname, "../work/models");
const args = process.argv.slice(2);
if (args.some((arg) => arg !== "--offline" && arg !== "--benchmark"))
  throw Error("Usage: node scripts/search-models.mjs [--offline] [--benchmark]");
const offline = args.includes("--offline");

// Bound decompressed bytes as well as download size. A mismatched artifact
// stops the build, even if an alternate source for the same file exists.
function verifier(file) {
  let count = 0;
  const hash = createHash("sha256");
  return new Transform({
    transform(chunk, _, done) {
      count += chunk.length;
      if (count > file.bytes) return done(Error("Oversized model artifact " + file.name));
      hash.update(chunk);
      done(null, chunk);
    },
    flush(done) {
      if (count !== file.bytes || hash.digest("hex") !== file.hash)
        return done(Error("Model verification failed for " + file.name));
      done();
    },
  });
}

async function download(file) {
  // Deliberately avoid including signed redirect URLs in build logs.
  try {
    const response = await fetch(file.url, { signal: AbortSignal.timeout(120000), credentials: "omit" });
    if (response.ok && response.body) return Readable.fromWeb(response.body);
    await response.body?.cancel();
  } catch {
    // Report the local artifact name below.
  }
  throw Error("Public model download failed for " + file.name);
}

async function install(file) {
  const target = resolve(dir, file.name);
  if (existsSync(target)) {
    const discard = new Writable({ write: (_, _encoding, done) => done() });
    await pipeline(createReadStream(target), verifier(file), discard);
    return;
  }
  const packed = target + ".gz";
  const compressed = existsSync(packed);
  if (!compressed && offline) throw Error("Missing offline model artifact " + file.name);
  const temporary = target + "." + randomUUID() + ".partial";
  try {
    const source = compressed ? [createReadStream(packed), createGunzip()] : [await download(file)];
    await pipeline([...source, verifier(file), createWriteStream(temporary, { flags: "wx", mode: 0o600 })]);
    await rename(temporary, target);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}

await mkdir(dir, { recursive: true });
for (const file of files) await install(file);
console.log("Atlas search models verified · " + files.length + " SHA-256 checks passed");
