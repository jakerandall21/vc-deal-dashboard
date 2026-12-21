import type { Widgets } from "@openai/chatkit-react";
import type { Turn } from "./atlasConversation";
import type { Answer } from "./ask";
import { retrievalMode } from "./answerWithSearch";
import { fmtCap, fmtN, fmtMeasure, fmtPct } from "./format";

const green = "#005847",
  ink = "#102f28",
  muted = "#466459";
const text = (value: string, color = ink): Widgets.TextComponent => ({
  type: "Text",
  value,
  size: "sm",
  color,
});
const action = (label: string, type: string): Widgets.Button => {
  // ChatKit's wire protocol includes handler. v1.9's type only lists type/payload.
  const onClickAction = { type, handler: "client", loadingBehavior: "self" };
  return {
    type: "Button",
    size: "md",
    variant: "outline",
    color: "primary",
    label,
    block: true,
    pill: true,
    onClickAction,
  };
};
function primary(a: Answer) {
  if (a.ratio) return fmtPct(a.ratio.fraction, 2);
  if (a.plan.people && a.plan.kind === "rounds")
    return a.lines.length === 1
      ? fmtN(a.lines[0].people?.length ?? 0) +
          (a.lines[0].people?.length === 1 ? " Sourced Role" : " Sourced Roles")
      : fmtN(a.now.n) + " Companies";
  switch (a.plan.kind) {
    case "market":
    case "drivers":
      return fmtMeasure(a.now[a.plan.f.measure], a.plan.f.measure);
    case "companies":
      return fmtN(a.identifiedCompanies ?? 0);
    case "investors":
      return a.plan.investorView
        ? ""
        : fmtN(a.lines.length) + (a.lines.length === 1 ? " Reported Name" : " Reported Names");
    case "rounds":
      return fmtCap(a.now.cap);
    case "pricing":
      return a.valuation?.median == null ? "Unavailable" : fmtCap(a.valuation.median);
    case "flags":
      return fmtN(a.valuation?.flaggedIds.length ?? 0) + " Flagged";
    default:
      return "";
  }
}
// Whitelist display strings. Never serialize Plan, source passages, links, IDs,
// raw deals, evidence books, or generated Markdown into the ChatKit frame.
function answerWidget(turn: Turn, latest: boolean): Widgets.Card {
  const a = turn.result;
  const children: Widgets.WidgetComponent[] = [];
  const card: Widgets.Card = { type: "Card", size: "full", theme: "light", children };
  if (!a) {
    children.push(
      { type: "Title", value: "Check the Selection", size: "lg", color: ink },
      text(turn.error ?? "Unable to verify this request."),
    );
    if (turn.supported)
      children.push(
        { type: "Divider" },
        text(turn.supported, muted),
        ...(latest ? [action("Run This Search", "atlas.supported")] : []),
      );
    return card;
  }
  const mode = retrievalMode(a);
  children.push(
    text(
      (turn.scope === "follow" ? "Follow-Up · " : turn.scope === "repeat" ? "Recalculated · " : "") + a.scope,
      green,
    ),
    text(
      [
        a.title,
        a.coverage,
        a.preliminary ? "Preliminary" : "",
        mode === "hybrid" ? "Semantic + Keyword Search" : mode === "local" ? "Keyword + Concept Search" : "",
      ]
        .filter(Boolean)
        .join(" · "),
      muted,
    ),
  );
  const metric = primary(a);
  const title = a.ratio
    ? a.ratio.label
    : a.plan.kind === "market" || a.plan.kind === "drivers"
      ? a.plan.f.measure === "n"
        ? "Deal Count"
        : a.plan.entityRole === "issuer"
          ? "Recorded Capital Raised"
          : a.plan.entityRole === "investor"
            ? "Full Round Sizes"
            : "Capital Invested"
      : a.plan.kind === "rounds" && !a.plan.people
        ? a.now.n === 1
          ? (a.lines[0]?.name ?? a.headline)
          : "Combined Round Size"
        : a.plan.kind === "companies"
          ? "Identified Companies"
          : a.headline;
  children.push({ type: "Title", value: title, size: "lg", color: ink });
  if (metric) children.push({ type: "Title", value: metric, size: "3xl", weight: "medium", color: green });
  if (a.plan.selected && !a.plan.people && !a.ratio) {
    children.push(
      text(
        fmtN(a.now.n) +
          (a.now.n === 1 ? " selected round" : " selected rounds") +
          (a.plan.selected.ids.length !== a.now.n
            ? " from " + fmtN(a.plan.selected.ids.length) + " originally selected"
            : " of " + fmtN(a.selection.matchedIds.length) + " matching"),
        muted,
      ),
    );
  }
  if (a.plan.kind === "market" && !a.ratio) {
    children.push(
      text(
        a.plan.f.measure === "n"
          ? fmtCap(a.now.cap) + " in total financing"
          : fmtN(a.now.n) + (a.now.n === 1 ? " deal" : " deals"),
        muted,
      ),
    );
    if (a.plan.entityRole === "investor")
      children.push(text("Includes all participants’ capital. Individual checks are unavailable.", muted));
  }
  if (a.plan.kind === "pricing" && a.valuation)
    children.push(
      text(fmtN(a.valuation.pricedIds.length) + " priced of " + fmtN(a.now.n) + " matching rounds", muted),
    );
  if (a.plan.kind === "drivers") children.push(text(a.headline));
  if (
    (a.plan.kind === "investors" && a.plan.investorView === "comparison") ||
    a.plan.kind === "industries" ||
    a.plan.kind === "drivers"
  )
    children.push(text(a.comparison, muted));
  if (a.insight && a.plan.kind !== "pricing") children.push(text(a.insight));
  const ranked =
    a.plan.selected && !a.plan.people && (a.plan.kind === "rounds" || a.plan.kind === "companies");
  const shown = a.ratio
    ? []
    : a.lines.slice(
        0,
        Math.min(a.plan.take, ranked || (a.plan.kind === "investors" && a.plan.selected) ? 10 : 3),
      );
  if (shown.length) {
    children.push(
      { type: "Divider", color: "#cddbd4" },
      text(a.plan.field ? "Source Matches" : a.label, muted),
    );
    for (const line of shown) {
      children.push({
        type: "Row",
        align: "baseline",
        gap: 2,
        children: [
          {
            type: "Col",
            flex: 1,
            children: [{ type: "Text", value: line.name, weight: "medium", color: ink }],
          },
          { type: "Text", value: line.amount, weight: "semibold", color: green, textAlign: "end" },
        ],
      });
      if (a.plan.kind === "rounds" || a.plan.investorView === "companies")
        children.push({
          ...text(line.detail, muted),
          maxLines: a.plan.people || a.plan.kind === "rounds" ? 6 : 2,
        });
    }
    if (shown.length < a.lines.length)
      children.push(
        text("Showing " + fmtN(shown.length) + " of " + fmtN(a.lines.length) + " results", muted),
      );
  }
  if (a.related.length) children.push(text("Related companies are excluded from totals.", muted));
  children.push(action("Full Answer & Sources", "atlas.details"));
  if (latest && a.now.n && a.suggestions[0]) children.push(action(a.suggestions[0], "atlas.follow"));
  return card;
}

const page = <T>(data: T[]) => ({ data, has_more: false, after: null });
const fail = (status: number) =>
  Response.json({ error: "Unavailable" }, { status, headers: { "Cache-Control": "no-store" } });
const now = () => new Date().toISOString();
const id = (kind: string) => kind + "_" + crypto.randomUUID().replaceAll("-", "");
function pair(thread_id: string, turn: Turn, latest: boolean, user?: ReturnType<typeof message>) {
  return {
    turn,
    user: user ?? message(thread_id, turn.question),
    answer: {
      id: id("w"),
      thread_id,
      created_at: now(),
      type: "widget",
      widget: answerWidget(turn, latest),
    },
  };
}
function message(thread_id: string, question: string) {
  return {
    type: "user_message",
    thread_id,
    id: id("msg"),
    created_at: now(),
    content: [{ type: "input_text", text: question }],
    attachments: [],
    inference_options: {},
  };
}

type Run = (question: string, history: Turn[]) => Promise<Turn[]>;
type Commit = (history: Turn[]) => void;
const encoder = new TextEncoder();
// In-memory implementation of the ChatKit custom fetch contract. This is
// deliberately tab-scoped like Finder. Unknown operations never fall through
// to network fetch and a widget action only resolves to its owning answer.
export function chatTransport(url: string, initial: Turn[]) {
  const thread = {
    id: id("thr"),
    title: "Ask Atlas",
    created_at: now(),
    status: { type: "active" },
    metadata: {},
  };
  let entries = initial.slice(-12).map((t, i, turns) => pair(thread.id, t, i === turns.length - 1));
  const serialize = () => ({ ...thread, items: page(entries.flatMap((p) => [p.user, p.answer])) });
  let stop: (() => void) | undefined;
  const retained = () => entries.map((e) => e.turn);
  return {
    initialThread: entries.length ? thread.id : null,
    resolve(item: string) {
      return entries.find((e) => e.answer.id === item)?.turn;
    },
    cancel() {
      stop?.();
    },
    async respond(
      input: RequestInfo | URL,
      init: RequestInit | undefined,
      run: Run,
      commit: Commit,
    ): Promise<Response> {
      const req = input instanceof Request ? input : undefined;
      if ((req?.url ?? String(input)) !== url || (init?.method ?? req?.method) !== "POST") return fail(403);
      const body = init?.body ?? (req && (await req.text()));
      if (typeof body !== "string" || body.length > 8192) return fail(400);
      let payload;
      try {
        payload = JSON.parse(body);
      } catch {
        return fail(400);
      }
      const { type, params } = payload ?? {};
      if (type === "threads.list") return Response.json(page(entries.length ? [thread] : []));
      const create = type === "threads.create";
      if (!create && params?.thread_id !== thread.id) return fail(404);
      if (type === "threads.get_by_id")
        return Response.json(serialize(), { headers: { "Cache-Control": "no-store" } });
      if (type === "items.list") return Response.json(serialize().items);
      if (!create && type !== "threads.add_user_message") return fail(400);
      if (stop || (create && entries.length) || (!create && !entries.length)) return fail(409);
      const content = params?.input?.content;
      if (
        !Array.isArray(content) ||
        content.length !== 1 ||
        content[0]?.type !== "input_text" ||
        typeof content[0].text !== "string" ||
        !content[0].text.trim() ||
        params.input.attachments?.length ||
        params.input.quoted_text ||
        Object.keys(params.input.inference_options ?? {}).length
      )
        return fail(400);
      const signal = init?.signal ?? req?.signal;
      if (signal?.aborted) return fail(409);
      const question = content[0].text.trim();
      const user = message(thread.id, question);
      let stopped = false;
      function abort() {
        if (stopped) return;
        stopped = true;
        stop = undefined;
        signal?.removeEventListener("abort", abort);
      }
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          stop = abort;
          signal?.addEventListener("abort", abort, { once: true });
          const send = (event: object) =>
            controller.enqueue(encoder.encode("data: " + JSON.stringify(event) + "\n\n"));
          try {
            if (create) send({ type: "thread.created", thread: serialize() });
            send({ type: "stream_options", stream_options: { allow_cancel: false } });
            send({ type: "thread.item.done", item: user });
            send({ type: "progress_update", text: "Checking Sources" });
            const turns = await run(question, retained());
            if (stopped) {
              controller.close();
              return;
            }
            if (!turns.length || turns.length > 5) throw Error("Invalid number of steps");
            const added = turns.map((turn, i) =>
              pair(thread.id, turn, i === turns.length - 1, i === 0 ? user : undefined),
            );
            // Each step has its own selection. Rehydrate the same questions after an undo.
            if (turns.length > 1) {
              user.content[0].text = turns[0].question;
              send({ type: "thread.item.replaced", item: user });
            }
            const previous = entries.at(-1);
            if (previous) {
              // Keep evidence navigable, but retire shortcuts tied to an earlier scope.
              previous.answer.widget = answerWidget(previous.turn, false);
              send({ type: "thread.item.replaced", item: previous.answer });
            }
            const all = [...entries, ...added];
            for (const stale of all.slice(0, -12)) {
              send({ type: "thread.item.removed", item_id: stale.user.id });
              send({ type: "thread.item.removed", item_id: stale.answer.id });
            }
            entries = all.slice(-12);
            commit(retained());
            for (const [i, item] of added.entries()) {
              if (i) send({ type: "thread.item.done", item: item.user });
              send({ type: "thread.item.done", item: item.answer });
            }
            controller.close();
          } catch {
            controller.error(Error("Atlas could not verify this response."));
          } finally {
            abort();
          }
        },
        cancel: abort,
      });
      return new Response(stream, {
        headers: { "Content-Type": "text/event-stream", "Cache-Control": "private, no-store" },
      });
    },
  };
}
