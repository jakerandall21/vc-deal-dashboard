import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const read = (path) => JSON.parse(readFileSync(path, "utf8"));

export function verifyContext() {
  const manifest = read("research/context-manifest.json");
  const reference = read("src/lib/contextData.json");
  const form = read("research/form-d-manifest.json");
  if (
    manifest.version !== 1 ||
    reference.version !== manifest.version ||
    manifest.through !== form.through ||
    reference.through !== form.through ||
    manifest.ratesThrough !== reference.ratesThrough ||
    manifest.formD !== hash("research/form-d-manifest.json") ||
    form.sha256 !== hash("research/form-d.json.gz") ||
    ["research/issuers.json.gz", "src/lib/contextData.json"].some(
      (path) => manifest.outputs[path] !== hash(path),
    )
  )
    throw Error("Public reference files do not match release receipts");
  for (const quarter of Object.keys(form.archives)) {
    if (!manifest.inputs["edgar/" + quarter + ".zip"]?.sha256) throw Error("Missing EDGAR quarter");
  }
  for (let year = 2018; year <= Number(reference.ratesThrough.slice(0, 4)); year++) {
    if (!manifest.inputs["treasury/" + year + ".xml"]?.sha256) throw Error("Missing yield source");
  }
}
