// Run from the project root. A refresh requires the existing key so the
// preceding encrypted snapshot can be verified before replacing any files.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from "node:fs";
import { versions } from "./snapshots.mjs";

const names = ["meta", "cubes", "deals"];
const file = (name) => "data-enc/" + name + ".json.enc";
const existing = names.some((n) => existsSync(file(n)));
const local = ".data-key";
const key = existsSync(local) ? Buffer.from(readFileSync(local, "utf8").trim(), "base64") : null;
if (existing && !key) throw Error("Existing snapshot requires the original .data-key.");
function read(name) {
  const buf = readFileSync(file(name));
  const d = createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return JSON.parse(gunzipSync(Buffer.concat([d.update(buf.subarray(28)), d.final()])));
}
const current = Object.fromEntries(names.map((n) => [n, JSON.parse(readFileSync("data/" + n + ".json", "utf8"))]));
const previous = existing ? Object.fromEntries(names.map((n) => [n, read(n)])) : null;
current.versions = versions(current, previous, existsSync(file("versions")) ? read("versions") : null);
const next = process.argv.includes("--new-key") || !key ? randomBytes(32) : key;
mkdirSync("data-enc", { recursive: true });
for (const [name, data] of Object.entries(current)) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", next, iv);
  const body = Buffer.concat([cipher.update(gzipSync(JSON.stringify(data))), cipher.final()]);
  writeFileSync(file(name) + ".tmp", Buffer.concat([iv, cipher.getAuthTag(), body]));
}
if (next !== key) {
  writeFileSync(local, next.toString("base64"), { mode: 0o600 });
  console.log("New key written to .data-key. Update DATA_KEY before deploying.");
}
for (const name of Object.keys(current)) renameSync(file(name) + ".tmp", file(name));
console.log("Encrypted snapshot and revision history written.");
