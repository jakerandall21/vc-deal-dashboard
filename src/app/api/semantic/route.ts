import { readIndex, similarities, pairRanks } from "../../../server/vectorIndex";
import { json, researchRequest } from "../../../server/researchRequest";

export async function POST(req: Request) {
  try {
    const data = await researchRequest(req);
    if (!data || typeof data.topic !== "string" || !data.topic.trim() || data.topic.length > 300)
      return json({}, 400);
    const index = await readIndex();
    if (index.release !== data.release) return json({}, 409);
    const scores = await similarities(index, data.topic);
    const ranks = await pairRanks(index, data.topic, scores);
    return json({ release: index.release, scores, ids: index.ids, ranks });
  } catch {
    return json({}, 503);
  }
}
