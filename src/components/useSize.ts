"use client";
import { useEffect, useRef, useState } from "react";

export function useWidth<T extends HTMLElement>(initial = 640) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((e) => setW(Math.max(200, Math.floor(e[0].contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

// Safari can pan the visual viewport while leaving the layout viewport and
// 100dvh unchanged. Keep the active search surface above the keyboard.
export function useKeyboardViewport(active: boolean) {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) return;
    const { style } = document.documentElement;
    function reset() {
      style.removeProperty("--visible-height");
      style.removeProperty("--visible-top");
    }
    function sync() {
      if (!viewport || viewport.scale !== 1 || window.innerWidth > 640) return reset();
      style.setProperty("--visible-height", viewport.height + "px");
      style.setProperty("--visible-top", viewport.offsetTop + "px");
    }
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      reset();
    };
  }, [active]);
}
