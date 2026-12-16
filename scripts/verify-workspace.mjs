import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";

export async function verifyWorkspace(dir, host) {
  if (!/^[a-z0-9-]+\.vercel\.app$/.test(host) || !process.env.BLOB_READ_WRITE_TOKEN)
    throw Error("Pilot config incomplete");
  const require = createRequire(import.meta.url);
  const { del, BlobPreconditionFailedError } = require("@vercel/blob");
  const { initialize, pilotPath, store, handleWorkspace } = require(resolve(dir, "server/workspace.js"));
  const scratch = "atlas/checks/" + randomUUID() + ".enc";
  const repo = store(scratch);
  const origin = "https://" + host;
  const url = origin + "/api/workspace";
  const change = () =>
    new Request(url, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ revision: 0, edit: { type: "create", name: "Verification" } }),
    });
  await initialize(scratch);
  try {
    const start = await repo.read();
    const result = await handleWorkspace(change(), host, repo);
    const next = await handleWorkspace(new Request(url), host, repo);
    if (
      result.status !== 200 ||
      next.status !== 200 ||
      (await next.json()).spaces.at(-1).name !== "Verification"
    )
      throw Error("Workspace synchronization failed");
    if ((await handleWorkspace(change(), host, repo)).status !== 409) throw Error("Stale workspace accepted");
    let blocked = false;
    try {
      await repo.write(start.state, start.etag);
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError || e?.name === "BlobPreconditionFailedError")
        blocked = true;
      else throw e;
    }
    if (!blocked || (await repo.read()).state.revision !== 1)
      throw Error("Workspace conflict protection failed");
  } finally {
    await del(scratch);
  }
  await initialize(pilotPath);
  if ((await handleWorkspace(new Request(url), host, store(pilotPath))).status !== 200)
    throw Error("Team library unavailable");
  console.log(
    "Atlas private workspace verified · encrypted storage, readback, revision and conditional writes",
  );
}
