import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../work/pilot-test/app/api/plan/route.js";

const question = "What were the top 10 seed deals in 2026?";
const body = { release: "private-fixture", question };
const expected = {
  series: null,
  operation: "rank_rounds",
  period: "2026",
  limit: 10,
  stage: "seed",
  region: null,
};
const call = { type: "function_call", name: "plan_atlas", arguments: JSON.stringify(expected) };
function post(data = body, headers = {}) {
  return POST(
    new Request("https://atlas.invalid/api/plan", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "atlas.invalid",
        origin: "https://atlas.invalid",
        ...headers,
      },
      body: JSON.stringify(data),
    }),
  );
}

test("Question planning requires a protected preview, explicit enablement and same-origin bounded JSON", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () => {
    throw Error();
  });
  Object.assign(process.env, {
    ATLAS_PLANNER: "",
    DATA_KEY: "test",
    VERCEL_ENV: "preview",
    ATLAS_NEURAL: "1",
  });
  assert.equal((await post()).status, 404);
  process.env.ATLAS_PLANNER = "openai";
  for (const [data, headers] of [
    [body, { origin: "https://other.invalid" }],
    [body, { "sec-fetch-site": "cross-site" }],
    [body, { "content-type": "text/plain" }],
    [{ ...body, question: "x".repeat(361) }],
    [{ ...body, chat: ["not allowed"] }],
    [{ ...body, release: "" }],
    [{ ...body, question: "" }],
    [{ ...body, question: "a".repeat(2100) }],
  ]) {
    assert.equal((await post(data, headers)).status, 400);
  }
  process.env.VERCEL_ENV = "production";
  assert.equal((await post()).status, 400);
  assert.equal(network.mock.calls.length, 0);
});

test("Only a question reaches Responses and only a strict tool call comes back", async (t) => {
  Object.assign(process.env, {
    DATA_KEY: "test",
    VERCEL_ENV: "preview",
    ATLAS_NEURAL: "1",
    OPENAI_API_KEY: "test-key",
    VERCEL_OIDC_TOKEN: "test-oidc",
  });
  let result = { status: "completed", output: [call] };
  const network = t.mock.method(globalThis, "fetch", async () => Response.json(result));
  for (const mode of ["openai", "gateway"]) {
    process.env.ATLAS_PLANNER = mode;
    const response = await post();
    assert.deepEqual(await response.json(), { release: body.release, intent: expected });
    assert.match(response.headers.get("cache-control"), /no-store/);
    const [url, request] = network.mock.calls.at(-1).arguments;
    assert.equal(
      url,
      mode === "openai" ? "https://api.openai.com/v1/responses" : "https://ai-gateway.vercel.sh/v1/responses",
    );
    const data = JSON.parse(request.body);
    assert.equal(data.input, question);
    assert.equal(data.store, false);
    assert.equal(data.tools.length, 1);
    assert.equal(data.tools[0].strict, true);
    assert.deepEqual(data.tool_choice, { type: "function", name: "plan_atlas" });
    assert.equal(data.tools[0].parameters.additionalProperties, false);
    assert.deepEqual(data.tools[0].parameters.required.sort(), Object.keys(expected).sort());
    assert.equal(data.parallel_tool_calls, false);
    assert.equal(request.redirect, "error");
    assert.doesNotMatch(request.body, /private-fixture|test-key|test-oidc/);
  }
  for (const output of [
    [],
    [call, call],
    [call, { type: "message", text: "Invented value" }],
    [{ ...call, name: "unknown" }],
    ...[
      { ...expected, limit: 26 },
      { ...expected, limit: "10" },
      { ...expected, stage: "anything" },
      { ...expected, extra: true },
      { ...expected, period: undefined },
    ].map((v) => [{ ...call, arguments: JSON.stringify(v) }]),
  ]) {
    result = { status: "completed", output };
    const response = await post();
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), {});
  }
  result = { status: "incomplete", output: [call] };
  assert.equal((await post()).status, 502);
});
