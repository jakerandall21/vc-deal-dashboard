import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Icon, download, type Props } from "./Atlas";
import { answer, scopeName, type Answer } from "@/lib/ask";
import { startingPlan } from "@/lib/askPlan";
import { AskError, periodLabel } from "@/lib/askPeriod";
import { fmtCap, fmtN } from "@/lib/format";
import { monthLabel } from "@/lib/query";
import { saveView } from "@/lib/research";
import { useTeam } from "./useTeam";
import s from "./AskAtlas.module.css";

export type Turn = { question: string; result?: Answer; error?: string };
type PropsAsk = {
  p: Props;
  initial: string;
  chat: Turn[];
  update: (items: Turn[]) => void;
  close: () => void;
};
type ResultProps = { a: Answer; p: Props; close: () => void };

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

export function AskAtlas({ p, chat, update, initial, close }: PropsAsk) {
  const { meta } = p.data;
  const base = startingPlan(
    p.st.f,
    p.st.lens,
    p.st.view === "explore" && p.st.chart === "themes" && !p.st.without ? p.st.topic : p.st.theme,
    p.st.segment,
  );
  const [draft, type] = useState("");
  const [busy, wait] = useState(false);
  const [expanded, expand] = useState(-1);
  const field = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const first = useRef(false);
  const prior = chat
    .slice()
    .reverse()
    .find((t) => t.result)?.result;
  const last = chat.at(-1);
  const current = prior?.plan ?? base;
  const latest = monthLabel(meta.dataEnd);
  const examples = [
    ["What drove the change in funding?", "Compare the selected periods"],
    ["Which industries gained share with fewer deals?", "Screen for shifts in capital"],
    ["Who led the most AI rounds?", "Rank investors by financing count"],
    ["Find companies building insurance software", "Search company and deal descriptions"],
  ];
  function ask(value: string) {
    const question = value.trim();
    if (!question || busy) return;
    wait(true);
    type("");
    expand(-1);
    requestAnimationFrame(() =>
      setTimeout(() => {
        if (!dialog.current?.open) return;
        const turn: Turn = { question };
        try {
          turn.result = answer(p.data, p.gaps, base, question, prior?.plan);
        } catch (error) {
          turn.error =
            error instanceof AskError
              ? error.message
              : "I couldn’t verify this answer. Try a simpler selection or check Methods.";
        }
        update([...chat.slice(-11), turn]);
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
  }, [last]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    ask(draft);
  };
  return (
    <dialog
      className={s.drawer}
      aria-label="Ask Atlas"
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current && e.clientX < dialog.current.getBoundingClientRect().left) close();
      }}
    >
      <div className={s.top}>
        <h2>
          <AskMark />
          Ask Atlas
        </h2>
        {chat.length > 0 && (
          <button
            className="txt"
            disabled={busy}
            onClick={() => {
              update([]);
              type("");
              expand(-1);
              field.current?.focus();
            }}
          >
            New Chat
          </button>
        )}
        <button className="icon" aria-label="Close Ask Atlas" onClick={close}>
          ×
        </button>
      </div>
      <div className={s.scroll} ref={scroller}>
        {!chat.length && !busy && (
          <section className={s.intro}>
            <small>Current Market</small>
            <h3>{scopeName(meta, base)}</h3>
            <p>{periodLabel(meta, base.f)} · USD</p>
            <div className={s.examples}>
              {examples.map(([question, hint]) => (
                <button key={question} onClick={() => ask(question)}>
                  <span>
                    {question}
                    <small>{hint}</small>
                  </span>
                  <Icon name="right" />
                </button>
              ))}
            </div>
            <p>
              Search monthly totals, $100M+ rounds and company descriptions. Follow-ups keep the last
              selection. Your chat stays in this tab.
            </p>
          </section>
        )}
        {chat.map(({ question, result, error }, i) => {
          const latestTurn = i === chat.length - 1;
          return (
            <section className={s.turn} key={i + question} data-latest={latestTurn || undefined}>
              {latestTurn ? (
                <h3>{question}</h3>
              ) : (
                <button
                  aria-expanded={expanded === i}
                  className={s.earlier}
                  onClick={() => expand(expanded === i ? -1 : i)}
                >
                  {question}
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
                  {result && <Result p={p} a={result} close={close} />}
                </>
              )}
            </section>
          );
        })}
        {busy && <p role="status">Checking the selected records…</p>}
      </div>
      <form className={s.composer} onSubmit={submit}>
        {chat.length > 0 && (
          <div className={s.hints}>
            {(last?.result?.suggestions ?? ["Show the largest rounds", "What drove the change in funding?"])
              .slice(0, 2)
              .map((t) => (
                <button type="button" disabled={busy} key={t} onClick={() => ask(t)}>
                  {t}
                </button>
              ))}
          </div>
        )}
        <div className={s.box}>
          <textarea
            ref={field}
            aria-label="Ask a Question"
            rows={2}
            spellCheck={false}
            autoComplete="off"
            placeholder={chat.length ? "Ask a follow-up…" : "Ask about venture activity…"}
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
        <small>
          {prior
            ? scopeName(meta, current) + " · " + periodLabel(meta, current.f)
            : "PitchBook · Through " + latest}{" "}
          · Private Search
        </small>
      </form>
    </dialog>
  );
}

function Result({ a, p, close }: ResultProps) {
  const [limit, more] = useState(a.limit ?? a.plan.take);
  const [saving, save] = useState(false);
  const max = Math.max(1, ...a.lines.map((x) => Math.abs(x.value)));
  const signed = a.lines.some((x) => x.value < 0);
  const rows = a.plan.kind === "drivers" ? a.lines : a.lines.slice(0, limit);
  const link = (href: string) =>
    p.st.reviewSet ? href + "&reviews=" + encodeURIComponent(p.st.reviewSet) : href;
  return (
    <article className={s.answer}>
      <div className={s.scope}>
        {a.scope} · {a.coverage}
        {a.preliminary && <b>Preliminary</b>}
      </div>
      <h4 role="status">{a.headline}</h4>
      <div className={s.metrics}>
        <div>
          <small>{a.title}</small>
          <strong>{fmtCap(a.now.cap)}</strong>
          <span>
            {fmtN(a.now.n)} {a.now.n === 1 ? "deal" : "deals"}
          </span>
        </div>
        {a.then && (
          <div>
            <small>{a.comparison.split(" · ").at(-1)}</small>
            <strong>{fmtCap(a.then.cap)}</strong>
            <span>
              {fmtN(a.then.n)} {a.then.n === 1 ? "deal" : "deals"}
            </span>
          </div>
        )}
      </div>
      <small>
        {a.comparison.split(" · ")[0]}
        {a.plan.kind === "pricing" || a.plan.kind === "flags" ? " · Financing Universe" : ""}
      </small>
      <p>{a.insight}</p>
      <h5>{a.label}</h5>
      {rows.map((row, i) => {
        const width = (100 * Math.abs(row.value)) / max / (signed ? 2 : 1);
        const content = (
          <>
            <span className={s.item}>
              <b>{row.name}</b>
              <strong>{row.amount}</strong>
              {row.link && <Icon name="right" />}
            </span>
            <span className={s.track} aria-hidden data-both={signed || undefined}>
              <span
                style={{ width: width + "%", left: (signed ? (row.value < 0 ? 50 - width : 50) : 0) + "%" }}
                data-negative={row.value < 0 || undefined}
              />
            </span>
            <small>{row.detail}</small>
            {row.evidence && <span className={s.quote}>{row.evidence}</span>}
          </>
        );
        return row.link ? (
          <Link key={i} prefetch={false} className={s.line} href={link(row.link)} onClick={close}>
            {content}
          </Link>
        ) : (
          <div className={s.line} key={i}>
            {content}
          </div>
        );
      })}
      {!rows.length && <p>No matching records in this selection.</p>}
      {a.lines.length > rows.length && (
        <button className="txt" onClick={() => more(limit + 10)}>
          Show More · {fmtN(a.lines.length - rows.length)} Remaining
        </button>
      )}
      <details className={s.sources}>
        <summary>Sources & Calculation</summary>
        <p>{a.basis}</p>
        <dl>
          {a.facts.map(([label, value], i) => (
            <div key={i}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <button
          className="txt"
          onClick={() =>
            download(
              [
                [
                  "Result",
                  "Value",
                  "Unit",
                  "Measure",
                  "Detail",
                  "Evidence",
                  "Deal IDs",
                  "Release",
                  "Market",
                  "Period",
                  "Comparison",
                  "Coverage",
                ],
                ...a.lines.map((x) => [
                  x.name,
                  x.value,
                  a.plan.kind === "investors"
                    ? "Rounds"
                    : a.plan.kind === "industries"
                      ? "Percentage Points"
                      : ["market", "drivers"].includes(a.plan.kind) && a.plan.f.measure === "n"
                        ? "Deals"
                        : "USD Millions",
                  a.label,
                  x.detail,
                  x.evidence ?? "",
                  x.ids?.join(" ") ?? "",
                  p.data.meta.runId,
                  a.scope,
                  a.title,
                  a.comparison,
                  a.coverage,
                ]),
              ],
              "atlas-answer-" + p.data.meta.runId,
            )
          }
        >
          Export Results <Icon name="export" />
        </button>
      </details>
      <div className={s.actions}>
        <Link className="btn primary" prefetch={false} onClick={close} href={link(a.href)}>
          {a.limited ? "Open Source Market" : "Open Analysis"}
          <Icon name="arrow" />
        </Link>
        {!a.limited && !p.reviews && (
          <button className="txt" onClick={() => save(!saving)}>
            <Icon name="bookmark" />
            {saving ? "Cancel" : "Save Team View"}
          </button>
        )}
      </div>
      {saving && <Save a={a} p={p} />}
    </article>
  );
}

function Save({ a, p }: Omit<ResultProps, "close">) {
  const team = useTeam(true);
  const [space, select] = useState(p.st.space || "team");
  const [name, rename] = useState("");
  const { meta } = p.data;
  const view = saveView(name, a.href.slice(2), meta, a.plan.f, false);
  return (
    <form
      className={s.save}
      onSubmit={async (e) => {
        e.preventDefault();
        if (await team.edit({ type: "save", space, view }, "Saved to the team workspace.")) rename("");
      }}
    >
      <label>
        Workspace
        <select value={space} onChange={(e) => select(e.target.value)}>
          {team.data?.spaces
            .filter((x) => !x.archived)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </select>
      </label>
      <label>
        View Name
        <input
          maxLength={55}
          value={name}
          onChange={(e) => rename(e.target.value)}
          placeholder="Name the Analysis"
        />
      </label>
      <p>Shares the analysis and fixed dates. Your chat stays in this tab.</p>
      <button className="btn primary" disabled={!team.data || team.disabled || !name.trim()}>
        Save to Team
      </button>
      {team.error && (
        <p role="alert">
          {team.error}{" "}
          <button className="txt" type="button" onClick={() => void team.refresh()}>
            Refresh
          </button>
        </p>
      )}
      {team.notice && <p role="status">{team.notice}</p>}
    </form>
  );
}
