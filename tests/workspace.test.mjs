import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { handleWorkspace, seal, unseal } from "../work/pilot-test/server/workspace.js";
import { initialWorkspace, applyEdit, sharedQuery, Validation } from "../work/pilot-test/lib/workspace.js";
import { viewPath } from "../work/atlas-test/research.js";

const { BlobPreconditionFailedError } = createRequire(import.meta.url)("@vercel/blob");
const host = "atlas.invalid";
const origin = "https://" + host;
const url = origin + "/api/workspace";
const post = (edit, revision = 0, headers = {}) =>
  new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", origin, ...headers },
    body: JSON.stringify({ revision, edit }),
  });
const create = { type: "create", name: "Growth Team" };
const saved = {
  type: "save",
  space: "team",
  view: { name: "Capital Growth", query: "from=2025-10&to=2025-12&compare=2024-10", months: 3, lag: 12 },
};
test("A team can create, rename, archive and restore without leaking changes across workspaces", () => {
  const seed = initialWorkspace();
  const added = applyEdit(seed, create);
  assert.equal(seed.spaces.length, 1);
  const space = added.spaces.at(-1).id;
  const changed = applyEdit(added, { type: "rename", space, name: "Early Stage" });
  const watching = applyEdit(changed, { type: "watch", space, key: "company/1234-56" });
  assert.deepEqual(watching.spaces[0].watched, []);
  const archived = applyEdit(watching, { type: "archive", space });
  assert.throws(() => applyEdit(archived, { ...saved, space }), Validation);
  const restored = applyEdit(archived, { type: "restore", space });
  assert.deepEqual(restored.spaces[1].watched, ["company/1234-56"]);
  assert.equal(restored.spaces[1].name, "Early Stage");
  assert.equal(restored.revision, 5);
  assert.throws(() => applyEdit(restored, { type: "archive", space: "team" }), Validation);
  assert.throws(() => applyEdit(restored, { type: "create", name: " early  STAGE " }), Validation);
  assert.deepEqual(
    applyEdit(restored, { type: "unwatch", space, key: "company/1234-56" }).spaces[1].watched,
    [],
  );
});
test("Saved periods advance together, excluding credentials, local state, malformed and unsupported scopes", () => {
  const query = sharedQuery(saved.view.query + "&reviews=private&token=secret&code=unused");
  assert.equal(query, saved.view.query);
  const state = applyEdit(initialWorkspace(), saved);
  const v = state.spaces[0].views[0];
  const months = Array.from({ length: 25 }, (_, i) => new Date(Date.UTC(2024, i)).toISOString().slice(0, 7));
  assert.equal(viewPath(v, { months }), "/?from=2025-11&to=2026-01&compare=2024-11");
  for (const extra of [
    "&code=secret",
    "&geo=uk&st=early&l=software",
    "&from=2025-11",
    "&desk=watch",
    "&reviews=local",
    "&deal=a",
    "&end=2025-10",
  ]) {
    assert.throws(
      () => applyEdit(initialWorkspace(), { ...saved, view: { ...v, query: query + extra } }),
      Validation,
    );
  }
  for (const patch of [
    { lag: 1 },
    { months: -1 },
    { months: 2 },
    { name: "  " },
    { months: 0 },
    { query: "from=2025-01&to=2025-03&compare=2024-12", lag: 1 },
  ]) {
    assert.throws(() => applyEdit(initialWorkspace(), { ...saved, view: { ...v, ...patch } }), Validation);
  }
  const discarded = applyEdit(state, { type: "archive", space: "team", viewId: v.id });
  assert.equal(discarded.spaces[0].views[0].archived, true);
  assert.equal(
    applyEdit(discarded, { type: "restore", space: "team", viewId: v.id }).spaces[0].views[0].archived,
    false,
  );
});
test("Workspace sealed with a separate derived key fails closed on corruption or substitution", () => {
  process.env.DATA_KEY = randomBytes(32).toString("base64");
  const a = initialWorkspace(),
    bytes = seal(a, "first");
  assert.equal(bytes.includes(Buffer.from("Investment Team")), false);
  assert.notDeepEqual(bytes, seal(a, "first"));
  assert.deepEqual(unseal(bytes, "first"), a);
  assert.throws(() => unseal(bytes, "another"));
  bytes[bytes.length - 1] ^= 1;
  assert.throws(() => unseal(bytes, "first"));
  delete process.env.DATA_KEY;
  assert.throws(() => seal(a, "first"));
});
test("Pilot requires a configured host, same-origin JSON writes, bounded requests and a fresh revision", async () => {
  let calls = 0;
  const start = initialWorkspace();
  const repo = {
    read: async () => {
      calls++;
      return { state: start, etag: "a" };
    },
    write: async () => {
      throw new BlobPreconditionFailedError();
    },
  };
  assert.equal((await handleWorkspace(new Request(url), undefined, repo)).status, 404);
  assert.equal((await handleWorkspace(new Request(url), "another.invalid", repo)).status, 404);
  for (const headers of [
    { origin: "" },
    { origin: "https://another.invalid" },
    { "content-type": "text/plain" },
    { "sec-fetch-site": "cross-site" },
  ]) {
    assert.equal((await handleWorkspace(post(create, 0, headers), host, repo)).status, 403);
  }
  assert.equal(
    (await handleWorkspace(post({ type: "create", name: "a".repeat(9000) }), host, repo)).status,
    400,
  );
  assert.equal(calls, 0);
  const res = await handleWorkspace(new Request(url), host, repo);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await res.json(), start);
  assert.equal((await handleWorkspace(post(create, 1), host, repo)).status, 409);
  assert.equal((await handleWorkspace(post(create), host, repo)).status, 409);
  assert.equal(
    (
      await handleWorkspace(post(create), host, {
        read: async () => {
          throw Error("private details");
        },
      })
    ).status,
    503,
  );
});
