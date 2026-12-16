import { issuerLinks } from "./evidence";
import { financingContext } from "./financing";
import { disclosureFor } from "./publicResearch";
import { totalRows, equal, sum } from "./ledger";
import type { Deal } from "./types";

export const flags = {
  commitment: "Commitment",
  debt: "Debt or Credit",
  estimate: "Estimated Size",
} as const;
export type Flag = keyof typeof flags;

// Only apply a structured disclosure to a matching whole-round USD statement.
// Related checks, earlier announcements and credit facilities are never added to size.
export function capitalIndex(history: Deal[]) {
  const links = issuerLinks(history);
  return new Map(
    history.map((d) => {
      const sources = (links.get(d.id) ?? []).filter(
        (a) => !a.component && !a.qualifier && !a.currency && Math.abs(a.amount - d.size) < 0.01,
      );
      const context = financingContext(d, []);
      const disclosed = sources.map(disclosureFor);
      const commitment = disclosed.some((x) => x?.category === "Commitment");
      const credit = disclosed.some((x) => x?.category === "Credit");
      const keywords = context.mentions.map((x) => x.label);
      const signals = {
        commitment: commitment || keywords.includes("Commitment"),
        debt: credit || keywords.includes("Debt"),
        estimate: !!d.est,
      };
      const debtText = context.components
        .filter((c) => !c.equity && !/secondary/i.test(c.text) && c.amount <= d.size)
        .map((c) => c.text);
      const labels = [
        commitment ? "Issuer Commitment" : signals.commitment ? "Commitment Mention" : null,
        debtText.length
          ? "Debt Amount Mentioned"
          : credit
            ? "Issuer Credit Disclosure"
            : signals.debt
              ? "Debt Mention"
              : null,
        signals.estimate ? "Estimated Size" : null,
      ].filter((s): s is string => !!s);
      return [d.id, { d, signals, debtText, labels, sources }] as const;
    }),
  );
}
export type CapitalIndex = ReturnType<typeof capitalIndex>;
export type CapitalRow = NonNullable<ReturnType<CapitalIndex["get"]>>;
export function quality(rows: Deal[], index: CapitalIndex) {
  const records = rows.map((d) => index.get(d.id)!);
  const flagged = records.filter((x) => x.labels.length).map((x) => x.d);
  const other = records.filter((x) => !x.labels.length).map((x) => x.d);
  const marked = totalRows(flagged),
    unmarked = totalRows(other);
  if (!equal(sum([marked, unmarked]), totalRows(rows))) throw Error("Quality totals do not reconcile.");
  const groups = (Object.keys(flags) as Flag[]).map((key) => ({
    key,
    label: flags[key],
    total: totalRows(records.filter((x) => x.signals[key]).map((x) => x.d)),
  }));
  return { records, groups, marked, unmarked };
}
