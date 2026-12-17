import { useKeyboardViewport } from "./useSize";
import { useEffectEvent } from "react";
import { useSearchParams } from "next/navigation";
import type { Workspace } from "@/lib/workspace";
import { replay } from "@/lib/replay";
import { AskError } from "@/lib/askPeriod";
import { AskAtlas, AskMark, type Turn } from "./AskAtlas";
import { software, segments, themes } from "@/lib/classification";
import { useState, useEffect, useMemo, useRef } from "react";
import { type Props, type ResearchTarget, Icon, share, Change } from "./Atlas";
import { useLibrary, Watch } from "./Library";
import { type Patch, clear, pages } from "./state";
import { companies, companyKey, investorIndex } from "@/lib/research";
import { source, study } from "@/lib/intelligence";
import { totalRows, partition, balanced, rowScope } from "@/lib/ledger";
import { lenses, lensLabels, bySize } from "@/lib/surface";
import { supported, monthLabel } from "@/lib/query";
import { pinnedRows } from "@/lib/leadership";
import { themeBook } from "@/lib/signals";
import { fmtCap, fmtN, fmtDate } from "@/lib/format";
import { rangeText, filterText } from "./views/util";
import type { Deal } from "@/lib/types";
import s from "./Finder.module.css";

type Target = ResearchTarget;
const key = (t: Target) => t.kind + ":" + t.id;
type Entry = { id: string; title: string; group: string; target?: Target; patch?: Patch };
const views = {
  structure: "Market Structure · Concentration, Pace and Pricing",
  rolling: "Rolling Trends",
  review: "Market Review",
  research: "Financing Research · Public Issuers and Investors",
  coverage: "Data Coverage · Quality and SEC Issuers",
  context: "Market Context · Treasury Yields and SEC Registrations",
  breadth: "Market Breadth",
  themes: "Theme Intelligence",
  momentum: "Industry Momentum Matrix",
  compare: "Compare Markets",
  attribution: "Capital Attribution",
  monitor: "Monthly Changes",
  evidence: "Evidence · Data Quality and Issuer Sources",
  concentration: "Concentration",
  migration: "Share Change",
};
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
// Search all identities, but calculate the drawer and its destination from
// the same current rows as Companies. Historical matches stay discoverable.
function finderMarket({ st, l, data }: Props) {
  const analysis = st.view === "explore" && st.chart === "themes";
  const theme = analysis ? st.topic : st.theme;
  const without = analysis && st.without;
  const split = without ? themeBook(l, st.topic) : null;
  const market = rowScope(split?.other ?? l.rows, without ? null : theme, st.segment);
  const pool = st.view === "deals" ? st.pool : null;
  const scope = split && !split.valid ? null : pool ? pinnedRows(market, pool) : market;
  const rows = scope ?? [];
  const leads = st.view === "deals" && st.desk === "investors" && st.role === "leads";
  const investors = investorIndex(rows);
  const investor = (name: string) => investors.get(name)?.[leads ? "leads" : "rounds"] ?? [];
  const counts = new Map<string, number>();
  for (const d of rows) counts.set(companyKey(d), (counts.get(companyKey(d)) ?? 0) + 1);
  const { meta } = data;
  const { f } = st;
  const label = [
    rangeText(meta, f),
    filterText(meta, f),
    st.lens !== "all" && lensLabels[st.lens],
    theme && (without ? "Without " : "") + themes.find((t) => t.id === theme)?.name,
    segments.find((s) => s.id === st.segment)?.name,
    pool && "Selected Rounds",
  ]
    .filter(Boolean)
    .join(" · ");
  const patch: Patch = {
    v: "deals",
    from: meta.months[f.from],
    to: meta.months[f.to],
    compare: f.compareFrom == null ? null : meta.months[f.compareFrom],
    theme: without ? null : theme,
    seg: st.segment,
    pool: pool?.join(","),
    asof: meta.runId,
  };
  return { rows, counts, investor, leads, label, patch, without, invalid: !scope };
}

type Market = ReturnType<typeof finderMarket>;
const tally = (n: number) => (n ? fmtN(n) + (n === 1 ? " Round" : " Rounds") : "Outside Selection");
function entries(p: Props, market: Market) {
  const {
      data,
      st: { f },
    } = p,
    { meta } = data;
  const arr: Entry[] = [];
  const add = (title: string, group: string, patch: Patch) =>
    arr.push({ title, group, patch, id: JSON.stringify(patch) });
  const entity = (title: string, group: string, kind: Target["kind"], id: string) => {
    const target = { kind, id };
    arr.push({ id: key(target), title, group, target });
  };
  for (const [v, name] of Object.entries(pages))
    add(name, "Page", v === "deals" ? { v, desk: "companies" } : { v });
  add("Investors", "Page", { v: "deals", desk: "investors" });
  add("Rounds", "Companies", { v: "deals", desk: "rounds" });
  for (const [chart, name] of Object.entries(views)) add(name, "Research", { v: "explore", chart });

  if (process.env.NEXT_PUBLIC_ATLAS_LEADERSHIP === "1")
    add("Leadership · Founders & CEOs", "Companies", { v: "deals", desk: "leadership" });
  add("Compare Companies", "Companies", { v: "deals", desk: "compare" });
  const sw = meta.leaves.find((x) => software(meta, x.id));
  if (sw) add("Software Taxonomy", "Industries", { ...clear, v: "industries", b: sw.branch, l: sw.id });
  add("Investor Intelligence", "Companies", { v: "deals", desk: "investors" });
  add("Watchlist", "Companies", { v: "deals", desk: "watch" });
  add("Clear Filters", "Action", { ...clear, ex: null });
  for (const [ex, text] of Object.entries(lenses)) add(text, "Round Selection", { ex });
  for (const year of new Set(meta.months.map((m) => m.slice(0, 4)))) {
    const ms = meta.months.filter((m) => m.startsWith(year));
    add(year, "Period · " + monthLabel(ms[0]) + " – " + monthLabel(ms.at(-1)!), {
      from: ms[0],
      to: ms.at(-1),
      compare: meta.months[meta.months.indexOf(ms[0]) - 12] ?? null,
      ...(p.st.view === "explore" && p.st.chart === "monitor" ? { v: "overview" } : {}),
    });
  }
  for (const k of ["stage", "geo", "band"] as const) {
    const labels = k === "stage" ? meta.stages : k === "geo" ? meta.geos : meta.bands;
    labels.forEach(({ name, id }, i) => {
      const reset = !supported({ ...f, [k]: i });
      const patch: Patch = reset ? { ...clear } : {};
      if (k === "band" && id !== "ge100") Object.assign(patch, { theme: null, seg: null });
      patch[k === "stage" ? "st" : k] = id;
      add(
        name,
        { stage: "Stage", geo: "Geography", band: "Size" }[k] + (reset ? " · Resets Filters" : ""),
        patch,
      );
    });
  }
  for (const t of themes)
    add(t.name, "Theme · $100M+", {
      v: "explore",
      chart: "themes",
      topic: t.id,
      theme: null,
      band: null,
      seg: null,
      without: null,
    });
  for (const x of meta.branches) entity(x.name, "Industry", "branch", x.id);
  for (const x of meta.leaves) entity(x.name, "Sub-Industry", "leaf", x.id);
  const rows = source(data).deals ?? [];
  const seen = new Set<string>();
  for (const d of rows) {
    const id = companyKey(d);
    if (!seen.has(id))
      entity(
        d.company,
        "Company · " + (d.country ?? meta.geos[d.geo].name) + " · " + tally(market.counts.get(id) ?? 0),
        "company",
        id,
      );
    seen.add(id);
  }
  for (const name of investorIndex(rows).keys())
    entity(
      name,
      "Investor · " + (market.leads ? "Lead · " : "") + tally(market.investor(name).length),
      "investor",
      name,
    );
  return arr.map((item) => ({ ...item, token: norm(item.title) }));
}

type FinderProps = { p: Props; target: Target | null; change: (target: Target | null) => void };
export function Finder({ p, target, change }: FinderProps) {
  const [visible, show] = useState(false);
  const [question, ask] = useState<string | null>(null);
  const [assisted, assist] = useState(
    process.env.NEXT_PUBLIC_ATLAS_PLANNER === "1" && p.data.meta.runId !== "SYNTHETIC",
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const restore = useRef<{ url: string; scroll: number } | null>(null);
  const sp = useSearchParams(),
    saved = sp.get("answer");
  const context = JSON.stringify([
    p.data.meta.runId,
    p.st.f,
    p.st.lens,
    p.st.theme,
    p.st.segment,
    p.st.chart,
    p.st.topic,
    p.st.without,
    p.st.view === "deals" && p.st.desk === "leadership" ? p.st.cohort : null,
    p.st.reviewSet,
    p.reviews,
  ]);
  const [thread, storeThread] = useState<{ context: string; chat: Turn[] }>();
  const chat = thread?.context === context ? thread.chat : [];
  const update = (turns: Turn[]) => storeThread({ context, chat: turns });
  useKeyboardViewport(visible || question !== null || !!target);
  const opened = useRef("");
  const openSaved = useEffectEvent((turn: Turn) => {
    opened.current = location.search;
    update([turn]);
    show(false);
    change(null);
    ask("");
  });
  const query = sp.toString();
  useEffect(() => {
    if (!saved) {
      opened.current = "";
      return;
    }
    if (opened.current === location.search || (!p.data.deals && !p.data.rowError)) return;
    let ignore = false;
    const load = async () => {
      const t: Turn = { question: "Saved Answer" };
      try {
        const res = await fetch("/api/workspace", {
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(14000),
        });
        if (!res.ok) throw Error();
        const library: Workspace = await res.json();
        const view = library.spaces
          .filter((x) => !x.archived)
          .flatMap((x) => x.views)
          .find((v) => v.id === saved && !v.archived);
        if (!view?.snapshot) throw new AskError("This answer is unavailable in your active workspaces.");
        const actual = new URLSearchParams(query),
          expected = new URLSearchParams(view.query);
        expected.set("reviews", "team");
        expected.set("answer", saved);
        actual.sort();
        expected.sort();
        if (actual.toString() !== expected.toString() || p.reviews || p.st.reviewSet !== "team")
          throw new AskError("The link does not match the saved selection. Open the original in Workspaces.");
        t.question += " · " + view.name;
        t.result = await replay(p.data, p.gaps, view.snapshot);
      } catch (e) {
        t.error =
          e instanceof AskError ? e.message : "Cannot verify this saved answer. Reopen it from Workspaces.";
      }
      if (!ignore) openSaved(t);
    };
    void load();
    return () => {
      ignore = true;
    };
  }, [query, saved, p.data, p.gaps, p.reviews, p.st.reviewSet]);
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !e.altKey && !e.isComposing) {
        e.preventDefault();
        if (target) {
          show(true);
          change(null);
        } else if (!document.querySelector("dialog[open]") || visible) show(!visible);
      }
    };
    const explain = (e: Event) => {
      const q = (e as CustomEvent<string>).detail;
      if (typeof q !== "string" || !q.trim() || document.querySelector("dialog[open]")) return;
      storeThread(undefined);
      ask(q);
    };
    const back = () => {
      const prev = restore.current;
      if (prev?.url === location.href) {
        restore.current = null;
        requestAnimationFrame(() => {
          window.scrollTo({ top: prev.scroll, behavior: "instant" });
          if (!new URLSearchParams(location.search).has("answer")) ask("");
        });
      }
    };
    window.addEventListener("popstate", back);
    window.addEventListener("atlas:ask", explain);
    window.addEventListener("keydown", handle);
    return () => {
      window.removeEventListener("keydown", handle);
      window.removeEventListener("atlas:ask", explain);
      window.removeEventListener("popstate", back);
    };
  }, [visible, target, change]);
  function dismiss(outbound = false) {
    if (outbound) restore.current = { url: location.href, scroll: window.scrollY };
    else {
      restore.current = null;
      if (saved) {
        const url = new URL(location.href);
        url.searchParams.delete("answer");
        history.replaceState(null, "", url);
      }
      requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
    }
    ask(null);
  }
  return (
    <>
      <button
        className={s.trigger}
        ref={trigger}
        onClick={() => show(true)}
        aria-label="Search or Ask Atlas"
        aria-keyshortcuts="Meta+k Control+k"
      >
        <Icon name="search" />
        <span className={s.label}>
          Search <span>or Ask</span>
        </span>
        <span className={s.mobileLabel}>Ask Atlas</span>
        <kbd aria-hidden="true" />
      </button>
      {question !== null && (
        <AskAtlas
          key={context}
          assisted={assisted}
          assist={assist}
          p={p}
          chat={chat}
          update={update}
          initial={question}
          close={dismiss}
        />
      )}
      {(visible || target) && (
        <Overlay
          assisted={assisted}
          ask={(q) => {
            show(false);
            change(null);
            ask(q);
          }}
          p={p}
          resumed={!!chat.length}
          target={target}
          change={change}
          close={() => {
            show(false);
            change(null);
            if (!target) requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
          }}
        />
      )}
    </>
  );
}
function Overlay({
  p,
  target,
  change,
  close,
  ask,
  resumed,
  assisted,
}: FinderProps & { assisted: boolean; resumed: boolean; close: () => void; ask: (q: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [stack, push] = useState<(Target | null)[]>([]);
  const { recent = [], pins = [], update, error } = useLibrary(p);
  const [q, type] = useState(""),
    [idx, move] = useState(-1);
  const market = useMemo(() => finderMarket(p), [p]);
  const index = useMemo(() => entries(p, market), [p, market]);
  const query = norm(q);
  const words = query.split(" ");
  const ordered = [...new Set([...pins, ...recent])].flatMap((id) => index.find((x) => x.id === id) ?? []);
  const results = query
    ? index
        .filter((x) => words.every((w) => x.token.includes(w)))
        .sort((x, y) => score(y.token) - score(x.token))
        .slice(0, 60)
    : [...ordered, ...index.filter((x) => x.patch && !ordered.includes(x)).slice(0, 13)];
  function score(name: string) {
    return name === query ? 3 : name.startsWith(query) ? 2 : name.includes(query) ? 1 : 0;
  }
  const analyze =
    /^(who|what|which|how|why|show|explain|find|only|exclude|compare|list|identify|where|rank|top|largest|median|capital|funding|investment|valuation|those|these|outside|in|same|and in|now in|just|filter to|new question)\b/i.test(
      query,
    ) ||
    q.includes("?") ||
    /\b(deals|financings|raises|series|funding|rounds|valuations?|companies|investors|founders?|ceos?|leadership|ltm|ttm|ytd|raised|leads?)\b/.test(
      query,
    );
  const suggested = !analyze && query && !results.length ? "Find companies building " + q.trim() : q.trim();
  const askFirst =
    idx < 0 &&
    !!query &&
    ((analyze && !results.some((item) => norm(item.title) === query)) || !results.length);
  const selected = askFirst ? -1 : Math.min(Math.max(0, idx), Math.max(0, results.length - 1));
  function run(patch: Patch) {
    close();
    p.set(patch);
  }
  function visit(next: Target) {
    push([...stack, target]);
    change(next);
  }
  function back() {
    change(stack.at(-1) ?? null);
    push(stack.slice(0, -1));
  }
  function remember(id: string) {
    update({ recent: [id, ...recent.filter((x) => x !== id)].slice(0, 7) });
  }
  function choose(item?: Entry) {
    if (!item) return;
    remember(item.id);
    if (item.patch) run(item.patch);
    else if (item.target) visit(item.target);
  }
  function pin(id: string) {
    update({ pins: pins.includes(id) ? pins.filter((i) => i !== id) : [id, ...pins] });
  }
  useEffect(() => {
    const d = dialog.current!;
    const previous = document.activeElement;
    d.showModal();
    return () => {
      d.close();
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const d = dialog.current!;
    d.scrollTop = 0;
    d.querySelector<HTMLElement>(target ? "h2" : "input")?.focus({ preventScroll: true });
  }, [target]);
  useEffect(() => {
    if (!target)
      dialog.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected, target, q]);
  const active = target && index.find((x) => x.id === key(target));
  const dismiss = (
    <button className="icon" aria-label="Close" onClick={close}>
      ×
    </button>
  );
  return (
    <dialog
      className={target ? s.drawer : s.finder}
      ref={dialog}
      aria-label={target ? "Research Drawer" : "Search Atlas"}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const box = e.currentTarget.getBoundingClientRect();
          if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
            close();
        }
      }}
    >
      {target ? (
        <>
          <div className={s.bar}>
            {stack.length ? (
              <button onClick={back}>
                <Icon name="left" />
                Back
              </button>
            ) : (
              <strong>Research</strong>
            )}
            <button aria-pressed={pins.includes(key(target))} onClick={() => pin(key(target))}>
              <Icon name="bookmark" />
              {pins.includes(key(target)) ? "Pinned" : "Pin"}
            </button>
            {dismiss}
          </div>
          {active ? (
            <section key={active.id} className={s.inside}>
              <small>{active.group}</small>
              <h2 tabIndex={-1}>{active.title}</h2>
              <Profile p={p} market={market} target={target} run={run} visit={visit} />
            </section>
          ) : (
            <p role="status">This record is unavailable.</p>
          )}
        </>
      ) : (
        <>
          <div className={s.bar}>
            <Icon name="search" />
            <input
              placeholder="Search Atlas"
              aria-label="Search Atlas"
              role="combobox"
              aria-controls="atlas-results"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-activedescendant={selected >= 0 && results.length ? "atlas-hit-" + selected : undefined}
              value={q}
              onChange={(e) => {
                type(e.target.value);
                move(-1);
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (askFirst && q.trim()) ask(suggested);
                  else choose(results[selected]);
                } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  move(
                    ((selected < 0 && e.key === "ArrowUp" ? 0 : selected) +
                      (e.key === "ArrowDown" ? 1 : -1) +
                      results.length) %
                      (results.length || 1),
                  );
                } else if (e.key === "p" && e.altKey && results[selected]) {
                  e.preventDefault();
                  pin(results[selected].id);
                }
              }}
            />
            {dismiss}
          </div>
          <button className={s.query} onClick={() => ask(suggested)}>
            <AskMark />
            <span>
              <b>
                {q.trim()
                  ? analyze
                    ? "Analyze"
                    : "Discover Companies"
                  : resumed
                    ? "Resume Ask Atlas"
                    : "Ask Atlas"}
              </b>
              <small>
                {!q.trim()
                  ? "Ask a question or describe a product"
                  : analyze
                    ? assisted
                      ? "OpenAI may interpret this question · Atlas verifies the numbers"
                      : "Check the answer against the source records"
                    : "Search products and descriptions · $100M+ rounds"}
              </small>
            </span>
            {askFirst ? <kbd>Enter</kbd> : <Icon name="arrow" />}
          </button>
          {results.length > 0 && <div className={s.kind}>{query ? "Go To" : "Quick Access"}</div>}
          <div className={s.list} role="listbox" id="atlas-results" aria-label="Results">
            {results.map((item, i) => (
              <div
                key={item.id}
                role="option"
                id={"atlas-hit-" + i}
                aria-selected={i === selected}
                onClick={() => choose(item)}
                onPointerMove={() => move(i)}
              >
                <small>
                  {pins.includes(item.id)
                    ? "Pinned"
                    : !query && recent.includes(item.id)
                      ? "Recent"
                      : item.group.split(" · ")[0]}
                </small>
                <b>
                  {item.title}
                  {item.group.includes(" · ") && (
                    <small> · {item.group.split(" · ").slice(1).join(" · ")}</small>
                  )}
                </b>
                <Icon name="right" />
              </div>
            ))}
          </div>

          <div className={s.foot}>
            <small>{results.length ? "↑ ↓ Move · Enter Open · " : ""}Esc Close</small>
            {!query && recent.length > 0 && (
              <button onClick={() => update({ recent: [] })}>Clear Recent</button>
            )}
            {results[selected] && (
              <button onClick={() => pin(results[selected].id)}>
                <Icon name="bookmark" />
                {pins.includes(results[selected].id) ? "Unpin" : "Pin"}
              </button>
            )}
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}

function Profile({
  p,
  market,
  target,
  run,
  visit,
}: {
  p: Props;
  market: Market;
  target: Target;
  run: (patch: Patch) => void;
  visit: (t: Target) => void;
}) {
  const {
    data,
    st: { f, lens },
    gaps,
  } = p;
  const { kind, id } = target;
  const { meta, deals } = source(data);
  if (p.blocked) return <p role="alert">Research is unavailable. Check reconciliation in Methods.</p>;
  if (!deals) return <p>{data.rowError ?? "Loading records…"}</p>;
  const wide = {
    ...clear,
    from: meta.months[0],
    to: meta.dataEnd,
    ex: null,
    compare: null,
    pool: null,
    v: "deals",
  };
  const related = (item: Target, label: string, stat?: string) => (
    <button className={s.related} key={key(item)} onClick={() => visit(item)}>
      <b>{label}</b>
      {stat && <small>{stat}</small>}
      <Icon name="right" />
    </button>
  );
  const stats = (n: number, cap: number, third: string, title: string) => (
    <div className={s.stats}>
      <div>
        <small>Capital</small>
        <strong>{fmtCap(cap)}</strong>
      </div>
      <div>
        <small>Deals</small>
        <strong>{fmtN(n)}</strong>
      </div>
      <div>
        <small>{title}</small>
        <strong>{third}</strong>
      </div>
    </div>
  );
  const expand = (patch: Patch, title: string) => (
    <button className="btn primary" onClick={() => run(patch)}>
      {title}
      <Icon name="arrow" />
    </button>
  );
  const company = (d: Deal) => related({ kind: "company", id: companyKey(d) }, d.company, fmtCap(d.size));
  if (kind === "branch" || kind === "leaf") {
    const leaf = kind === "leaf" ? meta.leaves.find((x) => x.id === id) : null;
    const scope = { ...f, branch: leaf?.branch ?? id, leaf: leaf?.id ?? null };
    const patch = { v: "industries", b: scope.branch, l: scope.leaf, theme: null };
    if (!supported(scope))
      return (
        <>
          <p>
            Industry accepts one additional dimension. Opening this report clears stage, geography and size.
          </p>
          {expand({ ...clear, ...patch }, "Clear Filters and Open")}
        </>
      );
    const book = study(data, scope, lens, gaps);
    if (!book.current) return <p role="alert">{book.error}</p>;
    const { current: l, previous } = book;
    const parts = !leaf ? partition(book.data, book.f, "leaf") : null;
    const rows = companies(l.rows).slice(0, 6);
    return (
      <>
        <p>
          {rangeText(meta, f)} · {filterText(meta, { ...scope, branch: null, leaf: null })} ·{" "}
          {lensLabels[lens]}
        </p>
        {stats(l.cur.total.n, l.cur.total.cap, share(l.cur.total.cap, l.global.cap), "Global Share")}
        {previous && (
          <p>
            Capital <Change value={l.cur.total.cap} old={previous.cur.total.cap} /> · Deals{" "}
            <Change value={l.cur.total.n} old={previous.cur.total.n} /> vs prior
          </p>
        )}
        {expand(patch, "Open Industry")}
        {parts && balanced(parts, l) && (
          <>
            <h3>Sub-Industries</h3>
            {parts
              .sort((a, b) => b.total.cap - a.total.cap)
              .map((x) => related({ kind: "leaf", id: x.id }, x.name, fmtCap(x.total.cap)))}
          </>
        )}
        <h3>Largest Companies · $100M+</h3>
        {rows.length ? (
          rows.map((x) => related({ kind: "company", id: x.id }, x.latest.company, fmtCap(x.total.cap)))
        ) : (
          <p>No recorded rounds in this selection.</p>
        )}
        {l.low && <p>Under $100M · {fmtCap(l.low.cap)} · Aggregate only</p>}
      </>
    );
  }
  if (market.invalid)
    return <p role="alert">The selected rounds could not be verified. Check the market filters.</p>;
  const byDate = (a: Deal, b: Deal) => b.date.localeCompare(a.date) || bySize(a, b);
  const isCompany = (d: Deal) => companyKey(d) === id;
  const rows = (kind === "company" ? market.rows.filter(isCompany) : market.investor(id))
    .slice()
    .sort(byDate);
  const all = (kind === "company" ? deals.filter(isCompany) : (investorIndex(deals).get(id)?.rounds ?? []))
    .slice()
    .sort(byDate);
  if (!all.length) return <p>No recorded rounds.</p>;
  const investor = kind === "investor";
  const destination = investor ? { desk: "investors", investor: id } : { desk: "companies", deal: all[0].id };
  const period = (
    <p>
      {market.label} · {investor && market.leads ? "Lead Rounds · " : ""}$100M+
    </p>
  );
  const history = rows.length < all.length && (
    <div className={s.history}>
      <button className="txt" onClick={() => run({ ...wide, ...destination })}>
        Across All Years <Icon name="arrow" />
      </button>
      <small>
        {tally(all.length)} · {monthLabel(meta.months[0])} – {monthLabel(meta.dataEnd)}. Resets dates, market
        filters and round selection{investor && market.leads ? " including lead-only status" : ""}.
      </small>
    </div>
  );
  if (!rows.length)
    return (
      <>
        {period}
        <p>No recorded rounds in this selection.</p>
        {history}
      </>
    );
  if (market.without && rows.length > 250)
    return (
      <>
        {period}
        <p>
          This untagged selection exceeds the 250-round link limit. Narrow the period to open the full list.
        </p>
        {history}
      </>
    );
  const here: Patch = {
    ...market.patch,
    // A negative theme has no equivalent tag in Companies. Transfer the
    // exact matching IDs instead of silently including tagged rounds.
    ...(market.without ? { pool: rows.map((d) => d.id).join(",") } : {}),
    desk: investor ? "investors" : "companies",
    ...(investor ? { investor: id, role: market.leads ? "leads" : "rounds" } : {}),
  };
  const latest = rows[0],
    totals = totalRows(rows);
  if (kind === "company") {
    const people = investorIndex(rows);
    const industry = meta.leaves[latest.leaf];
    return (
      <>
        {period}
        {stats(totals.n, totals.cap, fmtCap(latest.size), "Latest")}
        <div className={s.actions}>
          {expand({ ...here, deal: latest.id }, "Open Company")}
          <Watch p={p} deal={latest} />
        </div>
        {history}
        {latest.desc && <p>{latest.desc}</p>}
        {related({ kind: "leaf", id: industry.id }, industry.name)}
        <h3>Selected Rounds</h3>
        {rows.map((d) => (
          <button key={d.id} className={s.related} onClick={() => run({ ...here, deal: d.id })}>
            <b>
              {fmtDate(d.date)} · {d.series ?? d.type}
            </b>
            <small>
              {d.est ? "Est. " : ""}
              {fmtCap(d.size)}
            </small>
            <Icon name="right" />
          </button>
        ))}
        <h3>Named Investors</h3>
        {!people.size && <p>No named investors recorded.</p>}
        {[...people.values()]
          .sort((a, b) => b.rounds.length - a.rounds.length)
          .map((x) => related({ kind: "investor", id: x.name }, x.name, x.leads.length ? "Lead" : undefined))}
      </>
    );
  }
  const partners = investorIndex(rows);
  const leads = partners.get(id)?.leads.length ?? 0;
  partners.delete(id);
  return (
    <>
      {period}
      {stats(totals.n, totals.cap, fmtN(leads), "Leads")}
      <p>Capital reflects full round values. Investor check sizes are unavailable.</p>
      {expand(here, "Open Investor")}
      {history}
      <h3>Largest Recorded Rounds</h3>
      {rows
        .slice()
        .sort(bySize)
        .slice(0, 8)
        .map((d) => (
          <div key={d.id}>{company(d)}</div>
        ))}
      <h3>Co-Investors · Shared Rounds</h3>
      {!partners.size && <p>No co-investors recorded.</p>}
      {[...partners.values()]
        .sort((a, b) => b.rounds.length - a.rounds.length)
        .slice(0, 8)
        .map((x) => related({ kind: "investor", id: x.name }, x.name, fmtN(x.rounds.length)))}
    </>
  );
}
