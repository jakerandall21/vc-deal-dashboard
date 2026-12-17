"use client";

import Script from "next/script";
import { ChatKit, useChatKit } from "@openai/chatkit-react";
import { useState, useRef, useEffect, useEffectEvent } from "react";
import { scopeName } from "@/lib/ask";
import { periodLabel } from "@/lib/askPeriod";
import type { Plan } from "@/lib/askPlan";
import { latestAnswer, runTurn, type Turn } from "@/lib/atlasConversation";
import { chatTransport } from "@/lib/chatkit";
import { AskMark, baseFor, FollowSwitch, Result, type PropsAsk } from "./AskAtlas";
import s from "./AskAtlas.module.css";

type Props = PropsAsk & {
  domainKey: string;
  fallback: (question: string, failed: boolean, follow?: boolean) => void;
};
const prompts = [
  {
    label: "Largest Series A Rounds Last Year",
    prompt: "What are the ten largest Series A rounds from last year?",
  },
  {
    label: "Repeat Investors in the Top 10",
    prompt: "Top 10 rounds then which investors appeared multiple times?",
  },
  { label: "Companies Processing Payments", prompt: "Find companies building payment processing" },
  { label: "What Moved the Market?", prompt: "What drove the change in funding?" },
];

export default function ChatResearch(props: Props) {
  const { chat, p, initial, update, close, assist, assisted } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const detail = useRef<HTMLElement>(null);
  const sourceButton = useRef<HTMLButtonElement>(null);
  const [editing, edit] = useState(false);
  const history = editing ? chat.slice(0, -1) : chat;
  const [epoch, reload] = useState(0);
  const [pending, setPending] = useState(false);
  const [shown, show] = useState<Turn>();
  const answer = shown?.result;
  const latest = history.at(-1);
  const prior = latestAnswer(history);
  const [follow, setFollow] = useState(false);
  const current = follow && prior ? prior.plan : baseFor(p);
  const { meta } = p.data;
  const editable =
    latest &&
    latest.planner !== "controls" &&
    latest.question !== "Saved Answer" &&
    !latest.question.startsWith("Saved Answer · ");
  function back() {
    show(undefined);
    requestAnimationFrame(() => sourceButton.current?.focus());
  }
  const active = useRef(false);
  useEffect(() => {
    const node = dialog.current!;
    const prev = document.activeElement;
    active.current = true;
    node.showModal();
    return () => {
      active.current = false;
      node.close();
      if (prev instanceof HTMLElement) prev.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (answer && detail.current) {
      detail.current.scrollTop = 0;
      detail.current.focus({ preventScroll: true });
    }
  }, [answer]);
  function reset(next: Turn[], revise = false) {
    if (pending) return;
    show(undefined);
    setFollow(false);
    edit(revise);
    if (!revise) update(next);
    reload((n) => n + 1);
  }
  async function adjust(plan: Plan) {
    if (pending || latest !== shown) return;
    setPending(true);
    const question =
      (plan.requestTop
        ? "Top " + plan.requestTop + " " + (plan.kind === "companies" ? "Companies" : "Rounds")
        : (answer?.headline ?? "Updated Filters")) +
      " · " +
      periodLabel(meta, plan.f);
    const [turn] = await runTurn(p.data, p.gaps, baseFor(p), chat, question, assisted, plan);
    if (!active.current) return;
    setPending(false);
    reset([...chat, turn].slice(-12));
    show(turn.result ? turn : undefined);
  }
  return (
    <dialog
      className={s.drawer + " " + s.research}
      ref={dialog}
      aria-label="Ask Atlas"
      data-details={!!answer || undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (answer) back();
        else close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) {
          const box = dialog.current.getBoundingClientRect();
          if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
            close();
        }
      }}
    >
      <div className={s.top}>
        <h2>
          <AskMark /> Ask Atlas
        </h2>
        {chat.length > 0 && (
          <>
            <button
              disabled={pending}
              className="txt"
              onClick={() => reset(editing ? chat : chat.slice(0, -1))}
            >
              {editing ? "Cancel Edit" : "Undo"}
            </button>
            <button disabled={pending} className="txt" onClick={() => reset([])}>
              New Chat
            </button>
          </>
        )}
        <button className={s.x} aria-label="Close Ask Atlas" onClick={() => close()}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="1.7"
            aria-hidden
          >
            <path d="M5 5l14 14M5 19L19 5" />
          </svg>
        </button>
      </div>
      <div className={s.panes}>
        <section className={s.conversation} aria-label="Conversation">
          <div className={s.cut}>
            <div>
              <strong>
                {follow ? "Last Answer" : "Dashboard"} · {scopeName(meta, current)}
              </strong>
              <small>{periodLabel(meta, current.f)} · USD</small>
            </div>
            {prior && <FollowSwitch on={follow} toggle={setFollow} busy={pending} />}
            {latest?.result && (
              <button ref={sourceButton} type="button" className="txt" onClick={() => show(latest)}>
                Sources
              </button>
            )}
          </div>
          <Conversation
            key={epoch}
            {...props}
            initial={epoch === 0 ? initial : ""}
            chat={history}
            follow={follow}
            update={(next) => {
              setFollow(false);
              edit(false);
              update(next);
            }}
            fallback={(q, failed, requested) => {
              if (editing && q) update(history);
              props.fallback(q, failed, requested);
            }}
            draft={editing ? (chat.at(-1)?.question ?? "") : ""}
            open={show}
            busy={setPending}
          />
          <div className={s.controlStrip}>
            {editing && <span>Editing Last Question</span>}
            {!editing && editable && (
              <button disabled={pending} onClick={() => reset(chat, true)}>
                Edit Last Question
              </button>
            )}
            {!chat.length && <span>Individual rounds start at $100M</span>}
            {process.env.NEXT_PUBLIC_ATLAS_PLANNER === "1" && meta.runId !== "SYNTHETIC" && (
              <button
                disabled={pending}
                aria-pressed={assisted}
                onClick={() => assist(!assisted)}
                title="Allow OpenAI to interpret eligible financial questions. Atlas verifies the numbers."
              >
                {assisted ? "AI Parsing On" : "AI Parsing Off"}
              </button>
            )}
            <button disabled={pending} onClick={() => props.fallback("", false)}>
              Standard View
            </button>
          </div>
        </section>
        {answer && (
          <section ref={detail} className={s.details} aria-label="Answer Details" tabIndex={-1}>
            <div className={s.detailHeader}>
              <button className="txt" onClick={back}>
                Back to Chat
              </button>
              <small>{shown === latest ? "Current Answer" : "Earlier Answer"}</small>
            </div>
            <div className={s.detailQuestion}>{shown.question}</div>
            <Result
              key={chat.indexOf(shown)}
              a={answer}
              p={p}
              close={close}
              planner={shown.planner}
              disabled={pending}
              apply={!editing && shown === latest ? adjust : undefined}
            />
          </section>
        )}
      </div>
    </dialog>
  );
}

function Conversation({
  chat,
  p,
  initial,
  draft,
  follow,
  domainKey,
  assisted,
  update,
  fallback,
  open,
  busy,
}: Props & { draft: string; follow: boolean; open: (turn?: Turn) => void; busy: (value: boolean) => void }) {
  const [url] = useState(() => window.location.origin + "/api/chatkit");
  const [session] = useState(() => chatTransport(url, chat));
  const [connected, ready] = useState(false);
  const start = useRef(false);
  const pending = useRef(initial);
  const shortcut = useRef<{ question: string; follow: boolean } | null>(null);
  const pendingFollow = useRef(false);
  const live = useRef(true);
  const fail = () => {
    if (!live.current) return;
    live.current = false;
    session.cancel();
    fallback(pending.current, true, pendingFollow.current);
  };
  const kit = useChatKit({
    api: {
      url,
      domainKey,
      fetch: async (input, init) =>
        session.respond(
          input,
          init,
          async (question, history) => {
            pending.current = question;
            pendingFollow.current =
              shortcut.current?.question === question ? shortcut.current.follow : follow;
            shortcut.current = null;
            busy(true);
            open(undefined);
            return runTurn(
              p.data,
              p.gaps,
              baseFor(p),
              history,
              question,
              assisted,
              undefined,
              pendingFollow.current,
            );
          },
          (turns) => {
            if (!live.current) return;
            pending.current = "";
            pendingFollow.current = false;
            update(turns);
            busy(false);
          },
        ),
    },
    initialThread: session.initialThread,
    history: { enabled: false },
    header: { enabled: false },
    frameTitle: "Ask Atlas Conversation",
    theme: {
      colorScheme: "light",
      density: "compact",
      radius: "round",
      typography: { baseSize: 16, fontFamily: "Inter, Arial, sans-serif" },
      color: {
        accent: { primary: "#005847", level: 2 },
        grayscale: { hue: 159, tint: 2 },
        surface: { background: "#fafaf6", foreground: "#ffffff" },
      },
    },
    threadItemActions: { feedback: false, retry: false },
    composer: { placeholder: "Ask Atlas…", attachments: { enabled: false } },
    startScreen: { greeting: "Explore Venture Activity", prompts },
    widgets: {
      onAction: async (action, item) => {
        const turn = session.resolve(item.id);
        if (!turn || !live.current) return;
        if (action.type === "atlas.details" && turn.result) open(turn);
        const question =
          action.type === "atlas.supported"
            ? turn.supported
            : action.type === "atlas.follow"
              ? turn.result?.suggestions[0]
              : undefined;
        if (!question) return;
        if (turn === chat.at(-1)) {
          shortcut.current = { question, follow: action.type === "atlas.follow" };
          try {
            await kit.sendUserMessage({ text: question });
          } catch {
            shortcut.current = null;
            fail();
          }
        }
      },
    },
    onReady: () => {
      if (!session.initialThread) ready(true);
    },
    onThreadLoadEnd: ({ threadId }) => {
      if (threadId === session.initialThread) ready(true);
    },
    onResponseEnd: () => {
      if (live.current) busy(false);
    },
    onError: () => fail(),
  });
  const unavailable = useEffectEvent(fail);
  useEffect(() => {
    live.current = true;
    const timeout = window.setTimeout(() => {
      if (!start.current) unavailable();
    }, 12000);
    return () => {
      live.current = false;
      clearTimeout(timeout);
      session.cancel();
    };
  }, [session]);
  const begin = useEffectEvent(async () => {
    try {
      if (initial) await kit.sendUserMessage({ text: initial });
      else {
        if (draft) await kit.setComposerValue({ text: draft });
        await kit.focusComposer();
      }
    } catch {
      fail();
    }
  });
  useEffect(() => {
    if (!connected || start.current) return;
    start.current = true;
    void begin();
  }, [connected]);
  return (
    <div className={s.kitFrame} aria-busy={!connected}>
      <Script
        src="https://cdn.platform.openai.com/deployments/chatkit/chatkit.js"
        strategy="afterInteractive"
        onError={fail}
      />
      <ChatKit className={s.kit} control={kit.control} />
      {!connected && (
        <div role="status" className={s.connecting}>
          <AskMark />
          Opening Ask Atlas…
        </div>
      )}
    </div>
  );
}
