import { useState } from "react";
import { Dialog, Icon, type Props } from "./Atlas";
import { themes } from "@/lib/classification";
import s from "./AnalysisNav.module.css";

// The same directory drives the header, desktop shortcuts and mobile picker.
const groups = [
  {
    name: "Market",
    reports: [
      ["review", "Market Review", "Market totals, exclusions and the largest $100M+ financings"],
      ["structure", "Market Structure", "Concentration, repeat financing, pricing and investor breadth"],
      ["compare", "Compare Markets", "Market A uses your filters. Market B changes one dimension."],
      ["breadth", "Market Breadth", "All rounds compared with separate global exclusions"],
      ["concentration", "Concentration", "Largest recorded rounds as a share of selected capital"],
    ],
  },
  {
    name: "Changes",
    reports: [
      ["rolling", "Rolling Trends", "Monthly movement, deal sizes and the largest financings in each window"],
      ["monitor", "Monthly Changes", "One month ending at the selected date, compared with a prior month"],
      ["momentum", "Industry Momentum", "Growth in capital and deal count by industry"],
      ["migration", "Share Change", "Change in each industry’s share of the selected market"],
      ["attribution", "Attribution", "Contributions to the change between periods"],
    ],
  },
  {
    name: "Deal Research",
    reports: [
      ["themes", "Theme Intelligence", "Tagged and untagged $100M+ records within the selected market"],
      ["evidence", "Round Evidence", "Valuations, financing terms and sources for $100M+ records"],
      [
        "research",
        "Financing Research",
        "Public issuer and investor statements across all dates and markets",
      ],
    ],
  },
  {
    name: "Data",
    reports: [
      ["coverage", "Data Coverage", "Field availability across selected $100M+ records"],
      ["context", "Market Context", "Selected VC activity alongside US indicators filtered by period only"],
    ],
  },
] as const;

export function analysisLocation(chart: string) {
  const group = groups.find((g) => g.reports.some(([id]) => chart === id)) ?? groups[0];
  const report = group.reports.find(([id]) => id === chart) ?? groups[0].reports[0];
  return { group, report };
}

export function AnalysisNav({ p, launcher = false }: { p: Props; launcher?: boolean }) {
  const { st, set, data } = p;
  const [open, show] = useState(false);
  const { group, report } = analysisLocation(st.chart);
  function visit(chart: string) {
    show(false);
    if (!launcher && chart === st.chart) return;
    set({
      v: "explore",
      chart,
      ...(chart === "monitor"
        ? { from: data.meta.months[st.f.to], to: data.meta.months[st.f.to], compare: null }
        : {}),
      ...(chart === "themes" && st.theme ? { topic: st.theme, theme: null, without: null } : {}),
    });
  }
  const shortcuts = group.name === "Data" ? [] : group.reports.filter(([id]) => id !== st.chart);
  const theme = themes.find((x) => x.id === st.topic);
  return (
    <>
      {launcher ? (
        <button className={s.launcher} aria-haspopup="dialog" title="Research" onClick={() => show(true)}>
          <Icon name="reports" /> Research
        </button>
      ) : (
        <div className={s.heading}>
          <div>
            <h1>{report[1]}</h1>
            <p>
              {st.chart === "themes" && theme ? (st.without ? "Without " : "With ") + theme.name + " · " : ""}
              {report[2]}
            </p>
          </div>
          <div className={s.actions}>
            {shortcuts.map(([id, name]) => (
              <button key={id} className="txt" onClick={() => visit(id)}>
                {name}
              </button>
            ))}
            <button className={s.browse} aria-haspopup="dialog" onClick={() => show(true)}>
              All Reports <Icon name="down" />
            </button>
          </div>

          <label className={s.choice}>
            Switch Report <Icon name="down" />
            <select aria-label="Research View" value={st.chart} onChange={(e) => visit(e.target.value)}>
              {groups.map((g) => (
                <optgroup key={g.name} label={g.name}>
                  {g.reports.map(([id, title]) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>
      )}
      {open && (
        <Dialog title="Research" close={() => show(false)}>
          <div className={s.directory}>
            {groups.map((g) => (
              <section key={g.name}>
                <h3>{g.name}</h3>
                {g.reports.map(([id, title, detail]) => (
                  <button
                    key={id}
                    aria-current={st.view === "explore" && st.chart === id ? "page" : undefined}
                    onClick={() => visit(id)}
                  >
                    <b>
                      {title} <Icon name="right" />
                    </b>
                    <span>{detail}</span>
                  </button>
                ))}
              </section>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
}
