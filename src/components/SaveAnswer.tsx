import { useState } from "react";
import type { Props } from "./Atlas";
import type { Answer } from "@/lib/ask";
import { AskError } from "@/lib/askPeriod";
import { fixedAnswer } from "@/lib/replay";
import { useTeam } from "./useTeam";
import s from "./SaveAnswer.module.css";

export function SaveAnswer({ a, p }: { a: Answer; p: Props }) {
  const team = useTeam(true);
  const [space, select] = useState(p.st.space || "team");
  const [name, rename] = useState("");
  const [error, fail] = useState("");
  const [checking, setChecking] = useState(false);
  const [link, setLink] = useState("");
  const spaces = team.data?.spaces.filter((x) => !x.archived) ?? [];
  const available = spaces.some((x) => x.id === space);
  return (
    <form
      className={s.save}
      onSubmit={async (e) => {
        e.preventDefault();
        if (checking || !available || team.disabled || !name.trim()) return;
        setChecking(true);
        fail("");
        setLink("");
        try {
          const view = await fixedAnswer(p.data, a, name);
          const saved = await team.edit({ type: "save", space, view }, "Saved to the team workspace.");
          const v = saved?.spaces.find((x) => x.id === space)?.views[0];
          if (v?.snapshot) {
            rename("");
            setLink("/?" + v.query + "&reviews=team&answer=" + encodeURIComponent(v.id));
          }
        } catch (e) {
          fail(e instanceof AskError ? e.message : "Could not check the selection. No answer was saved.");
        } finally {
          setChecking(false);
        }
      }}
    >
      <strong>{a.title} · Fixed Answer</strong>
      <label>
        Workspace
        <select value={space} onChange={(e) => select(e.target.value)}>
          {!available && (
            <option value={space} disabled>
              Choose a Workspace
            </option>
          )}
          {spaces.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        View Name
        <input
          maxLength={55}
          value={name}
          onChange={(e) => rename(e.target.value)}
          placeholder="Name the Analysis"
        />
      </label>
      <p>
        Everyone in the pilot can reopen this selection
        {a.plan.topic ? " including “" + a.plan.topic + "”" : ""}. Atlas checks its sources again on open.
        Your chat stays private.
      </p>
      <button className="btn primary" disabled={!available || team.disabled || checking || !name.trim()}>
        Save to Team
      </button>
      {error && <p role="alert">{error}</p>}
      {team.error && (
        <p role="alert">
          {team.error}{" "}
          <button className="txt" type="button" onClick={() => void team.refresh()}>
            Refresh
          </button>
        </p>
      )}
      {team.notice && <p role="status">{team.notice}</p>}
      {link && <a href={link}>Open Saved Answer</a>}
    </form>
  );
}
