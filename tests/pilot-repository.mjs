// Drives the real handler in Playwright, with an isolated in-memory Blob substitute.
// Never touches a deployment or reads project credentials.
import { createInterface } from "node:readline";
import { handleWorkspace } from "../work/pilot-test/server/workspace.js";
import { initialWorkspace } from "../work/pilot-test/lib/workspace.js";
let state = initialWorkspace();
const repo = {
  async read() {
    return { state, etag: String(state.revision) };
  },
  async write(next, etag) {
    if (etag !== String(state.revision)) throw new Error("Conflict");
    state = next;
  },
};
const host = "pilot.invalid";
for await (const line of createInterface({ input: process.stdin })) {
  const body = JSON.parse(line);
  const req = new Request(
    "https://" + host + "/api/workspace",
    body === null
      ? {}
      : {
          method: "POST",
          headers: { origin: "https://" + host, "content-type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const result = await handleWorkspace(req, host, repo);
  console.log(JSON.stringify({ status: result.status, body: await result.text() }));
}
