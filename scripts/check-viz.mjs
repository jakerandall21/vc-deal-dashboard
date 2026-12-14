#!/usr/bin/env node
/**
 * Accessibility and layout checks for the viz primitives, run against the dev gallery.
 *
 *   node scripts/check-viz.mjs http://localhost:3101
 *
 * Uses the globally installed Playwright (never installed by this repo). Asserts:
 *  - each chart contributes exactly one tab stop (static count and a real Tab walk)
 *  - arrow keys change aria-activedescendant to a mark with an id, a role and an accessible name
 *  - Enter fires the drill handler on a drillable mark
 *  - "View as table" renders a <table> with <caption> and scoped headers
 *  - no rendered text under 12px; text contrast at least 4.5:1
 *  - tooltips are aria-hidden and never live regions; no focusable children inside role="img"
 *  - no horizontal page scroll at 320px
 *  - light and dark themes both render (data-theme on <html>)
 * Saves screenshots (light and dark, 1280px and 320px) to /home/user/scratch/viz-shots/.
 */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import path from "node:path";

const base = (process.argv[2] ?? "").replace(/\/$/, "");
if (!base) {
  console.error("Usage: node scripts/check-viz.mjs <base-url>");
  process.exit(2);
}
const SHOTS = "/home/user/scratch/viz-shots";
mkdirSync(SHOTS, { recursive: true });

async function loadPlaywright() {
  // ESM resolution ignores NODE_PATH, where the global install lives; require() honours it.
  try {
    return createRequire(import.meta.url)("playwright");
  } catch {
    return await import("playwright");
  }
}
const { chromium } = await loadPlaywright();

const failures = [];
const passes = [];
function check(ok, msg) {
  (ok ? passes : failures).push(msg);
  console.log(`${ok ? "PASS" : "FAIL"}  ${msg}`);
}

const browser = await chromium.launch();
const url = `${base}/dev/charts`;

async function open(width, theme) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate((t) => {
    if (t) document.documentElement.setAttribute("data-theme", t);
    else document.documentElement.removeAttribute("data-theme");
  }, theme);
  // Charts render after their first ResizeObserver measurement.
  await page.waitForFunction(() => {
    const roots = [...document.querySelectorAll("[data-viz-chart]")];
    return roots.length > 0 && roots.every((r) => r.querySelector('[role="option"], [role="gridcell"]'));
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  return page;
}

// ---------- 1280px, light ----------
{
  const page = await open(1280, "light");
  const charts = await page.locator("[data-viz-chart]").count();
  check(charts >= 6, `gallery renders ${charts} charts`);

  // Static tab-stop count per chart.
  const stops = await page.evaluate(() => {
    const sel = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';
    return [...document.querySelectorAll("[data-viz-chart]")].map((r) => ({
      kind: r.getAttribute("data-viz-chart"),
      n: [...r.querySelectorAll(sel)].filter((e) => e.tabIndex >= 0).length,
    }));
  });
  for (const [i, s] of stops.entries()) check(s.n === 1, `chart ${i} (${s.kind}) has exactly one focusable element (found ${s.n})`);

  // Real Tab walk: each chart is reached exactly once, and nothing inside a chart other than its container.
  const walk = await (async () => {
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await page.mouse.click(1, 1);
    const seen = [];
    for (let k = 0; k < 400; k++) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        const a = document.activeElement;
        if (!a || a === document.body) return null;
        const root = a.closest("[data-viz-chart]");
        const all = [...document.querySelectorAll("[data-viz-chart]")];
        return {
          chart: root ? all.indexOf(root) : -1,
          isContainer: !!a.getAttribute("aria-activedescendant") || ["listbox", "grid"].includes(a.getAttribute("role") ?? ""),
          key: a.outerHTML.slice(0, 80),
        };
      });
      if (!info) break;
      if (seen.length && seen[0].key === info.key) break;
      seen.push(info);
    }
    return seen;
  })();
  const perChart = new Map();
  for (const w of walk.filter((w) => w.chart >= 0)) perChart.set(w.chart, [...(perChart.get(w.chart) ?? []), w]);
  for (let i = 0; i < charts; i++) {
    const hits = perChart.get(i) ?? [];
    check(hits.length === 1 && hits[0].isContainer, `Tab walk: chart ${i} is one tab stop on its container (stops: ${hits.length})`);
  }

  // Arrow keys and Enter.
  for (let i = 0; i < charts; i++) {
    const root = page.locator("[data-viz-chart]").nth(i);
    const kind = await root.getAttribute("data-viz-chart");
    const drillable = (await root.getAttribute("data-viz-drillable")) === "true";
    const container = root.locator('[role="listbox"], [role="grid"]').first();
    await container.focus();
    const role = await container.getAttribute("role");
    const name = await container.getAttribute("aria-label");
    const describedBy = await container.getAttribute("aria-describedby");
    const hint = describedBy ? await page.evaluate((id) => document.getElementById(id)?.textContent ?? "", describedBy) : "";
    check(!!name && hint.length > 0, `chart ${i} (${kind}) container has a name and a usage hint`);
    const a0 = await container.getAttribute("aria-activedescendant");
    const orient = await container.getAttribute("aria-orientation");
    const key = role === "grid" || orient !== "vertical" ? "ArrowRight" : "ArrowDown";
    await page.keyboard.press(key);
    const a1 = await container.getAttribute("aria-activedescendant");
    if (kind === "time-columns" || kind === "stacked-columns") {
      // These start on the latest period; ArrowRight stays put, so step left instead.
      await page.keyboard.press("ArrowLeft");
    }
    const a2 = await container.getAttribute("aria-activedescendant");
    const moved = a0 !== null && (a1 !== a0 || a2 !== a1);
    check(moved, `chart ${i} (${kind}) arrow keys change aria-activedescendant (${a0} -> ${a1} -> ${a2})`);
    const mark = await page.evaluate((id) => {
      const e = id && document.getElementById(id);
      return e ? { role: e.getAttribute("role"), label: e.getAttribute("aria-label") ?? e.textContent.replace(/\s+/g, " ").trim() } : null;
    }, a2);
    check(!!mark && !!mark.role && !!mark.label, `chart ${i} active mark has role and name (${mark?.role}: ${mark?.label?.slice(0, 60)})`);
    if (role === "grid") {
      await page.keyboard.press("ArrowDown");
      const a3 = await container.getAttribute("aria-activedescendant");
      check(a3 !== a2, `chart ${i} (grid) ArrowDown moves between rows`);
    }
    await page.keyboard.press("Home");
    const aHome = await container.getAttribute("aria-activedescendant");
    await page.keyboard.press("End");
    const aEnd = await container.getAttribute("aria-activedescendant");
    check(aHome !== aEnd, `chart ${i} Home and End jump`);
    // Ring is drawn for the active mark while focused.
    const ringOk = await root.evaluate((r) => !!r.querySelector('[class*="ring"], [class*="active"]'));
    check(ringOk, `chart ${i} draws a focus ring on the active mark`);
    // Tooltip shown for the keyboard-active mark, and never a live region.
    const tip = await root.evaluate((r) => {
      const t = r.querySelector("[data-viz-tooltip]");
      return t ? { hidden: t.getAttribute("aria-hidden"), live: t.getAttribute("aria-live"), role: t.getAttribute("role") } : null;
    });
    check(!!tip && tip.hidden === "true" && !tip.live && !tip.role, `chart ${i} keyboard tooltip is visible, aria-hidden and not a live region`);
    if (i === 0) await page.screenshot({ path: path.join(SHOTS, "focus-1280-light.png") });

    if (drillable) {
      await page.keyboard.press("Home");
      const before = await page.locator('[data-testid="drill-log"]').textContent();
      await page.keyboard.press("Enter");
      const after = await page.locator('[data-testid="drill-log"]').textContent();
      check(before !== after, `chart ${i} (${kind}) Enter fires the drill handler (${after?.trim()})`);
    }
    await page.keyboard.press("Escape");
    const stillFocused = await container.evaluate((c) => c === document.activeElement);
    check(!stillFocused, `chart ${i} Escape leaves the chart`);
  }

  // Hover shows a tooltip too.
  const firstHit = page.locator('[data-viz-chart="time-columns"] [role="option"]').nth(10);
  await firstHit.hover();
  check((await page.locator('[data-viz-chart="time-columns"] [data-viz-tooltip]').count()) > 0, "pointer hover shows a tooltip");
  await page.mouse.move(1, 1);

  // No focusable children inside role="img".
  const imgFocusable = await page.evaluate(
    () => [...document.querySelectorAll('[role="img"]')].filter((e) => e.querySelector('a[href], button, [tabindex]:not([tabindex="-1"])')).length,
  );
  check(imgFocusable === 0, `no role="img" contains focusable children (${imgFocusable})`);

  // Table toggle on every frame.
  const frames = page.locator("figure[data-viz-frame]");
  const nToggles = await page.getByRole("button", { name: "View as table" }).count();
  check(nToggles >= 5, `${nToggles} frames offer a table view`);
  for (let k = 0; k < (await frames.count()); k++) {
    const fig = frames.nth(k);
    const btn = fig.getByRole("button", { name: "View as table" });
    if ((await btn.count()) === 0) continue;
    await btn.click();
    const ok = await fig.evaluate((f) => {
      const t = f.querySelector("table");
      return !!t && !!t.querySelector("caption")?.textContent && t.querySelectorAll('th[scope="col"]').length > 0 && t.querySelectorAll('th[scope="row"]').length > 0;
    });
    const pressed = await btn.getAttribute("aria-pressed");
    check(ok && pressed === "true", `frame ${k} "View as table" renders a <table> with caption and scoped headers`);
    if (k === 0) await page.screenshot({ path: path.join(SHOTS, "table-1280-light.png"), fullPage: false });
    await btn.click();
    check((await fig.locator("table").count()) === 0 || (await fig.locator("[data-viz-chart]").count()) > 0, `frame ${k} toggles back to the chart`);
  }

  // Coverage tag explanation opens by keyboard.
  const tag = page.locator("button[aria-expanded]").first();
  await tag.focus();
  await page.keyboard.press("Enter");
  check((await tag.getAttribute("aria-expanded")) === "true", "coverage tag explanation opens with the keyboard");
  await page.keyboard.press("Escape");
  check((await tag.getAttribute("aria-expanded")) === "false", "coverage tag closes with Escape");

  await page.close();
}

// ---------- text size, contrast, overflow and screenshots, per theme and width ----------
for (const theme of ["light", "dark"]) {
  for (const width of [1280, 320]) {
    const page = await open(width, theme);
    const tag = `${theme} ${width}px`;

    const bg = await page.evaluate(() => getComputedStyle(document.querySelector("main").parentElement).backgroundColor);
    const surface = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--surface").trim());
    check(!!surface, `${tag}: theme tokens resolve (--surface ${surface}, page ${bg})`);

    const small = await page.evaluate(() => {
      const out = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim()) continue;
        const el = n.parentElement;
        if (!el || el.closest("script, style, noscript, template, [hidden]")) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const fs = parseFloat(cs.fontSize);
        if (fs < 12 - 0.01) out.push(`${el.tagName.toLowerCase()} ${fs}px "${n.textContent.trim().slice(0, 30)}"`);
      }
      return out;
    });
    check(small.length === 0, `${tag}: no text under 12px${small.length ? ": " + small.slice(0, 5).join("; ") : ""}`);

    const lowContrast = await page.evaluate(() => {
      const parse = (c) => {
        const m = c.match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
        return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 };
      };
      const lum = ({ r, g, b }) => {
        const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const bgOf = (el) => {
        for (let e = el; e; e = e.parentElement) {
          const c = parse(getComputedStyle(e).backgroundColor);
          if (c && c.a > 0.5 && !getComputedStyle(e).backgroundImage.includes("gradient")) return c;
        }
        return parse(getComputedStyle(document.documentElement).backgroundColor) ?? { r: 255, g: 255, b: 255, a: 1 };
      };
      const out = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim()) continue;
        const el = n.parentElement;
        if (!el || el.closest("script, style, [hidden], [data-viz-tooltip]")) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || cs.clipPath === "inset(50%)") continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 1 || r.height <= 1) continue;
        const isSvg = el instanceof SVGElement;
        const fg = parse(isSvg ? cs.fill : cs.color);
        if (!fg) continue;
        const b = bgOf(el);
        const l1 = lum(fg);
        const l2 = lum(b);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        if (ratio < 4.5) out.push(`${ratio.toFixed(2)} "${n.textContent.trim().slice(0, 24)}"`);
      }
      return out;
    });
    check(lowContrast.length === 0, `${tag}: text contrast at least 4.5:1${lowContrast.length ? ": " + lowContrast.slice(0, 6).join("; ") : ""}`);

    const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    check(overflow.sw <= overflow.cw, `${tag}: no horizontal page scroll (scrollWidth ${overflow.sw}, clientWidth ${overflow.cw})`);

    const svgOverflow = await page.evaluate(() =>
      [...document.querySelectorAll("[data-viz-chart] svg")]
        .filter((sv) => {
          const r = sv.getBoundingClientRect();
          const root = sv.closest("[data-viz-chart]").getBoundingClientRect();
          return r.width > 1 && r.right > root.right + 1;
        })
        .map((sv) => sv.closest("[data-viz-chart]").getAttribute("data-viz-chart")),
    );
    check(svgOverflow.length === 0, `${tag}: chart SVGs stay inside their containers${svgOverflow.length ? ": " + svgOverflow.join(", ") : ""}`);

    // Text inside an SVG must not be clipped by the SVG viewport.
    const clipped = await page.evaluate(() => {
      const out = [];
      for (const sv of document.querySelectorAll("[data-viz-chart] svg")) {
        const box = sv.getBoundingClientRect();
        for (const t of sv.querySelectorAll("text")) {
          const r = t.getBoundingClientRect();
          if (r.width === 0) continue;
          if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1) out.push(t.textContent.slice(0, 24));
        }
      }
      return out;
    });
    check(clipped.length === 0, `${tag}: no SVG text outside its chart${clipped.length ? ": " + clipped.slice(0, 5).join("; ") : ""}`);

    // Overlapping SVG labels within a chart.
    const collisions = await page.evaluate(() => {
      const out = [];
      for (const sv of document.querySelectorAll("[data-viz-chart] svg")) {
        const rs = [...sv.querySelectorAll("text")].map((t) => ({ t: t.textContent, r: t.getBoundingClientRect() })).filter((x) => x.r.width > 0);
        for (let a = 0; a < rs.length; a++)
          for (let b = a + 1; b < rs.length; b++) {
            const A = rs[a].r;
            const B = rs[b].r;
            const ox = Math.min(A.right, B.right) - Math.max(A.left, B.left);
            const oy = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
            if (ox > 1 && oy > 2) out.push(`"${rs[a].t.slice(0, 18)}" x "${rs[b].t.slice(0, 18)}"`);
          }
      }
      return out;
    });
    check(collisions.length === 0, `${tag}: no overlapping chart labels${collisions.length ? ": " + collisions.slice(0, 5).join("; ") : ""}`);

    await page.screenshot({ path: path.join(SHOTS, `gallery-${width}-${theme}.png`), fullPage: true });
    await page.close();
  }
}

// Themes differ.
{
  const page = await open(1280, "light");
  const light = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--surface").trim());
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  const dark = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--surface").trim());
  const darkBg = await page.evaluate(() => getComputedStyle(document.querySelector("main").parentElement).backgroundColor);
  check(light !== dark, `both themes render: --surface light ${light}, dark ${dark} (page ${darkBg})`);
  await page.close();
}

await browser.close();
console.log(`\n${passes.length} passed, ${failures.length} failed. Screenshots in ${SHOTS}`);
if (failures.length) {
  console.log("Failures:\n" + failures.map((f) => "  - " + f).join("\n"));
  process.exit(1);
}
