// No secrets, questions or source text are written to logs or URLs.
export const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      Vary: "Origin",
    },
  });

export async function researchRequest(req: Request) {
  if (!process.env.DATA_KEY || process.env.VERCEL_ENV !== "preview" || process.env.ATLAS_NEURAL !== "1")
    return null;
  const host = req.headers.get("host");
  if (
    !host ||
    req.headers.get("origin") !== "https://" + host ||
    req.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    !["same-origin", "none"].includes(req.headers.get("sec-fetch-site") ?? "none") ||
    !req.body
  )
    return null;
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 2048) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const v = JSON.parse(Buffer.concat(parts).toString());
  return typeof v?.release === "string" && v.release.length <= 100 ? v : null;
}
