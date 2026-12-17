import { readFile } from "node:fs/promises";
import path from "node:path";
import { createDecipheriv } from "node:crypto";

// PitchBook data never sits in git as plain text and is never served from /public.
// Deployed: ./data-enc/{name}.enc holds gzip + AES-256-GCM ciphertext; the key is the
// sensitive env var DATA_KEY. Local development: plain ./data/{name} (gitignored).
// The whole deployment sits behind Vercel Authentication, so only signed-in members of
// the Vercel team reach this handler.
const ALLOWED = new Set([
  "meta.json",
  "leadership.json",
  "cubes.json",
  "deals.json",
  "versions.json",
  "form-d.json",
  "issuers.json",
]);

export async function GET(req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  if (!ALLOWED.has(name)) return new Response("Not found", { status: 404 });
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "private, no-cache",
    "X-Content-Type-Options": "nosniff",
  };
  try {
    // A public-only reference set. Read on demand and join inside Atlas.
    if (name === "form-d.json" || name === "issuers.json") {
      const body = await readFile(path.join(process.cwd(), "research", name + ".gz"));
      return new Response(new Uint8Array(body), {
        headers: { ...headers, "Content-Type": "application/octet-stream", "X-Data-Gzip": "1" },
      });
    }
    const keyB64 = process.env.DATA_KEY;
    if (keyB64) {
      const buf = await readFile(path.join(process.cwd(), "data-enc", `${name}.enc`));
      const d = createDecipheriv("aes-256-gcm", Buffer.from(keyB64, "base64"), buf.subarray(0, 12));
      d.setAuthTag(buf.subarray(12, 28));
      const gz = Buffer.concat([d.update(buf.subarray(28)), d.final()]);
      // Send the gzip bytes as an opaque body; the browser gunzips them (DecompressionStream).
      // No Content-Encoding header, so no framework or proxy layer can re-encode or strip it,
      // and the large deal-rows file stays under the function response limit.
      return new Response(new Uint8Array(gz), {
        headers: { ...headers, "Content-Type": "application/octet-stream", "X-Data-Gzip": "1" },
      });
    }
    const buf = await readFile(path.join(process.cwd(), "data", name));
    return new Response(new Uint8Array(buf), { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
