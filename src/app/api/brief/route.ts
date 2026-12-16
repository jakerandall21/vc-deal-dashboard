import { gunzipSync } from "node:zlib";
import { GET as getFile } from "../data/[name]/route";
import { extractAnswer } from "../../../server/models";
import { json, researchRequest } from "../../../server/researchRequest";
import { prompts, groundedSpan, type BriefKind } from "../../../lib/publicBrief";
import type { Deal, Meta } from "../../../lib/types";

async function dataset(req: Request) {
  const read = async (name: string) => {
    const r = await getFile(req, { params: Promise.resolve({ name: name + ".json" }) });
    if (!r.ok || !r.headers.get("X-Data-Gzip")) throw Error();
    return JSON.parse(gunzipSync(Buffer.from(await r.arrayBuffer())).toString());
  };
  const meta: Meta = await read("meta"),
    deals: Deal[] = await read("deals");
  return { release: meta.runId, byId: new Map(deals.map((d) => [d.id, d])) };
}
let records: ReturnType<typeof dataset> | undefined;
export async function POST(req: Request) {
  try {
    const data = await researchRequest(req);
    if (
      !data ||
      typeof data.kind !== "string" ||
      !Object.hasOwn(prompts, data.kind) ||
      !Array.isArray(data.ids) ||
      !data.ids.length ||
      data.ids.length > 4 ||
      !data.ids.every((i: unknown) => typeof i === "string" && i.length < 100)
    )
      return json({}, 400);
    const { release, byId } = await (records ??= dataset(req));
    if (data.release !== release || !data.ids.every((id: string) => byId.has(id))) return json({}, 409);
    const kind: BriefKind = data.kind;
    const field = kind === "product" || kind === "customer" ? "desc" : "synopsis";
    const sources = [];
    for (const id of data.ids) {
      const raw = byId.get(id)![field];
      const span = raw ? groundedSpan(raw, await extractAnswer(prompts[kind], raw)) : null;
      sources.push({ id, span });
    }
    return json({ release, kind, sources });
  } catch {
    return json({}, 503);
  }
}
