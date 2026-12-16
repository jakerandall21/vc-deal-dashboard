// PitchBook's Series is a separate field on individual rounds. Never
// approximate a missing label using stage, round number or synopsis.
export function validSeries(label: unknown): label is string {
  return typeof label === "string" && /^Series (?:[A-Z]{1,3}[1-9]?|[1-9])$/.test(label);
}

export function publishedSeries(rows: readonly { series?: string | null }[]) {
  return [...new Set(rows.map((d) => d.series).filter(validSeries))].sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  );
}

// Leave unsupported qualifiers intact for refusal, never for text retrieval.
export function seriesTerm(input: string) {
  const all = /\ball series\b/i.test(input);
  const phrase = /\bseries[\s-]+([a-z][1-9]?|([a-z])\2\2?|[1-9])\b/gi;
  const terms = Array.from(input.matchAll(phrase));
  if (!all && !/\bseries\b/i.test(input)) return { label: undefined, rest: input };
  if (all && !terms.length && !/\bseries\b/i.test(input.replace(/\ball series\b/i, "")))
    return { label: null, rest: input.replace(/\ball series\b/i, " ") };
  if (
    terms.length !== 1 ||
    /\b(?:pre|post|before|after|excluding|except|without)[ -]+series\b/i.test(input) ||
    /\bseries[ -]+[a-z0-9]+(?:\s*[/+&-]|\s*,?\s+(?:or|and|vs|through|to)\s+(?:series\s+)?[a-z]\d?\b|\s*,\s*[a-z]\d?\b)/i.test(
      input,
    )
  )
    return null;
  const rest = input.replace(phrase, " ").replace(/\s+/g, " ").trim();
  if (/\bseries\b/i.test(rest)) return null;
  return { label: "Series " + terms[0][1].toUpperCase(), rest };
}
