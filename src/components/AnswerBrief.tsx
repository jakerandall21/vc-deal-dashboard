import { useState } from "react";
import Link from "next/link";
import { type Answer, dealLink } from "@/lib/ask";
import { retrievalMode } from "@/lib/answerWithSearch";
import { prompts, locateEvidence, type BriefKind, type Highlight } from "@/lib/publicBrief";
import { companyKey } from "@/lib/research";
import { fmtDate } from "@/lib/format";
import type { Deal } from "@/lib/types";
import { type Props, Icon } from "./Atlas";
import s from "./AnswerBrief.module.css";

const questions: Record<BriefKind, string> = {
  product: "Product",
  customer: "Customers",
  use: "Use of Funds",
  terms: "Round Terms",
};
const fields = (kind: BriefKind) => (kind === "product" || kind === "customer" ? "desc" : "synopsis");
type Result = { kind: BriefKind; spans?: Array<Highlight | null>; busy?: boolean };
function cited(a: Answer, p: Props) {
  const eligible = new Set(a.selection.ids);
  const rows = new Map((p.data.history ?? p.data.deals)?.map((d) => [d.id, d]));
  const unique = new Map<string, Deal>();
  for (const line of a.lines) {
    const source = [line.source?.id, ...(line.ids ?? [])].find((id) => id && eligible.has(id));
    const d = source && rows.get(source);
    if (d && !unique.has(companyKey(d))) unique.set(companyKey(d), d);
    if (unique.size === 3) break;
  }
  return [...unique.values()];
}

export function AnswerBrief({ a, p, close }: { a: Answer; p: Props; close: () => void }) {
  const [result, set] = useState<Result>();
  const mode = retrievalMode(a);
  const rows = ["companies", "rounds", "drivers", "flags"].includes(a.plan.kind) ? cited(a, p) : [];
  async function read(kind: BriefKind) {
    if (result?.busy) return;
    set({ kind, busy: true });
    const { release } = a.selection;
    const ids = rows.map((d) => d.id);
    try {
      if (release === "SYNTHETIC") throw Error();
      const r = await fetch("/api/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(14000),
        body: JSON.stringify({ release, kind, ids }),
      });
      if (!r.ok) throw Error();
      const data = await r.json();
      if (
        data.kind !== kind ||
        data.release !== release ||
        !Array.isArray(data.sources) ||
        data.sources.length !== rows.length ||
        rows.some((d, i) => data.sources[i]?.id !== d.id)
      )
        throw Error();
      set({ kind, spans: data.sources.map((x: { span: Highlight | null }) => x.span) });
    } catch {
      set({ kind });
    }
  }
  const field = result && fields(result.kind);
  return (
    <>
      {mode !== "exact" && (
        <p className={s.note}>
          <strong>{mode === "hybrid" ? "Semantic + Keyword Search" : "Keyword + Concept Search"}</strong>
          {mode === "local" && " · Full-text embeddings unavailable."} Product matches use current
          descriptions and tags. They do not establish past capabilities or a customer relationship.
        </p>
      )}
      {!!rows.length && (
        <details className={s.brief}>
          <summary>
            <Icon name="right" />
            Ask the Sources
          </summary>
          <p>
            Review one cited round per company{rows.length === 3 ? " for the first three companies" : ""}.
            Highlights locate text for review. Read the full passage for context.
          </p>
          <div className={s.controls}>
            {(Object.keys(questions) as BriefKind[]).map((k) => (
              <button
                key={k}
                type="button"
                disabled={result?.busy}
                aria-pressed={result?.kind === k}
                onClick={() => void read(k)}
              >
                {questions[k]}
              </button>
            ))}
          </div>
          {result && field && (
            <div aria-live="polite" aria-busy={result.busy}>
              <strong>{prompts[result.kind]}</strong>
              {result.busy ? (
                <p>Reading the original records…</p>
              ) : (
                <>
                  {!result.spans && <p>Highlighting unavailable. Showing original source text.</p>}
                  {rows.map((d, i) => {
                    const text = d[field] ?? "";
                    const span = result.spans && locateEvidence(text, result.kind, result.spans[i]);
                    const href =
                      dealLink(p.data.meta, a.plan, d, a.selection.excludedIds) +
                      (p.st.reviewSet ? "&reviews=" + encodeURIComponent(p.st.reviewSet) : "");
                    return (
                      <section key={d.id}>
                        <Link prefetch={false} href={href} onClick={close}>
                          {d.company} <Icon name="right" />
                        </Link>
                        <small>
                          {fmtDate(d.date)} ·{" "}
                          {field === "desc" ? "Company Description" : "Financing Synopsis"} · {d.id}
                          {span && " · " + span.method}
                        </small>
                        {span ? (
                          <blockquote>
                            {text.slice(0, span.start)}
                            <mark>{text.slice(span.start, span.end)}</mark>
                            {text.slice(span.end)}
                          </blockquote>
                        ) : text ? (
                          <>
                            {result.spans && <p>No verified highlight for this question.</p>}
                            <blockquote>{text}</blockquote>
                          </>
                        ) : (
                          <p>This record has no {field === "desc" ? "description" : "financing synopsis"}.</p>
                        )}
                      </section>
                    );
                  })}
                  {result.spans && (
                    <small>
                      FLAN-T5 Small + Source Wording · Extract v2 · {a.selection.release} · Highlights do not
                      change the selection or totals.
                    </small>
                  )}
                </>
              )}
            </div>
          )}
        </details>
      )}
    </>
  );
}
