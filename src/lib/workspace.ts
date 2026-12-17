import { validSnapshot, type AnswerSnapshot } from "./answerSnapshot";
import type { SavedView } from "./research";

// One edit boundary for the pilot. Members share the same data entitlement.
// Only view definitions and stable company keys belong here, never deal rows or metrics.
type SharedView = SavedView & { snapshot?: AnswerSnapshot };
export type TeamView = SharedView & { id: string; archived?: boolean };
export type Space = {
  id: string;
  name: string;
  views: TeamView[];
  watched: string[];
  archived?: boolean;
};
export type Workspace = { schema: 1; revision: number; spaces: Space[] };
export type Edit =
  | { type: "create"; name: string }
  | { type: "rename"; space: string; name: string }
  | { type: "save"; space: string; view: SharedView }
  | { type: "archive" | "restore"; space: string; viewId?: string }
  | { type: "watch" | "unwatch"; space: string; key: string };

export function initialWorkspace(): Workspace {
  return {
    schema: 1,
    revision: 0,
    spaces: [
      {
        id: "team",
        name: "Investment Team",
        watched: [],
        views: [
          { id: "market", name: "Market Map", query: "v=overview", months: 12, lag: null },
          {
            id: "rolling",
            name: "Capital by Round Size",
            query: "v=explore&chart=rolling",
            months: 12,
            lag: null,
          },
          { id: "rounds", name: "Largest Financings", query: "v=deals", months: 12, lag: null },
        ],
      },
    ],
  };
}

// Explicit allowlist so that sign-in parameters and arbitrary URL state cannot enter the team library.
const fields = new Set(
  (
    "v ms g from to b l st geo band theme seg deal round ex compare chart flow omit quality driver issuers expand asof end depth stat " +
    "find pool cohort quick field missing queue gapOrder proof issuer backer breakdowns reviewList focusRound pin cell first100 take desk peers " +
    "axis vs investor role panel invMix fresh backTheme topic without detail trend benchmark trail unit relative mix n page sort origin"
  ).split(" "),
);
export function sharedQuery(raw: string) {
  const query = new URLSearchParams();
  for (const [key, value] of new URLSearchParams(raw)) if (fields.has(key)) query.append(key, value);
  if (query.get("v") !== "deals") query.delete("desk");
  return query.toString();
}
export function liveAllowed(params: URLSearchParams) {
  return (
    !["pool", "deal", "round", "end", "focusRound", "driver", "expand", "page"].some((k) => params.has(k)) &&
    !(params.get("axis") === "period" && params.has("vs"))
  );
}
export class Validation extends Error {}
function assert(valid: unknown, message = "Check the workspace selection."): asserts valid {
  if (!valid) throw new Validation(message);
}

function cleanName(value: unknown) {
  assert(
    typeof value === "string" && value.trim() && value.length <= 55 && !/[\p{Cc}\p{Cf}]/u.test(value),
    "Use a name of 1–55 characters.",
  );
  return value.trim().replace(/\s+/g, " ");
}
function unique(value: unknown, items: { name: string }[]) {
  const name = cleanName(value);
  assert(
    !items.some((x) => x.name.toLowerCase() === name.toLowerCase()),
    "This name is already in use. Check archived items too.",
  );
  return name;
}
function ordinal(value: string | null) {
  assert(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));
  return Number(value.slice(0, 4)) * 12 + Number(value.slice(5));
}
function cleanView(view: SharedView, space: Space): SharedView {
  assert(
    view && typeof view.query === "string" && view.query.length <= 5000,
    "This view is too large to share.",
  );
  const { query, months, lag } = view;
  const p = new URLSearchParams(query);
  assert(sharedQuery(query) === query && Array.from(p.keys()).every((k) => p.getAll(k).length === 1));
  assert(!p.has("reviews") && p.get("desk") !== "watch");
  assert(!(p.has("b") || p.has("l")) || ["st", "geo", "band"].filter((k) => p.has(k)).length <= 1);
  const start = ordinal(p.get("from")),
    length = ordinal(p.get("to")) - start + 1;
  assert(length > 0 && Number.isInteger(months) && (months === 0 || months === length));
  if (p.has("compare")) assert(lag === start - ordinal(p.get("compare")) && lag >= length);
  else assert(lag === null);
  if (months) assert(liveAllowed(p) && !p.has("asof"));
  else assert(p.get("asof"));
  const { snapshot } = view;
  if (snapshot !== undefined) {
    assert(
      !months && validSnapshot(snapshot) && snapshot.release === p.get("asof"),
      "This answer cannot be replayed. Review the selection.",
    );
    assert(Array.from(p.keys()).every((k) => ["from", "to", "compare", "asof", "ms"].includes(k)));
    const f = snapshot.plan.f;
    assert(p.get("ms") === f.measure && ordinal(snapshot.calendarStart) + f.from === start);
    assert(
      length === f.to - f.from + 1 &&
        (f.compareFrom != null && f.compareFrom >= 0 ? lag === f.from - f.compareFrom : lag === null),
    );
  }
  return { name: unique(view.name, space.views), months, lag, query, ...(snapshot ? { snapshot } : {}) };
}
export function applyEdit(current: Workspace, edit: Edit): Workspace {
  assert(edit && typeof edit === "object");
  const next = structuredClone(current);
  next.revision++;
  const spaces = next.spaces;
  if (edit.type === "create") {
    assert(spaces.length < 20, "The pilot supports up to 20 workspaces.");
    spaces.push({ id: crypto.randomUUID(), name: unique(edit.name, spaces), views: [], watched: [] });
    return next;
  }
  const space = spaces.find((x) => x.id === edit.space);
  assert(space);
  if (edit.type === "archive" || edit.type === "restore") {
    const item = edit.viewId === undefined ? space : space.views.find((v) => v.id === edit.viewId);
    assert(item && !!item.archived === (edit.type === "restore"));
    assert(item !== space || space.id !== "team", "The core team workspace stays available.");
    assert(!space.archived || item === space);
    item.archived = edit.type === "archive";
    return next;
  }
  assert(!space.archived);
  switch (edit.type) {
    case "rename":
      space.name = unique(
        edit.name,
        spaces.filter((x) => x !== space),
      );
      break;
    case "save":
      assert(space.views.length < 100, "This workspace has reached 100 saved views.");
      space.views.unshift({ ...cleanView(edit.view, space), id: crypto.randomUUID() });
      break;
    case "watch":
    case "unwatch": {
      const { key } = edit;
      assert(typeof key === "string" && /^(company|deal)\/[a-zA-Z0-9_.:-]{1,100}$/.test(key));
      if (edit.type === "watch") {
        assert(!space.watched.includes(key), "Already on this watchlist.");
        assert(space.watched.length < 150, "This watchlist has reached 150 entries.");
        space.watched.push(key);
      } else {
        assert(space.watched.includes(key));
        space.watched = space.watched.filter((k) => k !== key);
      }
      break;
    }
    default:
      throw new Validation("Unknown change.");
  }
  return next;
}
