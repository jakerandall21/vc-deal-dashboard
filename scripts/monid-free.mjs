// This client has no generic run method or paid fallback. No financial data,
// contact details or raw profiles cross the release boundary.
const provider = "sft";
const search = "/free/linkedin/search",
  enrich = "/free/linkedin/enrich";
const norm = (s) =>
  typeof s === "string"
    ? s
        .normalize("NFKD")
        .toLowerCase()
        .replace(/\p{M}|[^\p{L}\p{N}]/gu, "")
    : "";
const slug = (url) =>
  typeof url === "string" && /^https:\/\/(?:www\.)?linkedin\.com\/in\/[\w%-]+\/?$/i.test(url)
    ? url.split("/")[4].toLowerCase()
    : "";
export function free(spec, endpoint) {
  return (
    [search, enrich].includes(endpoint) &&
    spec?.provider === provider &&
    spec.endpoint === endpoint &&
    spec.tags?.includes("free") &&
    spec.price?.type === "PER_CALL" &&
    spec.price.amount?.currency === "USD" &&
    spec.price.amount.value === 0
  );
}
function same(profile, company, person) {
  if (
    !profile ||
    !slug(profile.linkedinUrl) ||
    !norm(company) ||
    norm(profile.company) !== norm(company) ||
    norm(profile.name) !== norm(person.name)
  )
    return false;
  const title = profile.title ?? "";
  if (/\b(former|past|ex|assistant|office|advis[oe]r|to the)\b/i.test(title)) return false;
  return person.role.includes("Founder")
    ? /\b(?:co[- ]?)?founder\b/i.test(title)
    : /\b(?:ceo|chief executive officer)\b/i.test(title);
}
export async function checkProfiles(targets, key, http = fetch) {
  if (!key) throw Error("Missing preview Monid key");
  const stats = { searches: 0, profiles: 0, confirmed: 0, receipts: 0, usd: 0 };
  const links = [];
  async function request(path, body) {
    const response = await http("https://api.monid.ai/v1/" + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(40000),
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const result = await response.json();
    if (!response.ok && !(response.status === 404 && result.status === "COMPLETED"))
      throw Error("Monid stopped (HTTP " + response.status + ")");
    return result;
  }
  for (const endpoint of [search, enrich]) {
    const spec = await request("inspect", { provider, endpoint });
    if (
      !free(spec, endpoint) ||
      spec.input?.bodyType !== "json" ||
      !spec.input.body?.properties?.[endpoint === search ? "company" : "url"]
    )
      throw Error("Free LinkedIn contract unavailable");
  }
  async function call(endpoint, body) {
    if (endpoint === search) stats.searches++;
    else stats.profiles++;
    let r = await request("run", {
      provider,
      endpoint,
      maxCost: 0,
      tag: "atlas-leadership",
      input: { body },
    });
    for (let n = 0; n < 10 && ["READY", "RUNNING"].includes(r.status) && r.runId; n++) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      r = await request("runs/" + encodeURIComponent(r.runId));
    }
    if (r.status === "BLOCKED") throw Error("Monid workspace blocked this run");
    const cost = r.billing?.reportedCost ?? r.cost;
    if (r.status !== "COMPLETED" || cost?.currency !== "USD" || cost.value !== 0)
      throw Error("Missing zero-cost receipt");
    stats.receipts++;
    if (r.providerResponse?.httpStatus === 404) return null;
    if (r.providerResponse?.httpStatus !== 200) throw Error("Provider response unavailable");
    return r.output;
  }
  // 24 + 24 stays below both the 30/tool daily and the 50 shared hourly limit.
  for (const { company, person, companyId } of targets.slice(0, 24)) {
    const result = await call(search, { company, keywords: person.name, limit: 5 });
    if (!result) continue;
    if (!Array.isArray(result.people)) throw Error("Unexpected people schema");
    const matches = result.people.filter((p) => same(p, company, person));
    if (matches.length !== 1) continue;
    const url = matches[0].linkedinUrl;
    const output = await call(enrich, { url });
    const profile = output?.person ?? output?.profile ?? output;
    if (!same(profile, company, person) || slug(profile.linkedinUrl) !== slug(url)) continue;
    links.push({ companyId, name: person.name, url });
    stats.confirmed++;
  }
  return { stats, links };
}
