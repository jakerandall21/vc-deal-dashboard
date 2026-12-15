import { useState } from "react";
import { announcements, type Announcement } from "@/lib/announcements";
import {
  checkDisclosure,
  disclosureFor,
  milestones,
  products,
  publicHistory,
  publicInvestors,
  roles,
} from "@/lib/publicResearch";
import { fmtCap, fmtDate } from "@/lib/format";
import { Picker } from "../Atlas";
import { stated } from "./Financing";
import s from "./Evidence.module.css";

export function Structure({ source }: { source: Announcement }) {
  const item = disclosureFor(source);
  if (!item) return <p>{source.note}</p>;
  const control = checkDisclosure(item);
  return (
    <>
      <dl className={s.structure}>
        {item.lines.map(([label, n]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{n === null ? "Undisclosed" : fmtCap(n)}</dd>
          </div>
        ))}
      </dl>
      <p>{item.interpretation}</p>
      {control && !control.valid && <p role="alert">Components do not match the source. Review required.</p>}
      <details>
        <summary>Source Context</summary>
        <p>{source.note}</p>
      </details>
    </>
  );
}

const issuers = [...new Set(announcements.map((a) => a.issuer))].sort();
const choices = (values: string[]) => Object.fromEntries(values.map((x) => [x, x]));
export function Catalog() {
  const [issuer, pick] = useState("Databricks");
  const [investor, filter] = useState("");
  const list = investor
    ? announcements
        .filter((a) => roles(a).some((r) => r.name === investor))
        .sort((a, b) => b.date.localeCompare(a.date))
    : publicHistory(issuer);
  return (
    <details className={s.library}>
      <summary>Issuer Library · {announcements.length} Announcements</summary>
      <div className={s.line}>
        <Picker
          label="Select Issuer"
          value={investor ? "all" : issuer}
          choices={investor ? { all: "All Issuers", ...choices(issuers) } : choices(issuers)}
          onChange={(v) => {
            if (v !== "all") {
              pick(v);
              filter("");
            }
          }}
        />
        <Picker
          label="Public Investor"
          value={investor || "all"}
          choices={{ all: "Select Investor", ...choices(publicInvestors) }}
          onChange={(v) => filter(v === "all" ? "" : v)}
        />
      </div>
      <p>
        {investor ? "Selected public roles across issuers" : products[issuer]} · {list.length} statements ·
        All dates
      </p>
      <p>
        Independent of market totals and filters. Investor names are grouped for public research only. Roles
        are selective. Statements can overlap.
      </p>
      <div className={s.sources}>
        {!investor &&
          milestones
            .filter((m) => m.issuer === issuer)
            .map((m) => (
              <div key={m.url}>
                <strong>
                  {fmtDate(m.date)} · {m.event}
                </strong>
                <p>{m.note}</p>
                <a href={m.url} target="_blank" rel="noreferrer noopener">
                  Company History ↗
                </a>
              </div>
            ))}
        {list.map((a) => (
          <div key={a.url}>
            <strong>
              {a.issuer} · {fmtDate(a.date)} · {a.label} · {stated(a)}
            </strong>
            <Structure source={a} />
            {roles(a).map((r) => (
              <button
                key={r.name}
                className={s.role}
                aria-pressed={r.name === investor}
                onClick={() => filter(r.name === investor ? "" : r.name)}
              >
                {r.reported} · {r.role}
              </button>
            ))}
            <div>
              <a href={a.url} target="_blank" rel="noreferrer noopener">
                {new URL(a.url).hostname} ↗
              </a>
              <small>Checked {fmtDate(a.accessed)}</small>
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}
