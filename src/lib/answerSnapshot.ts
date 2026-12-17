import { validResearchFilters, describePlan } from "./queryCatalog";
import { validSeries } from "./roundSeries";
import type { Plan } from "./askPlan";

// Server and browser share a narrow schema. Do not accept pasted conversations,
// arbitrary URL state, passages, dollar amounts from the results, or HTML.
export type AnswerSnapshot = {
  version: 1;
  calendarStart: string;
  release: string;
  plan: Plan;
  retrieval: "exact" | "local" | "hybrid";
  digest: string;
};
const finite = (n: unknown, min = 0, max = 1e5) =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= min && n <= max;
const text = (v: unknown, n = 140) => typeof v === "string" && v.length <= n && !/[\p{Cc}\p{Cf}<>]/u.test(v);
const token = (v: unknown) => typeof v === "string" && /^[\p{L}\p{N}_.:-]{1,100}$/u.test(v);
const ids = (v: unknown) =>
  Array.isArray(v) && v.length <= 250 && v.every(token) && new Set(v).size === v.length;
function only(v: unknown, keys: string) {
  const allow = keys.split(" ");
  return (
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.getPrototypeOf(v) === Object.prototype &&
    Object.keys(v).every((k) => allow.includes(k))
  );
}
export function validSnapshot(value: unknown): value is AnswerSnapshot {
  if (!only(value, "version calendarStart release plan retrieval digest")) return false;
  const { version, calendarStart, release, plan: p, retrieval, digest } = value as AnswerSnapshot;
  if (typeof calendarStart !== "string" || !/^\d{4}-(?:0[1-9]|1[012])$/.test(calendarStart)) return false;
  if (
    !["exact", "local", "hybrid"].includes(retrieval) ||
    version !== 1 ||
    !token(release) ||
    typeof digest !== "string" ||
    !/^[0-9a-f]{64}$/.test(digest)
  )
    return false;
  if (
    !only(
      p,
      "f lens theme segment series field excludeCode investorView kind leads repeat share strictMin byLead topic similar age take drop min selected selectionKind entity removed people",
    )
  )
    return false;
  if (
    p.people !== undefined &&
    (!only(p.people, "role companyId employer name network") ||
      !["rounds", "investors"].includes(p.kind) ||
      (p.people.network !== undefined && (p.people.network !== true || !p.people.employer)) ||
      !["founder", "ceo", "all"].includes(p.people.role) ||
      (p.people.companyId !== undefined && !token(p.people.companyId)) ||
      [p.people.employer, p.people.name].some((v) => v !== undefined && (!v || !text(v))))
  )
    return false;
  const f = p.f;
  if (!only(f, "from to compareFrom measure gran branch leaf geo stage band omit")) return false;
  if (
    !finite(f.from) ||
    !finite(f.to, f.from) ||
    (f.compareFrom !== undefined && !finite(f.compareFrom, -12, f.from - 1))
  )
    return false;
  if (f.compareFrom !== undefined && f.compareFrom >= 0 && f.compareFrom + f.to - f.from >= f.from)
    return false;
  if (!["month", "quarter", "year"].includes(f.gran) || !["cap", "n"].includes(f.measure)) return false;
  if (![f.branch, f.leaf, p.theme, p.segment].every((v) => v === null || token(v))) return false;
  const dims = [f.geo, f.stage, f.band].filter((v) => v !== null);
  if (!dims.every((x) => finite(x)) || ((f.branch || f.leaf) && dims.length > 1)) return false;
  if (!["all", "b1", "top10", "top50", "m500", "m100", "custom"].includes(p.lens)) return false;
  if (p.lens === "custom") {
    if (
      !Array.isArray(f.omit) ||
      !f.omit.length ||
      f.omit.length > 50 ||
      new Set(f.omit).size !== f.omit.length ||
      !f.omit.every((x) => typeof x === "string" && /^(company|deal)\/[a-zA-Z0-9_.:-]{1,90}$/.test(x))
    )
      return false;
  } else if (f.omit !== undefined) return false;
  if (
    !["market", "drivers", "industries", "rounds", "companies", "investors", "pricing", "flags"].includes(
      p.kind,
    ) ||
    !["all", "gainers", "losers", "divergent"].includes(p.share)
  )
    return false;
  if (
    (p.series !== undefined && !validSeries(p.series)) ||
    !text(p.topic, 240) ||
    (p.entity !== undefined && p.entity !== p.topic) ||
    ![p.leads, p.repeat, p.similar].every((v) => typeof v === "boolean") ||
    ![p.byLead, p.strictMin].every((v) => v === undefined || typeof v === "boolean")
  )
    return false;
  if (
    !finite(p.take, 1, 25) ||
    !finite(p.drop, 0, 25) ||
    !Number.isFinite(p.min) ||
    (p.min !== 0 && p.min < 100)
  )
    return false;
  if (
    p.age !== undefined &&
    (!Array.isArray(p.age) || p.age.length !== 2 || !finite(p.age[0]) || !finite(p.age[1], p.age[0], 9999))
  )
    return false;
  if (p.selectionKind !== undefined && !["rounds", "companies"].includes(p.selectionKind)) return false;
  if ((p.similar || p.entity !== undefined) && !p.topic.trim()) return false;
  if (!validResearchFilters(p) || !describePlan(p).valid) return false;
  const product = describePlan(p).evidence === "product";
  if (product !== (retrieval !== "exact")) return false;
  if (
    p.kind === "industries" &&
    (p.theme || p.segment || p.series || p.topic || p.min || p.age || p.repeat || p.selected)
  )
    return false;
  if ((f.leaf || f.branch) && p.min && (f.stage !== null || f.geo !== null)) return false;
  const hasPrior = (f.compareFrom ?? 2 * f.from - f.to - 1) >= 0;
  const validSides = (v: { ids: string[]; priorIds: string[]; release: string }) =>
    v.release === release &&
    ids(v.ids) &&
    ids(v.priorIds) &&
    (hasPrior || !v.priorIds.length) &&
    !v.ids.some((id) => v.priorIds.includes(id));
  const removed = p.removed;
  if (p.drop) {
    if (
      p.lens !== "all" ||
      !removed ||
      !only(removed, "release ids priorIds") ||
      !validSides(removed) ||
      removed.ids.length !== p.drop ||
      removed.priorIds.length !== (hasPrior ? p.drop : 0)
    )
      return false;
  } else if (removed !== undefined) return false;
  const s = p.selected;
  if (
    s !== undefined &&
    (!only(s, "release ids priorIds limit by") ||
      !validSides(s) ||
      !finite(s.limit, 1, 25) ||
      (s.by !== undefined && !["rounds", "companies"].includes(s.by)) ||
      (s.by !== "companies" && Math.max(s.ids.length, s.priorIds.length) > s.limit))
  )
    return false;
  return new TextEncoder().encode(JSON.stringify(value)).length <= 7100;
}
