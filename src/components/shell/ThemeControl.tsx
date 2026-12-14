"use client";
import { useId, useSyncExternalStore } from "react";
import s from "./shell.module.css";

export type ThemeChoice = "system" | "light" | "dark";

const KEY = "theme";
const listeners = new Set<() => void>();

function read(): ThemeChoice {
  try {
    const t = window.localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}

/** Apply a choice: light and dark set data-theme on <html>; system removes it so tokens follow prefers-color-scheme. */
export function applyTheme(choice: ThemeChoice) {
  try {
    if (choice === "system") window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, choice);
  } catch {
    // Storage can be unavailable (private mode); the attribute still applies for this page.
  }
  if (choice === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", choice);
  listeners.forEach((fn) => fn());
}

/**
 * Inline script for <head>: applies a saved theme before first paint so there is no flash of
 * the wrong theme. Kept tiny and dependency-free.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

/** Theme control: system, light or dark, persisted in localStorage. */
export function ThemeControl() {
  const choice = useSyncExternalStore(subscribe, read, () => "system" as ThemeChoice);
  const id = useId();
  return (
    <div className={s.themeLabel}>
      <label htmlFor={id}>Theme</label>
      <select id={id} value={choice} onChange={(e) => applyTheme(e.target.value as ThemeChoice)}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </div>
  );
}
