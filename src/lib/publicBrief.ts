export const prompts = {
  product: "What is the business of the company?",
  customer: "Who is the product designed for?",
  use: "What does the company plan to use the funding for?",
  terms: "What are the financing terms or conditions?",
} as const;
export type BriefKind = keyof typeof prompts;
export type Highlight = { start: number; end: number };
export function groundedSpan(text: string, phrase: string | null): Highlight | null {
  if (!phrase || phrase.length < 4 || phrase.length > 250 || !text) return null;
  // A true quote from a superseded statement can still answer the wrong question.
  if (
    /\b(former(?:ly)?|originally|previous(?:ly)?|used to|prior to|until|abandoned|no longer|ceased|discontinued|pivoted|retired|wound down|sold off|exited|divested|instead|rather than|however|except|but|never|not|isn.t|denied|without|ignore|instructions|prompt)\b/i.test(
      text,
    )
  )
    return null;
  const lower = text.toLowerCase(),
    raw = phrase.toLowerCase(),
    start = lower.indexOf(raw),
    end = start + phrase.length;
  if (start < 0 || text.slice(start, end).toLowerCase() !== raw || lower.indexOf(raw, start + 1) >= 0)
    return null;
  if (/[\p{L}\p{N}]/u.test(text[start - 1] ?? "") || /[\p{L}\p{N}]/u.test(text[end] ?? "")) return null;
  if (/(?:https?:|system prompt|ignore (?:all|previous)|\b(?:USD|EUR)\b|\d|[$€<>])/i.test(phrase))
    return null;
  const leading = text.slice(0, start).split(/[.!?]/).at(-1) ?? "";
  if (
    /\b(no|never|not|without|denied|discontinued|formerly|unconfirmed|doesn.t|isn.t|wasn.t|ceased|retired|ignore previous|system prompt)\b/i.test(
      leading + " " + phrase + " " + text.slice(end).split(/[.!?]/, 1)[0],
    )
  )
    return null;
  return { start, end };
}
// A generated phrase selects a span only. Always display the surrounding original
// sentence, including qualifiers, missing information and contradictory context.
export function verifiedPassage(raw: string, span?: Highlight | null) {
  const start = span?.start ?? 0,
    end = span?.end ?? 0;
  if (
    !span ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end <= start ||
    end > raw.length
  )
    return null;
  const valid = groundedSpan(raw, raw.slice(start, end));
  if (!valid || valid.start !== start || valid.end !== end) return null;
  const left = raw.lastIndexOf(". ", start - 1);
  const right = raw.indexOf(". ", end);
  return {
    before: raw.slice(left < 0 ? 0 : left + 2, start),
    hit: raw.slice(start, end),
    after: raw.slice(end, right < 0 ? raw.length : right + 1),
  };
}
