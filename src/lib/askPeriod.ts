import type { Filters, Meta } from "./types";
import { monthLabel } from "./query";

export class AskError extends Error {}
const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const named =
  /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?:[ ,']+((?:19|20)\d{2}))?/gi;
const ym = (year: number, month: number) => year + "-" + String(month).padStart(2, "0");
export function periodLabel(meta: Meta, f: Pick<Filters, "from" | "to">) {
  const start = monthLabel(meta.months[f.from]);
  return f.from === f.to ? start : start + " – " + monthLabel(meta.months[f.to]);
}

// Calendar expressions are tied to the release, never the visitor's system clock.
export function askPeriod(meta: Meta, input: string, base: Filters) {
  const calendar = meta.months,
    last = calendar.length - 1;
  const latest = Number(meta.dataEnd.slice(0, 4));
  const currentMonth = Number(meta.dataEnd.slice(5));
  const first = calendar[0];
  if (
    /\d\s*[/.]\s*\d+\s*[/.]\s*\d|\b\d{1,2}\/\d{2,4}\b|\b\d{1,2}-\d{1,2}-(?:\d{2}|\d{4})\b|\b\d{4}-\d{2}-\d{1,2}\b|\b\d{1,2}(?:st|nd|rd|th)\b|\b(?:days?|weeks?|q[05-9])\b/.test(
      input,
    ) ||
    [...input.matchAll(named)].some(
      (m) =>
        /^\s+[0-3]?\d\b/.test(input.slice(m.index! + m[0].length)) ||
        /\b[0-3]?\d\s+$/.test(input.slice(0, m.index!)),
    )
  )
    throw new AskError("Use a full month or quarter. Daily and weekly totals are unavailable.");
  const invalid = () => {
    throw new AskError(
      "Choose complete months between " + monthLabel(first) + " and " + monthLabel(meta.dataEnd) + ".",
    );
  };
  function pick(label: string) {
    const index = calendar.indexOf(label);
    return index < 0 ? invalid() : index;
  }
  function read(s: string) {
    const namedMonths = Array.from(s.matchAll(named));
    const years = Array.from(s.matchAll(/\b(?:19|20)\d{2}\b/g), (m) => Number(m[0]));
    const lastYear = /\b(?:last|previous) year\b/i.test(s);
    if (lastYear && years.length) throw new AskError("Separate two periods with “vs”.");
    const quarter = s.match(/\bq([1-4])\b/i);
    // "November this year" is a single month. A bare "this year" is YTD.
    const thisPeriod = (namedMonths.length > 0 || !!quarter) && /\bthis year\b/i.test(s);
    if (thisPeriod && (lastYear || years.length)) throw new AskError("Separate two periods with “vs”.");
    const endYear = years.at(-1) ?? (lastYear ? latest - 1 : thisPeriod ? latest : undefined);
    const trailing =
      /\b(?:ltm|ttm|trailing (?:twelve|12) months?|past year|last (?:twelve|12) months?|rolling year)\b/i.test(
        s,
      );
    const ytd = /\b(?:ytd|year[ -]to[ -]date)\b/i.test(s) || (!thisPeriod && /\bthis year\b/i.test(s));
    const since =
      (/\b(?:since|starting in)\b/i.test(s) ||
        /\bfrom\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|q[1-4]|(?:19|20)\d{2})/i.test(s)) &&
      !/\b(to|until|through)\b/i.test(s);
    const dates = s.match(/\b(?:19|20)\d\d-\d\d\b/g) ?? [];
    if (
      dates.length > 2 ||
      (dates.length && namedMonths.length) ||
      (s.match(/\bq[1-4]\b/g)?.length ?? 0) > 1 ||
      (trailing && ytd) ||
      (quarter && (namedMonths.length || dates.length || years.length > 1 || trailing || ytd)) ||
      (namedMonths.length === 2 && (trailing || ytd)) ||
      (dates.length && (dates.length !== years.length || (dates.length === 2 && (trailing || ytd)))) ||
      (namedMonths.length === 1 && years.length > 1)
    )
      throw new AskError("Use one period, or separate two comparable periods with “vs”.");
    const length = s.match(
      /\b(?:past|trailing|last|latest|rolling|prior) (\d+|three|six|twelve) (months?|years?)\b/i,
    );
    let from = base.from,
      to = base.to,
      explicit = true;
    if (dates.length) {
      from = pick(dates[0]!);
      to = pick(dates.at(-1)!);
      if (dates.length === 2 && !/\b(?:to|through|until)\b/.test(s))
        throw new AskError("Use “through” for a range or “vs” for a comparison.");
    } else if (namedMonths.length) {
      if (namedMonths.length > 2)
        throw new AskError("Use one date range, or compare two equal periods with “vs”.");
      const resolve = (match: RegExpMatchArray) => {
        const m = months.indexOf(match[1].toLowerCase().slice(0, 3)) + 1;
        return pick(ym(Number(match[2] ?? endYear ?? latest - Number(m > currentMonth)), m));
      };
      from = resolve(namedMonths[0]);
      to = resolve(namedMonths.at(-1)!);
      if (namedMonths.length === 2 && !/(?:\bto\b|\bthrough\b|\buntil\b|[-–—])/i.test(s))
        throw new AskError("Use “vs” to compare two months or “through” for one continuous range.");
    } else if (quarter) {
      const m = Number(quarter[1]) * 3;
      const y = endYear ?? latest - Number(m > currentMonth);
      from = pick(ym(y, m - 2));
      to = pick(ym(y, m));
    } else if (/\b(?:last|most recent|latest) (?:full )?quarter\b/.test(s)) {
      to = last - (currentMonth % 3);
      from = to - 2;
    } else if (years.length) {
      if (years.length > 2 || (years.length === 2 && !/\b(?:to|until|through)\b|\d{4}[-–—]\d{4}/.test(s)))
        throw new AskError("Use “vs” to compare years or “through” for one continuous range.");
      from = pick(ym(years[0], 1));
      to = endYear === latest ? last : pick(ym(endYear!, 12));
    } else if (lastYear) {
      from = pick(ym(latest - 1, 1));
      to = pick(ym(latest - 1, 12));
    } else if (/\b(?:this|latest|last|most recent) month\b/i.test(s)) from = to = last;
    else if (
      /\b(?:all time|all years|all periods|full history|entire history|since inception|all history|ever)\b/i.test(
        s,
      )
    ) {
      from = 0;
      to = last;
    } else if (trailing || length || ytd) to = last;
    else explicit = false;
    if (since && explicit) to = last;
    if (trailing || length) {
      const count = length
        ? Number(({ three: "3", six: "6", twelve: "12" } as Record<string, string>)[length[1]] ?? length[1]) *
          (length[2].startsWith("year") ? 12 : 1)
        : 12;
      from = to - count + 1;
    }
    if (since && (trailing || length || ytd))
      throw new AskError("Choose a single date range or a trailing window.");
    if (ytd) {
      if (!namedMonths.length && !dates.length) to = pick(ym(endYear ?? latest, currentMonth));
      from = pick(calendar[to].slice(0, 4) + "-01");
    }
    if (from < 0 || from > to || to > last || !Number.isInteger(from)) invalid();
    return { from, to, explicit };
  }

  const [now, previous, extra] = input
    .toLowerCase()
    .split(/\s+(?:vs\.?|versus|compared (?:with|to)|against)\s+/);
  if (extra) throw new AskError("Compare two periods at a time.");
  const a = read(now);
  const size = a.to - a.from + 1;
  let compareFrom = a.explicit ? (size < 12 ? a.from - 12 : undefined) : base.compareFrom;
  if (previous) {
    const b = read(previous);
    if (b.explicit) {
      if (!a.explicit || b.to >= a.from || b.to - b.from + 1 !== size)
        throw new AskError(
          "Use two equal, non-overlapping periods with the newer one first. For LTM, try the same ending month a year earlier.",
        );
      compareFrom = b.from;
    } else if (!/\b(?:previous|prior|last|year ago)\b/.test(previous))
      throw new AskError("Choose two dates to compare, or ask about one market at a time.");
  }
  if (
    previous &&
    read(previous).explicit &&
    /\b(?:mom|yoy|year over year|year on year|month over month)\b/.test(input)
  )
    throw new AskError("Give the two periods or specify a comparison rule, one at a time.");
  if (
    /\b(?:mom|month (?:on|over) month|previous period|prior period|previous month|prior month)\b/.test(input)
  ) {
    if (size !== 1 && /\b(?:mom|previous month|prior month|month (?:on|over) month)\b/.test(input))
      throw new AskError(
        "Month-over-month growth requires a single month. Choose one month or use the year-over-year comparison.",
      );
    compareFrom = undefined;
  }
  if (/\b(?:qoq|quarter (?:on|over) quarter|previous quarter|prior quarter)\b/.test(input)) {
    if (size !== 3 || Number(calendar[a.from].slice(5)) % 3 !== 1)
      throw new AskError("Choose one complete calendar quarter for a quarter-over-quarter comparison.");
    compareFrom = undefined;
  }
  if (/\b(?:yoy|year over year|year on year|year ago)\b/.test(input)) {
    if (size > 12) throw new AskError("Choose at most 12 months for year-over-year growth.");
    compareFrom = a.from - 12;
  }
  return { ...base, from: a.from, to: a.to, compareFrom };
}
