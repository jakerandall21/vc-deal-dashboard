import { useState } from "react";
import type { Props } from "./Atlas";
export function CopyView({ p }: { p: Props }) {
  const [message, report] = useState("");
  const [manual, link] = useState("");
  function copy() {
    const url = new URL(location.href);
    url.searchParams.set("asof", p.data.meta.runId);
    url.searchParams.set("from", p.data.meta.months[p.st.f.from]);
    url.searchParams.set("to", p.data.meta.months[p.st.f.to]);
    if (!navigator.clipboard) {
      link(url.href);
      return;
    }
    navigator.clipboard.writeText(url.href).then(
      () => {
        report("Copied");
        setTimeout(() => report(""), 1700);
      },
      () => link(url.href),
    );
  }
  return manual ? (
    <input aria-label="Copy View URL" readOnly value={manual} onFocus={(e) => e.currentTarget.select()} />
  ) : (
    <button type="button" className="txt" onClick={copy}>
      {message || "Copy Link"}
    </button>
  );
}
