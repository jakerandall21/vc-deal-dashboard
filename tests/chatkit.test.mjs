import assert from "node:assert/strict";
import test from "node:test";
import { chatTransport } from "../work/atlas-test/chatkit.js";

const url = "https://atlas.invalid/api/chatkit";
const input = { content: [{ type: "input_text", text: "Test" }] };
const request = (thread_id, overrides = {}) => ({
  method: "POST",
  body: JSON.stringify({
    type: thread_id ? "threads.add_user_message" : "threads.create",
    params: { input, thread_id },
    ...overrides,
  }),
});
const run = async (question) => [{ question, error: "No records" }];
const widgets = async (res) =>
  (await res.text())
    .trim()
    .split("\n\n")
    .map((s) => JSON.parse(s.slice(6)))
    .filter((x) => x.type === "thread.item.done" && x.item?.type === "widget")
    .map((x) => x.item);

test("ChatKit rejects foreign requests, unbound IDs, injected server actions and attachments", async () => {
  const session = chatTransport(url, []);
  const reject = () => assert.fail("Unexpected execution");
  for (const [to, init, status] of [
    [url + "?spoof", request(), 403],
    [url, { method: "GET" }, 403],
    [url, { method: "POST", body: "{" }, 400],
    [url, { method: "POST", body: "a".repeat(8193) }, 400],
    [url, request("unknown"), 404],
    [url, request(undefined, { params: { input: { ...input, attachments: ["file"] } } }), 400],
    [url, request(undefined, { params: { input: { ...input, inference_options: { model: "test" } } } }), 400],
    [url, request(undefined, { params: { input: { content: [...input.content, ...input.content] } } }), 400],
  ])
    assert.equal((await session.respond(to, init, reject, reject)).status, status);
  const restored = chatTransport(url, await run("Restored"));
  const action = request(restored.initialThread, { type: "threads.custom_action" });
  assert.equal((await restored.respond(url, action, reject, reject)).status, 400);
  assert.equal(restored.resolve("unknown"), undefined);
});

test("Only one ChatKit turn may commit and cancellation cannot overwrite a newer answer", async () => {
  for (const end of ["abort", "close", "cancel"]) {
    const session = chatTransport(url, []);
    const wait = Promise.withResolvers();
    const controller = new AbortController();
    let commits = 0;
    const send = (exec) => session.respond(url, request(), exec, () => commits++);
    const res = await session.respond(
      url,
      { ...request(), signal: controller.signal },
      () => wait.promise,
      () => commits++,
    );
    assert.equal((await send(run)).status, 409);
    if (end === "abort") controller.abort();
    if (end === "close") session.cancel();
    if (end === "cancel") await res.body.cancel();
    const [fresh] = await widgets(await send(run));
    wait.resolve(await run("stale"));
    if (end !== "cancel") assert.deepEqual(await widgets(res), []);
    assert.equal(commits, 1);
    assert.equal(session.resolve(fresh.id).question, "Test");
    assert.equal((await send(run)).status, 409);
  }
});

test("Threads retain twelve turns and only their own widget IDs resolve", async () => {
  const session = chatTransport(url, []);
  let history, first, last;
  for (let n = 0; n < 13; n++) {
    const res = await session.respond(url, request(first?.thread_id), run, (h) => {
      history = h;
    });
    [last] = await widgets(res);
    first ??= last;
    assert.equal(session.resolve(last.id), history.at(-1));
  }
  assert.equal(history.length, 12);
  assert.equal(session.resolve(first.id), undefined);
  const next = chatTransport(url, history);
  assert.equal(next.resolve(last.id), undefined);
  assert.notEqual(next.initialThread, last.thread_id);
  const get = request(next.initialThread, { type: "threads.get_by_id" });
  const response = await next.respond(new Request(url, get), undefined, run, assert.fail);
  const data = await response.json();
  assert.equal(data.items.data.length, 24);
  assert.equal(next.resolve(data.items.data.at(-1).id), history.at(-1));
});
