import { combineEvidence, digest } from "./founder-evidence.mjs";
import { createCipheriv, createDecipheriv, randomBytes, hkdfSync } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { get, put, list } from "@vercel/blob";
import { checkProfiles } from "./monid-free.mjs";

function key(path) {
  const raw = Buffer.from(process.env.DATA_KEY ?? "", "base64");
  if (raw.length !== 32) throw Error("Missing data key");
  return path ? hkdfSync("sha256", raw, "atlas/leadership", path, 32) : raw;
}
export function seal(book, path) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(path), iv);
  const bytes = Buffer.concat([cipher.update(gzipSync(JSON.stringify(book))), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]);
}
function open(bytes, secret) {
  const d = createDecipheriv("aes-256-gcm", secret, bytes.subarray(0, 12));
  d.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(gunzipSync(Buffer.concat([d.update(bytes.subarray(28)), d.final()])));
}
async function read(path) {
  const blob = await get(path, { access: "private", useCache: false });
  if (!blob) return null;
  if (!blob.stream) throw Error("Missing research file");
  return {
    body: open(Buffer.from(await new Response(blob.stream).arrayBuffer()), key(path)),
  };
}
async function save(path, body) {
  await put(path, seal(body, path), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: false,
  });
}
export async function retrieve(receipt, ranked, validate) {
  if (
    process.env.VERCEL_ENV !== "preview" ||
    process.env.ATLAS_CANDIDATE !== "1" ||
    !/^[a-f0-9]{64}$/.test(receipt)
  )
    throw Error("Invalid environment");
  const root = "atlas/research/leadership/";
  const path = root + receipt + "-v3.enc";
  let saved = await read(path);
  if (!saved) {
    const seed = open(
      readFileSync("work/models/people.enc"),
      Buffer.from(process.env.ATLAS_PEOPLE_IMPORT ?? "", "base64"),
    );
    validate(seed);
    if (seed.receipt !== receipt) throw Error("Reference release differs");
    await save(path, { seed, checked: [], runs: [] });
    saved = await read(path);
  }
  // Immutable daily snapshots leave the original source release intact.
  const prefix = root + receipt + "-v3/";
  const snapshots = await list({ prefix, limit: 1000 });
  if (snapshots.hasMore) throw Error("Archive old leadership batches before continuing");
  const latest = snapshots.blobs
    .map((b) => b.pathname)
    .sort()
    .at(-1);
  if (latest) saved = await read(latest);
  const { seed, checked, runs } = saved.body;
  validate(seed);
  const day = new Date().toISOString().slice(0, 10);
  const slot = root + "free-" + day + ".enc";
  if (process.env.ATLAS_MONID_RUN === day && !(await read(slot))) {
    const secret = process.env.monid_key || process.env.MONID_API_KEY;
    if (!secret) throw Error("No Monid key");
    const targets = [];
    for (const d of ranked) {
      const person = seed.companies
        .find((c) => c.companyId === d.companyId)
        ?.people.find((p) => !p.linkedin && !checked.includes(d.companyId + "|" + p.name));
      const company = d.company.split(" (")[0].trim();
      if (person && company && company.length <= 120)
        targets.push({ companyId: d.companyId, company, person });
      if (targets.length === 24) break;
    }
    if (targets.length) {
      // Atomic workspace-wide reservation before any request, even on errors or concurrent builds.
      await save(slot, { receipt, day });
      const { stats, links } = await checkProfiles(targets, secret);
      for (const link of links) {
        seed.companies
          .find((c) => c.companyId === link.companyId)
          .people.find((p) => p.name === link.name).linkedin = link.url;
      }
      validate(seed);
      checked.push(...targets.map((t) => t.companyId + "|" + t.person.name));
      runs.push({ day, ...stats });
      const snapshot = prefix + day + ".enc";
      await save(snapshot, saved.body);
      const verify = await read(snapshot);
      if (JSON.stringify(verify?.body) !== JSON.stringify(saved.body))
        throw Error("Leadership readback failed");
    }
  }
  if (runs.some((r) => r.usd !== 0 || r.receipts !== r.searches + r.profiles))
    throw Error("Invalid cost receipts");
  console.log("Atlas Monid verified", JSON.stringify(runs.at(-1) ?? { runs: 0 }));
  return seed;
}

// One-time import of the reviewed public evidence. Only the digest travels
// with future builds. Keep immutable, encrypted editions independent of rank.
export async function withFounderEvidence(seed, deals, validate) {
  const edition = process.env.ATLAS_EVIDENCE_SHA256;
  if (
    !/^[a-f0-9]{64}$/.test(edition ?? "") ||
    process.env.VERCEL_ENV !== "preview" ||
    process.env.ATLAS_CANDIDATE !== "1"
  )
    throw Error("Missing research edition");
  const path = "atlas/research/leadership/evidence/" + edition + ".enc";
  const saved = await read(path);
  const evidence = saved?.body ?? JSON.parse(readFileSync("work/models/founders.json", "utf8"));
  const result = combineEvidence(seed, deals, evidence, edition);
  validate(result);
  if (!saved) {
    await save(path, evidence);
    if (digest(JSON.stringify((await read(path))?.body)) !== edition) throw Error("Evidence readback failed");
  }
  return result;
}
