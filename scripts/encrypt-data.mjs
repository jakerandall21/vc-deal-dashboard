// Encrypts ./data/{meta,cubes,deals}.json into ./data-enc/*.enc (gzip, then AES-256-GCM).
// Only ciphertext is committed; the key lives in the Vercel env var DATA_KEY (sensitive).
// Usage: node scripts/encrypt-data.mjs [--new-key]
// The key is kept locally in .data-key (gitignored). --new-key rotates it; then update DATA_KEY.
import { createCipheriv, randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";

const KEYFILE = ".data-key";
if (process.argv.includes("--new-key") || !existsSync(KEYFILE)) {
  writeFileSync(KEYFILE, randomBytes(32).toString("base64"), { mode: 0o600 });
  console.log("New key written to .data-key. Set it as DATA_KEY in Vercel before deploying.");
}
const key = Buffer.from(readFileSync(KEYFILE, "utf8").trim(), "base64");
mkdirSync("data-enc", { recursive: true });
for (const name of ["meta.json", "cubes.json", "deals.json"]) {
  const plain = gzipSync(readFileSync(`data/${name}`));
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  writeFileSync(`data-enc/${name}.enc`, Buffer.concat([iv, c.getAuthTag(), body]));
  console.log(`data-enc/${name}.enc ${body.length} bytes`);
}
