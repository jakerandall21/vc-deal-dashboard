import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Icon, share, type Props } from "./Atlas";
import { PersonalLinks, LeadershipSources } from "./LeadershipLinks";
import { AnswerBrief } from "./AnswerBrief";
import dynamic from "next/dynamic";
import type { Planner } from "@/lib/assisted";
import { runTurn, latestAnswer, type Turn } from "@/lib/atlasConversation";
import { AskScope } from "./AskScope";
import { scopeName, type Answer } from "@/lib/ask";
import { startingPlan, type Plan } from "@/lib/askPlan";
import { periodLabel } from "@/lib/askPeriod";
import { fmtCap, fmtN, fmtPct } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import { AnswerEvidence, ClaimEvidence } from "./AnswerEvidence";
import { SaveAnswer } from "./SaveAnswer";
import s from "./AskAtlas.module.css";

export type { Turn } from "@/lib/atlasConversation";
export type PropsAsk = {
  assisted: boolean;
  assist: (on: boolean) => void;
  p: Props;
  initial: string;
  chat: Turn[];
  update: (items: Turn[]) => void;
  close: (restore?: boolean) => void;
};
type ResultProps = {
  planner?: Planner;
  apply?: (next: Plan) => void;
  disabled: boolean;
  a: Answer;
  p: Props;
  close: (restore?: boolean) => void;
};

export function AskMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        d="M4 12v6M9 5v14M14 10v9M19 13v4"
      />
      <circle cx="18.8" cy="5.4" r="3.1" fill="#ff785a" />
    </svg>
  );
}

const ChatResearch = dynamic(() => import("./ChatResearch"), { ssr: false });
export function baseFor(p: Props) {
  const base = startingPlan(
    p.st.f,
    p.st.lens,
    p.st.view === "explore" && p.st.chart === "themes" && !p.st.without ? p.st.topic : p.st.theme,
    p.st.segment,
  );
  return p.st.view === "deals" && p.st.desk === "leadership" ? { ...base, directory: p.st.cohort } : base;
}

// Load the hosted web component only on the registered candidate. Local
// Playwright checks opt in explicitly, using the documented loopback mode.
function domainKey() {
  if (typeof window === "undefined") return;
  const host = window.location.hostname;
  if (
    process.env.NEXT_PUBLIC_ATLAS_CHATKIT_LOCAL === "1" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(host)
  )
    return "local-dev";
  const key = process.env.NEXT_PUBLIC_ATLAS_CHATKIT_DOMAIN_KEY;
  if (host === "atlas-vc-research.vercel.app" && key && /^domain_pk_[a-zA-Z0-9_-]+$/.test(key)) return key;
}
export function FollowSwitch({
  on,
  toggle,
  busy,
}: {
  on: boolean;
  toggle: (v: boolean) => void;
  busy: boolean;
}) {
  return (
    <button
      className={s.followSwitch}
      type="button"
      aria-pressed={on}
      disabled={busy}
      onClick={() => toggle(!on)}
      title="Apply the last verified answer to the next question only"
    >
      {on ? "Using Last Answer ×" : "Use Last Answer"}
    </button>
  );
}

export function AskAtlas(props: PropsAsk) {
  const [fallback, recover] = useState<{ question: string; failed: boolean; follow?: boolean }>();
  const key = domainKey();
  if (key && !fallback)
    return (
      <ChatResearch
        {...props}
        domainKey={key}
        fallback={(question, failed, follow) => recover({ question, failed, follow })}
      />
    );
  return (
    <StandardSearch
      {...props}
      initial={fallback?.question ?? props.initial}
      offline={fallback?.failed}
      resumeFollow={fallback?.follow}
    />
  );
}

function StandardSearch({
  p,
  chat,
  update,
  initial,
  close,
  assisted,
  assist,
  offline,
  resumeFollow,
}: PropsAsk & { offline?: boolean; resumeFollow?: boolean }) {
  const { meta } = p.data;
  const base = baseFor(p);
  const available = process.env.NEXT_PUBLIC_ATLAS_PLANNER === "1" && meta.runId !== "SYNTHETIC";
  const [draft, type] = useState("");
  const [editing, revise] = useState(false);
  const [busy, wait] = useState(false);
  const [wide, setWide] = useState(false);
  const [expanded, expand] = useState(-1);
  const field = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const first = useRef(false);
  // A revision uses the context that preceded the edited question. Reusing
  // that question's own answer would silently inherit its selected deal IDs.
  const history = editing ? chat.slice(0, -1) : chat;
  const prior = latestAnswer(history);
  const last = chat.at(-1);
  const [follow, setFollow] = useState(!!resumeFollow);
  const current = prior && follow ? prior.plan : base;
  const latest = monthLabel(meta.dataEnd);
  const examples = [
    ["What drove the change in funding?", "Market"],
    ["Which industries gained share with fewer deals?", "Industries"],
    ["Show the five largest rounds", "Financings"],
    ["What are the ten largest Series A rounds from last year?", "Reported Series"],
    ["Top 10 rounds then which investors appeared multiple times?", "Repeat Investors"],
    ["Find companies building insurance software", "Companies"],
    ...(p.data.leadership ? [["Show repeat founders", "Leadership"]] : []),
  ];
  function ask(value: string, adjustment?: Plan, usePrior = follow) {
    const question = value.trim();
    if (!question || busy) return;
    wait(true);
    type("");
    expand(-1);
    requestAnimationFrame(() =>
      setTimeout(async () => {
        if (!dialog.current?.open) return;
        const additions = await runTurn(
          p.data,
          p.gaps,
          base,
          history,
          question,
          assisted,
          adjustment,
          usePrior,
        );
        setFollow(false);
        if (!dialog.current?.open) return;
        update([...history, ...additions].slice(-12));
        revise(false);
        wait(false);
        field.current?.focus({ preventScroll: true });
      }, 0),
    );
  }
  useEffect(() => {
    const node = dialog.current!;
    const prev = document.activeElement;
    node.showModal();
    field.current?.focus({ preventScroll: true });
    return () => {
      node.close();
      if (prev instanceof HTMLElement) prev.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (initial && !first.current) {
      first.current = true;
      queueMicrotask(() => ask(initial));
    }
  });
  useEffect(() => {
    const box = scroller.current;
    if (box) box.scrollTop = box.querySelector<HTMLElement>("[data-latest]")?.offsetTop ?? 0;
  }, [last, wide]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    ask(draft);
  };

  const context = [
    follow ? "Last Answer" : "Dashboard",
    scopeName(meta, current),
    periodLabel(meta, current.f),
  ].join(" · ");
  const hints = last?.result && last.result.now.n > 0 ? last.result.suggestions.slice(0, 2) : [];
  const cancelEdit = () => {
    revise(false);
    setFollow(false);
    type("");
    field.current?.focus();
  };
  return (
    <dialog
      className={s.drawer}
      data-wide={wide || undefined}
      aria-label="Ask Atlas"
      ref={dialog}
      onCancel={(e) => {
        if (!editing || busy) return close();
        e.preventDefault();
        cancelEdit();
      }}
      onClick={(e) => {
        const el = dialog.current;
        if (!el || e.target !== el) return;
        const bounds = el.getBoundingClientRect();
        if (
          e.clientX < bounds.left ||
          e.clientX > bounds.right ||
          e.clientY < bounds.top ||
          e.clientY > bounds.bottom
        )
          close();
      }}
    >
      <div className={s.top}>
        <h2>
          <AskMark /> Ask Atlas
        </h2>
        {chat.length > 0 && (
          <button
            className="txt"
            disabled={busy}
            onClick={() => {
              update([]);
              cancelEdit();
              expand(-1);
            }}
          >
            New Chat
          </button>
        )}
        <button
          className={s.resize}
          aria-label={wide ? "Collapse Research" : "Expand Research"}
          title={wide ? "Collapse Research" : "Expand Research"}
          onClick={() => setWide(!wide)}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.7}
            aria-hidden
          >
            <path
              d={wide ? "M3 9h6V3M21 15h-6v6M3 3l6 6m12 12-6-6" : "M14 4h6v6M10 20H4v-6M4 20l6-6m10-10-6 6"}
            />
          </svg>
        </button>
        <button className={s.x} aria-label="Close Ask Atlas" onClick={() => close()}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth={1.8}
            aria-hidden
          >
            <path d="M5 5l14 14M5 19L19 5" />
          </svg>
        </button>
      </div>
      <div className={s.sr} role="status" aria-atomic="true">
        {busy ? "Checking the selected records…" : last?.result && announce(last.result)}
      </div>
      {offline && (
        <small role="status" className={s.offline}>
          ChatKit unavailable. Atlas search is active.
        </small>
      )}
      <div className={s.scroll} ref={scroller}>
        {!chat.length && !busy && (
          <section className={s.intro}>
            <div>
              <small>Current Market</small>
              <h3>{scopeName(meta, base)}</h3>
              <p>{periodLabel(meta, base.f)} · USD</p>
            </div>
            <div className={s.examples}>
              {examples.map(([question, hint]) => (
                <button key={question} onClick={() => ask(question)}>
                  <span>
                    <small>{hint}</small>
                    {question}
                  </span>
                  <Icon name="arrow" />
                </button>
              ))}
            </div>
            <p>Market totals follow the selected filters. Company and investor records start at $100M.</p>
          </section>
        )}
        {chat.map(({ question, result, error, planner, supported, scope }, i) => {
          const latestTurn = i === chat.length - 1;
          return (
            <section className={s.turn} key={i + question} data-latest={latestTurn || undefined}>
              {latestTurn ? (
                <div className={s.question}>
                  <h3>{question}</h3>
                  <div className={s.edits}>
                    {i > 0 && (
                      <button
                        className="txt"
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          update(chat.slice(0, -1));
                          expand(-1);
                          cancelEdit();
                        }}
                      >
                        Undo
                      </button>
                    )}
                    {planner !== "controls" && (
                      <button
                        className="txt"
                        disabled={busy}
                        type="button"
                        onClick={() => {
                          type(question);
                          setFollow(false);
                          revise(true);
                          field.current?.focus();
                        }}
                      >
                        {error || result?.now.n === 0 ? "Revise" : "Edit"}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <button
                  className={s.earlier}
                  aria-expanded={expanded === i}
                  onClick={() => expand(expanded === i ? -1 : i)}
                >
                  <span className={s.step}>{String(i + 1).padStart(2, "0")}</span>
                  <span>{question}</span>
                  <Icon name={expanded === i ? "down" : "right"} />
                </button>
              )}
              {(latestTurn || expanded === i) && (
                <>
                  {error && (
                    <div className={s.error} role="alert">
                      {error}
                    </div>
                  )}
                  {supported && latestTurn && (
                    <div className={s.supported}>
                      <small>Available Search · $100M+ Only</small>
                      <p>{supported}</p>
                      <button
                        className="btn primary"
                        type="button"
                        disabled={busy}
                        onClick={() => ask(supported, undefined, false)}
                      >
                        Run This Search <Icon name="arrow" />
                      </button>
                    </div>
                  )}
                  {scope === "follow" && <small className={s.origin}>Follow-Up</small>}
                  {scope === "repeat" && <small className={s.origin}>Recalculated</small>}
                  {result && (
                    <Result
                      p={p}
                      a={result}
                      close={close}
                      planner={planner}
                      disabled={busy || editing}
                      apply={
                        latestTurn
                          ? (next) =>
                              ask(
                                (next.requestTop
                                  ? "Top " +
                                    next.requestTop +
                                    " " +
                                    (next.kind === "companies" ? "Companies" : "Rounds")
                                  : result.headline) +
                                  " · " +
                                  periodLabel(meta, next.f),
                                next,
                              )
                          : undefined
                      }
                    />
                  )}
                </>
              )}
            </section>
          );
        })}
        {busy && (
          <p className={s.busy} aria-hidden>
            Checking the selected records…
          </p>
        )}
      </div>
      <form className={s.composer} onSubmit={submit}>
        {editing ? (
          <div className={s.editing}>
            <small>Editing Question</small>
            <button type="button" className="txt" disabled={busy} onClick={cancelEdit}>
              Cancel Edit
            </button>
          </div>
        ) : (
          hints.length > 0 && (
            <div className={s.hints}>
              {hints.map((t) => (
                <button type="button" disabled={busy} key={t} onClick={() => ask(t, undefined, true)}>
                  {t}
                </button>
              ))}
            </div>
          )
        )}
        <div className={s.box}>
          <textarea
            ref={field}
            aria-label="Ask a Question"
            rows={1}
            spellCheck={false}
            autoComplete="off"
            placeholder={
              editing
                ? "Revise the question…"
                : follow
                  ? "Ask about the last answer…"
                  : "Ask about venture activity…"
            }
            maxLength={360}
            value={draft}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
            }}
          />
          <button type="submit" aria-label="Send Question" disabled={busy || !draft.trim()}>
            <Icon name="arrow" />
          </button>
        </div>
        <small title={prior ? context : undefined} data-opt-in={!!prior || available || undefined}>
          <span>
            {prior
              ? context
              : (meta.runId === "SYNTHETIC" ? "Synthetic Demo" : "PitchBook") + " · Through " + latest}
          </span>
          {prior && <FollowSwitch on={follow} toggle={setFollow} busy={busy} />}
          {available ? (
            <button
              className={s.ai}
              disabled={busy}
              type="button"
              aria-pressed={assisted}
              title="OpenAI can interpret eligible new questions via Vercel. Atlas calculates all figures. Disable to keep interpretation local."
              onClick={() => assist(!assisted)}
            >
              {assisted ? "AI Parsing On" : "AI Parsing Off"}
            </button>
          ) : (
            !prior && <span>Private Search</span>
          )}
        </small>
      </form>
    </dialog>
  );
}

function announce(a: Answer) {
  const { valuation, plan, now } = a;
  const amount =
    plan.kind === "pricing" && valuation
      ? (valuation.median === null ? "Unavailable" : fmtCap(valuation.median)) +
        " across " +
        num(valuation.pricedIds.length, "priced round")
      : ["drivers", "market", "rounds"].includes(plan.kind)
        ? fmtCap(now.cap) + " across " + num(now.n, plan.kind === "rounds" ? "round" : "deal")
        : "";
  return [a.headline, amount, a.scope, a.title, a.coverage, a.preliminary ? "Preliminary" : "", a.insight]
    .filter(Boolean)
    .join(". ");
}

function num(n: number, noun: string) {
  return fmtN(n) + " " + noun + (n === 1 ? "" : "s");
}

// Make the unit of the primary answer match the question. Universe totals
// are retained in the audit details when the answer is a sample statistic.
function Readout({ a }: { a: Answer }) {
  const { plan, valuation, now, then } = a;
  if (plan.kind === "pricing" && valuation) {
    const n = valuation.pricedIds.length;
    return (
      <div className={s.readout}>
        <strong className={s.big}>
          {valuation.median === null ? "Unavailable" : fmtCap(valuation.median)}
        </strong>
        <span>
          {fmtN(n)} of {num(now.n, "round")} with positive post-money values
        </span>
        {!!now.n && (
          <>
            <span className={s.track} aria-hidden>
              <span style={{ width: (100 * n) / now.n + "%" }} />
            </span>
            <small>
              {num(valuation.missing, "round")} without a positive value · {share(n, now.n)} coverage
            </small>
          </>
        )}
      </div>
    );
  }
  if (plan.kind === "investors" || plan.kind === "companies" || plan.kind === "flags") {
    return (
      <>
        <p className={s.insight}>{a.insight}</p>
        {plan.kind === "investors" && !plan.investorView && (
          <small>Full round amounts. Investor check sizes are unavailable.</small>
        )}
      </>
    );
  }
  if (plan.kind === "industries")
    return (
      <>
        <small>{a.comparison}</small>
        <p className={s.insight}>{a.insight}</p>
      </>
    );
  if (a.ratio)
    return (
      <>
        <div className={s.metrics}>
          <div>
            <strong>{fmtPct(a.ratio.fraction, 2)}</strong>
          </div>
        </div>
        <p className={s.insight}>{a.ratio.detail}</p>
      </>
    );
  const counts = plan.f.measure === "n" && plan.kind !== "rounds";
  const value = (v: typeof now, label: string) => (
    <div>
      {pair && <small>{label}</small>}
      <strong>{counts ? fmtN(v.n) : fmtCap(v.cap)}</strong>
      <span>
        {counts ? fmtCap(v.cap) + " in total financing" : num(v.n, plan.kind === "rounds" ? "round" : "deal")}
      </span>
    </div>
  );
  const pair = !!then && plan.kind !== "rounds";
  return (
    <>
      <div className={s.metrics}>
        {value(now, a.title)}
        {pair && value(then, a.comparison.split(" · ").at(-1)!)}
      </div>
      {plan.entityRole === "investor" && (
        <small>Full round sizes include all participants. Individual checks are unavailable.</small>
      )}
      {pair && <small>{a.comparison.split(" · ")[0]}</small>}
      <p className={s.insight}>{a.insight}</p>
    </>
  );
}

export function Result({ a, p, close, planner, apply, disabled }: ResultProps) {
  const [limit, more] = useState(a.limit ?? a.plan.take);
  const [saving, save] = useState(false);
  const max = a.lines.reduce((n, l) => Math.max(n, Math.abs(l.value), l.priorIds?.length ?? 0), 0) || 1;
  const signed = a.lines.some((x) => x.value < 0);
  const rows = a.plan.kind === "drivers" ? a.lines : a.lines.slice(0, limit);
  const link = (href: string) =>
    p.st.reviewSet ? href + "&reviews=" + encodeURIComponent(p.st.reviewSet) : href;
  const outbound = () => close(true);
  const go = (
    <Link className="btn primary" prefetch={false} onClick={outbound} href={link(a.href)}>
      {a.plan.people
        ? a.plan.kind === "investors"
          ? "Open Investors"
          : "Open Leadership"
        : a.limited
          ? "Open Source Market"
          : "Open Analysis"}
      <Icon name="arrow" />
    </Link>
  );
  const actions = (
    <>
      {!a.plan.people && <AnswerBrief a={a} p={p} close={outbound} />}
      <div className={s.actions}>
        {go}
        {!p.reviews && (
          <button className="txt" aria-expanded={saving} onClick={() => save(!saving)}>
            <Icon name="bookmark" />
            {saving ? "Cancel" : "Save Team View"}
          </button>
        )}
      </div>
      {saving && <SaveAnswer a={a} p={p} />}
    </>
  );
  const related = a.related ?? [];
  const hasSelection = !!a.plan.selected;
  const selectedSummary =
    num(a.selection.ids.length, "selected round") +
    (a.plan.selected && a.plan.selected.ids.length !== a.selection.ids.length
      ? " from " + fmtN(a.plan.selected.ids.length) + " originally selected"
      : " of " + fmtN(a.selection.matchedIds.length) + " matching");
  const ranking = !a.plan.people && a.plan.kind === "rounds" && a.plan.selected?.by === "rounds";
  const discovery = a.plan.kind === "companies" && !!a.plan.topic && !a.plan.entity;
  const listFirst =
    !!a.plan.people ||
    ranking ||
    !!a.plan.investorView ||
    discovery ||
    (!!a.plan.field && a.plan.kind === "rounds");
  const isList = a.plan.kind !== "market";
  function entry(row: Answer["lines"][number], i: number, near = false) {
    const width = (100 * Math.abs(row.value)) / max / (signed ? 2 : 1);
    const content = (
      <>
        <span className={s.item}>
          {ranking && !near && <small className={s.rank}>{String(i + 1).padStart(2, "0")}</small>}
          <b>{row.name}</b>
          {!near && <strong>{row.amount}</strong>}
          {row.link && <Icon name="right" />}
        </span>
        {row.priorIds && (
          <span aria-hidden className={s.comparison}>
            <span style={{ width: (row.value * 100) / max + "%" }} />
            <span style={{ width: (row.priorIds.length * 100) / max + "%" }} />
          </span>
        )}
        {!near && !row.priorIds && a.plan.kind !== "companies" && (
          <span className={s.track} aria-hidden data-both={signed || undefined}>
            <span
              style={{ width: width + "%", left: (signed ? (row.value < 0 ? 50 - width : 50) : 0) + "%" }}
              data-negative={row.value < 0 || undefined}
            />
          </span>
        )}
        <small>{row.detail}</small>
        {row.evidence && (!ranking || row.source) && <span className={s.quote}>{row.evidence}</span>}
      </>
    );
    return (
      <div key={i} className={s.entry}>
        {row.link ? (
          <Link prefetch={false} className={s.line} href={link(row.link)} onClick={outbound}>
            {content}
          </Link>
        ) : (
          <div className={s.line}>{content}</div>
        )}
        {row.people && (
          <>
            {row.people.map((person) => (
              <PersonalLinks key={person.name} person={person} named />
            ))}
            <LeadershipSources people={row.people} />
          </>
        )}
        <ClaimEvidence a={a} p={p} close={outbound} line={row} />
      </div>
    );
  }
  return (
    <article className={s.answer} data-split={isList || undefined} data-ranking={listFirst || undefined}>
      <div className={s.summary}>
        <AskScope
          a={a}
          records={p.data.history ?? p.data.deals ?? []}
          meta={p.data.meta}
          planner={planner}
          apply={apply}
          disabled={disabled}
        />
        {discovery ? (
          <>
            <h4 className={s.sr}>{a.headline}</h4>
            {a.now.n > 0 ? (
              <>
                <div className={s.ranked}>
                  <strong>{fmtCap(a.now.cap)}</strong>
                  <span>Recorded Capital</span>
                </div>
                <p className={s.insight}>{a.insight}</p>
              </>
            ) : (
              <h4>No Confirmed Matches</h4>
            )}
          </>
        ) : ranking ? (
          <>
            <h4 className={s.sr}>{a.headline}</h4>
            <div className={s.ranked}>
              <strong>{fmtCap(a.now.cap)}</strong>
              <span>{selectedSummary}</span>
            </div>
            <p className={s.insight}>{a.insight}</p>
          </>
        ) : (
          <>
            {hasSelection && !a.plan.people && !a.plan.investorView && (
              <div className={s.selection}>{selectedSummary}</div>
            )}
            <h4>{a.headline}</h4>
            {a.plan.people ? <p className={s.insight}>{a.insight}</p> : <Readout a={a} />}
          </>
        )}
        <AnswerEvidence a={a} p={p} close={outbound} />
        {!listFirst && actions}
      </div>
      {isList && (
        <div className={s.list}>
          {rows.length > 0 && (
            <>
              <h5>{a.plan.field ? "Source Matches" : a.label}</h5>
              {a.plan.investorView === "comparison" && (
                <div className={s.legend}>
                  <span>{a.title}</span>
                  <span>{a.comparison.split(" · ").at(-1)}</span>
                </div>
              )}
              {rows.map((row, i) => entry(row, i))}
              {a.lines.length > rows.length && (
                <button className="txt" onClick={() => more(limit + 10)}>
                  Show More · {fmtN(a.lines.length - rows.length)} Remaining
                </button>
              )}
            </>
          )}
          {!rows.length && !related.length && !discovery && (
            <p className={s.empty}>No matching records in this selection.</p>
          )}
          {related.length > 0 && (
            <div className={s.related}>
              <h5>Related Companies</h5>
              <p>
                These may be relevant, but the records do not confirm every criterion. Excluded from totals.
              </p>
              {related.map((row, i) => entry(row, i, true))}
            </div>
          )}
        </div>
      )}
      {listFirst && <div className={s.after}>{actions}</div>}
    </article>
  );
}
