import { useState } from "react";
import { Dialog, Icon, type Props } from "./Atlas";
import { rangeText, filterText, scopeFields } from "./views/util";

import { prior } from "@/lib/ledger";
import { themes, segments } from "@/lib/classification";
import s from "./views/Research.module.css";

async function image(el: HTMLElement, p: Props) {
  const { toCanvas } = await import("html-to-image");
  await document.fonts.ready;
  const {
    data: { meta },
    st,
    st: { f },
  } = p;
  const old = prior(f);
  const paper = "#fafbf6";
  const chart = await toCanvas(el, {
    backgroundColor: paper,
    pixelRatio: 2,
    filter: (node) =>
      !(
        node instanceof Element &&
        node.matches(
          "dialog,input,select,.skip,.grid,.inspect-actions,.f svg,[data-no-export],details:not([open])",
        )
      ),
    style: {
      margin: "0",
      maxWidth: "none",
      fontFamily: getComputedStyle(el).fontFamily,
      "--font-inter": getComputedStyle(document.documentElement).getPropertyValue("--font-inter"),
    } as Partial<CSSStyleDeclaration>,
  });
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const w = (canvas.width = Math.max(chart.width + 144, 1200));
  const font = getComputedStyle(document.body).fontFamily;
  const fields = scopeFields(p);
  const fullHistory = el.dataset.history === "all";
  const subtitle = fullHistory
    ? (el.dataset.scope ?? "All Recorded Rounds")
    : [
        el.dataset.rolling ? "" : rangeText(meta, f),
        old && !el.dataset.rolling && !(st.view === "explore" && st.chart === "compare")
          ? "vs " + rangeText(meta, old)
          : "",
        (st.view === "explore" && st.chart === "compare" ? "A · " : "") + filterText(meta, f),
        st.view === "explore" && st.chart === "breadth"
          ? "All Rounds and Independent Benchmarks"
          : fields.Exclusions + (st.f.omit ? " · "+st.f.omit.length+" IDs · "+meta.runId : ""),
        el.dataset.scope,
        st.view === "explore" && st.chart === "context" ? "US References · Period Only" : "",
        fields.Role,
        fields.Ranking,
        st.view === "explore" && st.chart === "themes"
          ? (st.without ? "Without " : "With ") +
            themes.find((t) => t.id === st.topic)?.name +
            " Tag · Recorded $100M+"
          : "",
        st.theme && st.view === "deals" ? "Rounds Only · " + themes.find((t) => t.id === st.theme)?.name : "",
        st.segment ? segments.find((t) => t.id === st.segment)?.name : "",
        meta.months[f.to] >= meta.preliminaryFrom ? "Preliminary from " + meta.preliminaryFrom : "",
        p.reviews ? "Local Classifications · " + fields["Local Reviews"] : "",
      ]
        .filter(Boolean)
        .join("   /   ");
  const lines: string[] = [];
  ctx.font = "26px " + font;
  let line = "";
  for (const word of subtitle.split(" ")) {
    if (ctx.measureText(line + word).width > w - 144) {
      lines.push(line);
      line = "";
    }
    line += word + " ";
  }
  lines.push(line);
  const top = 150 + lines.length * 38;
  canvas.height = top + chart.height + 110;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, canvas.height);
  ctx.fillStyle = "#ff785a";
  ctx.beginPath();
  ctx.arc(84, 62, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#005846";
  ctx.font = "600 38px " + font;
  ctx.fillText("Global VC   /   " + el.dataset.chart, 115, 76, w - 190);
  ctx.fillStyle = "#516660";
  ctx.font = "26px " + font;
  lines.forEach((value, i) => ctx.fillText(value, 72, 128 + i * 38));
  ctx.drawImage(chart, (w - chart.width) / 2, top);
  ctx.fillStyle = "#cedbd2";
  ctx.fillRect(72, canvas.height - 91, w - 144, 2);
  ctx.fillStyle = "#516660";
  ctx.font = "24px " + font;
  ctx.fillText(
    [
      meta.runId === "SYNTHETIC" ? "Synthetic Demo" : "PitchBook · " + meta.runId,
      "USD",
      "Internal Use Only",
      "Pulled " + meta.pulledOn,
    ].join("   /   "),
    72,
    canvas.height - 38,
    w - 144,
  );
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  if (!blob) throw Error();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "Atlas-" + el.dataset.chart?.replaceAll(" ", "-") + "-" + meta.months[f.to] + ".png";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
export function ChartExport({ p }: { p: Props }) {
  const [options, set] = useState<HTMLElement[] | null>(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(false);
  if (p.blocked || p.st.view === "methods" || (p.st.view === "explore" && p.st.chart === "research"))
    return null;
  return (
    <>
      <button
        className={s.action}
        onClick={() => {
          fail(false);
          set(
            [...document.querySelectorAll<HTMLElement>("main [data-chart]")].filter(
              (x) => x.offsetWidth && x.offsetHeight,
            ),
          );
        }}
      >
        <Icon name="export" />
        Export Chart
      </button>
      {options && (
        <Dialog title="Export Chart" close={() => set(null)}>
          <p className="small">
            High-resolution PNG · Current layout, filters, dates and source · Internal use only
          </p>
          {!options.length && <p>No charts in the current selection.</p>}
          {options.map((el, i) => (
            <button
              className={s.line}
              key={i}
              disabled={busy}
              onClick={async () => {
                wait(true);
                fail(false);
                try {
                  await image(el, p);
                  set(null);
                } catch {
                  fail(true);
                } finally {
                  wait(false);
                }
              }}
            >
              {el.dataset.chart}
              <Icon name="export" />
            </button>
          ))}
          {busy && <p role="status">Preparing chart…</p>}
          {error && <p role="alert">Unable to export this chart. Try a smaller selection.</p>}
        </Dialog>
      )}
    </>
  );
}
