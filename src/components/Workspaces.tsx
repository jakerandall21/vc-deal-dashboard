import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Dialog, Icon, type Props } from "./Atlas";
import { CopyView } from "./CopyView";
import { Personal } from "./Library";
import { parseState } from "./state";
import { useTeam, type Team } from "./useTeam";
import { saveView, viewPath } from "@/lib/research";
import { liveAllowed, sharedQuery, type Space, type TeamView } from "@/lib/workspace";
import { filterText, rangeText } from "./views/util";
import { monthLabel } from "@/lib/query";
import { lensLabels } from "@/lib/surface";
import { themes } from "@/lib/classification";
import s from "./Workspaces.module.css";

type PanelProps = { p: Props; close: () => void };

export function Workspaces({ p }: { p: Props }) {
  const [open, show] = useState(false);
  const [personal, select] = useState(false);
  const close = () => show(false);
  return (
    <>
      <button className={s.launch} onClick={() => show(true)} title="Workspaces">
        <Icon name="bookmark" />
        Workspaces
      </button>
      {open && (
        <Dialog title="Workspaces" close={close}>
          <div className={s.panel}>
            <div className={s.nav}>
              <div role="group" aria-label="Library">
                <button aria-pressed={!personal} onClick={() => select(false)}>
                  Team
                </button>
                <button aria-pressed={personal} onClick={() => select(true)}>
                  Personal
                </button>
              </div>
              <CopyView p={p} />
            </div>
            {personal ? <Personal p={p} close={close} /> : <Shared p={p} close={close} />}
          </div>
        </Dialog>
      )}
    </>
  );
}

function Shared({ p, close }: PanelProps) {
  const team = useTeam(true);
  const [id, select] = useState(p.st.space || "team");
  const [form, show] = useState<"create" | "rename" | "save" | "manage" | null>(null);
  const list = team.data?.spaces || [];
  const space = list.find((x) => x.id === id && !x.archived);
  const active = list.filter((x) => !x.archived);
  const refresh = (
    <button className={s.text} disabled={team.busy} onClick={() => void team.refresh()}>
      Refresh
    </button>
  );
  function choose(key: string) {
    select(key);
    show(null);
  }
  return (
    <div className={s.shared}>
      {team.error && (
        <div className={s.alert} role="alert">
          {team.error} {refresh}
        </div>
      )}
      {!team.data && !team.error && <p role="status">Loading Team Workspaces…</p>}
      {team.data && !space && (
        <p role="status">
          This workspace is unavailable.{" "}
          <button className="txt" onClick={() => choose("team")}>
            Open Investment Team
          </button>
        </p>
      )}
      {team.data && space && (
        <>
          <div className={s.toolbar}>
            <label className={s.choice}>
              <select
                aria-label="Team Workspace"
                value={space.id}
                disabled={team.busy}
                onChange={(e) => choose(e.target.value)}
              >
                {active.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <Icon name="down" />
            </label>
            <button
              className={s.text}
              onClick={() => show(form === "create" ? null : "create")}
              disabled={team.disabled}
            >
              + New Workspace
            </button>
          </div>
          {form === "create" || form === "rename" ? (
            <SpaceForm key={form + space.id} {...{ team, space }} mode={form} done={choose} />
          ) : form === "manage" ? (
            <Manage {...{ team, space }} done={choose} rename={() => show("rename")} />
          ) : (
            <>
              <button
                className={s.watch}
                disabled={!p.data.deals || p.l.below}
                onClick={() => {
                  close();
                  p.set({
                    v: "deals",
                    desk: "watch",
                    space: space.id,
                    reviews: "team",
                    theme: p.st.theme,
                    seg: p.st.segment,
                  });
                }}
              >
                <span>
                  <b>Team Watchlist</b>
                  <small>
                    {p.l.below
                      ? "Choose a size band covering $100M+ deals"
                      : space.watched.length === 0
                        ? "Track companies together"
                        : space.watched.length +
                          " " +
                          (space.watched.length === 1 ? "Company" : "Companies") +
                          " · $100M+ Rounds"}
                  </small>
                </span>
                <Icon name="arrow" />
              </button>
              <div className={s.heading}>
                <h3>Shared Views</h3>
                {form !== "save" && (
                  <button
                    className="btn primary"
                    disabled={team.disabled || !p.data.deals}
                    onClick={() => show("save")}
                  >
                    Save Current View
                  </button>
                )}
              </div>
              {form === "save" && <SaveForm {...{ p, team, space }} done={() => show(null)} />}
              {!space.views.some((v) => !v.archived) && !form && (
                <p>Save a view to share its filters and dates with everyone in this pilot.</p>
              )}
              {space.views
                .filter((v) => !v.archived)
                .map((v) => (
                  <ViewRow key={v.id} {...{ v, p, close }} />
                ))}
            </>
          )}
          <div className={s.foot}>
            <button
              className={s.text}
              disabled={team.busy}
              onClick={() => show(form === "manage" ? null : "manage")}
            >
              {form === "manage" ? "Back to Views" : "Manage"}
            </button>
            <span>Shared With Pilot Members</span>
            {!team.error && refresh}
          </div>
        </>
      )}
      {team.notice && (
        <div role="status" className={s.notice}>
          {team.notice}
        </div>
      )}
    </div>
  );
}

type SharedProps = { team: Team; space: Space };
function SpaceForm({
  team,
  space,
  mode,
  done,
}: SharedProps & { mode: "create" | "rename"; done: (id: string) => void }) {
  const [name, change] = useState(mode === "rename" ? space.name : "");
  return (
    <form
      className={s.form}
      onSubmit={async (e) => {
        e.preventDefault();
        const result = await team.edit(
          mode === "create" ? { type: "create", name } : { type: "rename", space: space.id, name },
          mode === "create" ? "Workspace created." : "Workspace renamed.",
        );
        if (result) done(mode === "create" ? result.spaces.at(-1)!.id : space.id);
      }}
    >
      <label>
        Workspace Name
        <input
          autoFocus
          maxLength={55}
          value={name}
          placeholder="e.g. European Growth"
          onChange={(e) => change(e.target.value)}
        />
      </label>
      <p>Everyone in the pilot can view and edit this workspace.</p>
      <div className={s.buttons}>
        <button type="button" onClick={() => done(space.id)}>
          Cancel
        </button>
        <button className="btn primary" disabled={team.disabled || !name.trim()}>
          {mode === "create" ? "Create Workspace" : "Rename"}
        </button>
      </div>
    </form>
  );
}

function Manage({
  team,
  space,
  done,
  rename,
}: SharedProps & { done: (id: string) => void; rename: () => void }) {
  const [confirm, ask] = useState(false);
  const old = team.data!.spaces.filter((x) => x.archived);
  const archived = space.views.filter((v) => v.archived);
  return (
    <div className={s.manage}>
      <div className={s.heading}>
        <button className={s.text} onClick={rename} disabled={team.disabled}>
          Rename Workspace
        </button>
        {space.id !== "team" && (
          <button className={s.text} onClick={() => ask(!confirm)} disabled={team.disabled}>
            {confirm ? "Cancel" : "Archive Workspace"}
          </button>
        )}
      </div>
      {confirm && (
        <div className={s.form}>
          Hide this workspace for the whole team? Its views and watchlist can be restored.
          <button
            className="btn"
            disabled={team.disabled}
            onClick={async () => {
              if (await team.edit({ type: "archive", space: space.id }, "Workspace archived.")) done("team");
            }}
          >
            Confirm Archive
          </button>
        </div>
      )}
      <h3>Shared Views</h3>
      {space.views
        .filter((v) => !v.archived)
        .map((v) => (
          <div className={s.row} key={v.id}>
            {v.name}
            <button
              className={s.text}
              disabled={team.disabled}
              aria-label={"Archive " + v.name}
              onClick={() =>
                void team.edit(
                  { type: "archive", space: space.id, viewId: v.id },
                  "View archived. You can restore it below.",
                )
              }
            >
              Archive
            </button>
          </div>
        ))}
      <h3>Archived Views</h3>
      {!archived.length && <p>No archived views in this workspace.</p>}
      {archived.map((v) => (
        <div key={v.id} className={s.row}>
          {v.name}
          <button
            className={s.text}
            disabled={team.disabled}
            onClick={() =>
              void team.edit({ type: "restore", space: space.id, viewId: v.id }, "View restored.")
            }
          >
            Restore
          </button>
        </div>
      ))}
      <h3>Archived Workspaces</h3>
      {!old.length && <p>No archived workspaces.</p>}
      {old.map((x) => (
        <div key={x.id} className={s.row}>
          {x.name}
          <button
            className={s.text}
            disabled={team.disabled}
            onClick={async () => {
              if (await team.edit({ type: "restore", space: x.id }, "Workspace restored.")) done(x.id);
            }}
          >
            Restore
          </button>
        </div>
      ))}
    </div>
  );
}

function SaveForm({ p, space, team, done }: SharedProps & { p: Props; done: () => void }) {
  const params = useSearchParams();
  const query = sharedQuery(params.toString());
  const [name, change] = useState("");
  const { f } = p.st,
    { meta } = p.data;
  const canRoll = liveAllowed(new URLSearchParams(query));
  const [live, setLive] = useState(
    canRoll && f.to === meta.months.length - 1 && [1, 3, 12, 36].includes(f.to - f.from + 1),
  );
  const problem =
    p.st.view === "deals" && p.st.desk === "watch"
      ? "Watchlists update as companies change. Choose a market or a report to save a view."
      : p.st.asof && p.st.asof !== meta.runId
        ? "Confirm the current data release before sharing."
        : p.st.view === "explore" &&
            p.st.axis === "period" &&
            p.st.chart === "compare" &&
            p.st.against &&
            (meta.months.indexOf(p.st.against) < 0 ||
              Math.abs(f.from - meta.months.indexOf(p.st.against)) <= f.to - f.from ||
              meta.months.indexOf(p.st.against) + f.to - f.from >= meta.months.length)
          ? "Choose two complete, non-overlapping periods first."
          : "";
  return (
    <form
      className={s.form}
      onSubmit={async (e) => {
        e.preventDefault();
        if (problem) return;
        const view = saveView(name, query, meta, f, live);
        if (await team.edit({ type: "save", space: space.id, view }, "Saved to " + space.name + ".")) done();
      }}
    >
      {problem ? (
        <p role="alert">{problem}</p>
      ) : (
        <>
          <label>
            View Name
            <input
              autoFocus
              maxLength={55}
              value={name}
              placeholder="e.g. Growth Capital in Europe"
              onChange={(e) => change(e.target.value)}
            />
          </label>
          <label>
            Period
            <select value={live ? "live" : "fixed"} onChange={(e) => setLive(e.target.value === "live")}>
              <option value="fixed">Fixed · {rangeText(meta, f)}</option>
              {canRoll && (
                <option value="live">
                  Live · Latest {f.to - f.from + 1} {f.from === f.to ? "Month" : "Months"}
                </option>
              )}
            </select>
          </label>
          <p>
            {filterText(meta, f)} · {lensLabels[p.st.lens]} · {f.measure === "cap" ? "Capital" : "Deals"}
          </p>
          <p>
            {live
              ? "Follows the latest release and keeps the comparison interval."
              : "Locked to these dates and this release."}{" "}
            {p.reviews > 0 && "Team views use the standard taxonomy. Personal edits stay here."}
          </p>
        </>
      )}
      <div className={s.buttons}>
        <button type="button" onClick={done}>
          Cancel
        </button>
        {!problem && (
          <button className="btn primary" disabled={!name.trim() || team.disabled}>
            Save to Team
          </button>
        )}
      </div>
    </form>
  );
}

function ViewRow({ p, v, close }: PanelProps & { v: TeamView }) {
  const { meta } = p.data;
  const path = viewPath(v, meta);
  const params = new URLSearchParams(path?.slice(2));
  const st = parseState(meta, params);
  const fixedMismatch = !v.months && st.asof !== meta.runId;
  const available = path && !fixedMismatch && !st.errors.length;
  const theme = themes.find(
    (t) => t.id === (st.chart === "themes" && st.view === "explore" ? st.topic : st.theme),
  );
  const detail = available
    ? [
        v.snapshot ? "Saved Answer" : v.months ? "Live · " + v.months + "M" : "Fixed",
        v.snapshot
          ? v.snapshot.plan.kind === "flags"
            ? "Valuation Review"
            : v.snapshot.plan.topic || "Recheck on Open"
          : filterText(meta, st.f),
        theme ? (st.without ? "Excluding " : "") + theme.name : null,
        st.lens !== "all" ? lensLabels[st.lens] : null,
        st.f.measure === "n" ? "Deal Count" : null,
        v.months ? "Through " + monthLabel(meta.dataEnd) : rangeText(meta, st.f),
      ]
        .filter(Boolean)
        .join(" · ")
    : fixedMismatch
      ? "Previous Release · " + st.asof
      : "Unavailable for This Release";
  const label = (
    <span>
      <b>{v.name}</b>
      <small>{detail}</small>
    </span>
  );
  return (
    <div className={s.row}>
      {available ? (
        <Link
          href={path + "&reviews=team" + (v.snapshot ? "&answer=" + encodeURIComponent(v.id) : "")}
          prefetch={false}
          onClick={close}
        >
          {label} <Icon name="right" />
        </Link>
      ) : (
        label
      )}
    </div>
  );
}
