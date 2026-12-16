import { useCallback, useEffect, useRef, useState } from "react";
import type { Edit, Workspace } from "@/lib/workspace";

const endpoint = "/api/workspace";
const unavailable = "Team changes could not be verified. Refresh before editing.";
async function send(change?: { revision: number; edit: Edit }) {
  const response = await fetch(endpoint, {
    method: change ? "POST" : "GET",
    headers: change ? { "Content-Type": "application/json" } : {},
    body: change ? JSON.stringify(change) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(14000),
  });
  const result = await response.json();
  if (response.ok && result.schema === 1 && result.spaces?.length)
    return { data: result as Workspace, status: response.status };
  return { status: response.status, error: (result.error as string) || unavailable };
}
export function useTeam(active: boolean) {
  const [data, display] = useState<Workspace>();
  const [error, fail] = useState("");
  const [notice, announce] = useState("");
  const [busy, working] = useState(false);
  const writing = useRef(false);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    if (writing.current) return;
    const id = ++sequence.current;
    try {
      const result = await send();
      if (id !== sequence.current) return;
      if (!result.data) {
        fail(result.error || unavailable);
        display(undefined);
        return;
      }
      display(result.data);
      fail("");
    } catch {
      if (id === sequence.current) fail(unavailable);
    }
  }, []);
  useEffect(() => {
    if (!active) return;
    const request = () => {
      if (!document.hidden) void refresh();
    };
    const start = setTimeout(() => void refresh(), 0);
    const timer = setInterval(request, 45000);
    window.addEventListener("focus", request);
    window.addEventListener("atlas:team", request);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
      window.removeEventListener("focus", request);
      window.removeEventListener("atlas:team", request);
    };
  }, [active, refresh]);
  async function edit(change: Edit, success: string) {
    if (!data || writing.current || error) return;
    writing.current = true;
    working(true);
    announce("");
    ++sequence.current;
    try {
      const result = await send({ revision: data.revision, edit: change });
      if (!result.data) {
        if (result.status === 409 || result.status === 400) {
          announce(result.error || unavailable);
          if (result.status === 409) {
            writing.current = false;
            await refresh();
          }
        } else fail(result.error || unavailable);
        return;
      }
      display(result.data);
      announce(success);
      window.dispatchEvent(new Event("atlas:team"));
      return result.data;
    } catch {
      fail(unavailable);
    } finally {
      working(false);
      writing.current = false;
    }
  }
  return { data, error, notice, refresh, edit, busy, disabled: busy || !!error };
}
export type Team = ReturnType<typeof useTeam>;
