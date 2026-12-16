import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { applyEdit, initialWorkspace, Validation, type Workspace } from "../lib/workspace";

// Candidate workspace writes must never change the existing pilot library.
export const pilotPath = process.env.ATLAS_CANDIDATE === "1"
  ? "atlas/research/workspace-v1.enc"
  : "atlas/pilot/workspace-v1.enc";
function workspaceKey() {
  const source = Buffer.from(process.env.DATA_KEY ?? "", "base64");
  if (source.length !== 32) throw Error("Workspace unavailable");
  return Buffer.from(hkdfSync("sha256", source, "atlas/workspace", "v1", 32));
}
export function seal(state: Workspace, path: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", workspaceKey(), iv);
  cipher.setAAD(Buffer.from(path));
  const body = Buffer.concat([cipher.update(JSON.stringify(state)), cipher.final()]);
  if (body.length > 768 * 1024) throw new Validation("Workspace storage limit reached.");
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}
export function unseal(bytes: Buffer, path: string): Workspace {
  const decipher = createDecipheriv("aes-256-gcm", workspaceKey(), bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(path));
  decipher.setAuthTag(bytes.subarray(12, 28));
  const state = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString());
  if (
    state.schema !== 1 ||
    !Number.isSafeInteger(state.revision) ||
    !state.spaces?.some((s: { id: string }) => s.id === "team")
  )
    throw Error("Invalid workspace");
  return state;
}

export type Repository = {
  read: () => Promise<{ state: Workspace; etag: string }>;
  write: (state: Workspace, etag: string) => Promise<void>;
};
const access = "private" as const;
export async function initialize(path: string) {
  const existing = await get(path, { access, useCache: false });
  if (existing) {
    if (!existing.stream) throw Error("No workspace data");
    unseal(Buffer.from(await new Response(existing.stream).arrayBuffer()), path);
    return;
  }
  // Only a trusted release build initializes a new store. Missing runtime state fails closed.
  await put(path, seal(initialWorkspace(), path), { access, addRandomSuffix: false, allowOverwrite: false });
}
export function store(path: string): Repository {
  return {
    async read() {
      const record = await get(path, { access, useCache: false });
      if (!record?.stream || !record.blob.etag) throw Error("Missing workspace");
      const bytes = Buffer.from(await new Response(record.stream).arrayBuffer());
      return { state: unseal(bytes, path), etag: record.blob.etag };
    },
    async write(state, etag) {
      if (!etag) throw Error("Missing ETag");
      await put(path, seal(state, path), {
        access,
        addRandomSuffix: false,
        allowOverwrite: true,
        ifMatch: etag,
      });
    },
  };
}

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
function reply(status: number, error: string) {
  return Response.json({ error }, { status, headers });
}
async function body(req: Request) {
  if (!req.body) throw new Validation("Missing edit.");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 8192) {
      await reader.cancel();
      throw new Validation("This edit is too large.");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new Validation("Invalid edit.");
  }
}

// Vercel Authentication authorizes the whole deployment, including this route.
// Host checks isolate the pilot from unrelated previews. Never infer a member identity from headers.
export async function handleWorkspace(req: Request, host: string | undefined, repo: Repository) {
  const origin = "https://" + host;
  if (!host || (req.headers.get("host") ?? new URL(req.url).host) !== host)
    return reply(404, "The team library is available on the pilot site.");
  const site = req.headers.get("sec-fetch-site");
  if (
    (site && !["same-origin", "none"].includes(site)) ||
    (req.headers.has("origin") && req.headers.get("origin") !== origin)
  )
    return reply(403, "Open the pilot directly.");
  if (!["GET", "POST"].includes(req.method)) return reply(405, "Method unavailable.");
  const write = req.method === "POST";
  if (
    write &&
    (req.headers.get("origin") !== origin ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json")
  )
    return reply(403, "Open the pilot directly.");
  const conflict = () => reply(409, "A teammate made a change. Review the latest version and try again.");
  try {
    const input = write ? await body(req) : null;
    if (write && (!Number.isSafeInteger(input?.revision) || !input?.edit))
      throw new Validation("Invalid edit.");
    const { state, etag } = await repo.read();
    if (!write) return Response.json(state, { headers });
    if (input.revision !== state.revision) return conflict();
    const next = applyEdit(state, input.edit);
    await repo.write(next, etag);
    return Response.json(next, { headers });
  } catch (error) {
    if (error instanceof Validation) return reply(400, error.message);
    if (error instanceof BlobPreconditionFailedError) return conflict();
    return reply(503, "Could not confirm the workspace. Refresh before trying again.");
  }
}
