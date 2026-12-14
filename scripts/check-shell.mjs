#!/usr/bin/env node
// Shell checks for the v2 app against the synthetic fixture.
// Usage: node scripts/check-shell.mjs [baseUrl] [screenshotDir]
// Needs a running app (next dev or next start). Uses the globally installed Playwright.
import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    const root = execSync("npm root -g", { encoding: "utf8" }).trim();
    return createRequire(path.join(root, "/"))("playwright");
  }
}

const BASE = (process.argv[2] ?? "http://localhost:3100").replace(/\/$/, "");
const SHOTS = process.argv[3] ?? "/home/user/scratch/shell-shots";
mkdirSync(SHOTS, { recursive: true });

const { chromium } = await loadPlaywright();
const browser = await chromium.launch();
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

/** Wait until the data and the deal rows have loaded and the page has its h1. */
async function ready(page) {
  await page.waitForFunction(
    () => {
      const s = document.querySelector('[role="status"]');
      const t = s ? s.textContent ?? "" : "";
      const main = document.querySelector("main");
      const h1 = [...document.querySelectorAll("main h1")].some((h) => h.checkVisibility());
      return !/Loading PitchBook data|still loading/.test(t) && h1 && !(main?.innerText ?? "").includes("Waiting for") && !(main?.innerText ?? "").includes("Loading this page");
    },
    null,
    { timeout: 120000 },
  );
  await page.waitForTimeout(150);
}

async function go(page, url) {
  await page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await ready(page);
}

// Next.js keeps recently visited routes mounted but hidden, so page queries use visible elements only.
const V = (pg, sel, opts) => pg.locator(`${sel} >> visible=true`, opts);
const h1Count = (pg) => V(pg, "h1").count();

/** Switch a panel's chart frame to its table view (idempotent: a frame remembers the toggle). */
async function showTable(pg, panel) {
  const btn = V(pg, `[data-panel="${panel}"] [data-viz-frame] button[aria-pressed]`, { hasText: "View as table" }).first();
  if ((await btn.getAttribute("aria-pressed")) !== "true") await btn.click();
  await V(pg, `[data-panel="${panel}"] table`).first().waitFor({ timeout: 30000 });
}

/** Href of a composition row's link in the table view, optionally the row containing `text`. */
async function compositionHref(pg, text) {
  await showTable(pg, "composition");
  const row = text ? V(pg, '[data-panel="composition"] tbody tr', { hasText: text }).first() : V(pg, '[data-panel="composition"] tbody tr').first();
  return row.locator("a").first().getAttribute("href");
}

/** Click a composition bar (role=option) and wait for the URL to change. */
async function clickBar(pg, text) {
  const before = pg.url();
  const bar = text ? V(pg, '[data-panel="composition"] [role="option"]', { hasText: text }).first() : V(pg, '[data-panel="composition"] [role="option"]').first();
  await bar.click();
  await pg.waitForURL((u) => u.href !== before, { timeout: 60000 });
  await ready(pg);
}

const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});

// ---- Discover ids by following links ------------------------------------------------
await go(page, "/explore");
const branchHref = await compositionHref(page);
await go(page, branchHref);
const branchPath = new URL(branchHref, BASE).pathname;
const leafHref = await compositionHref(page);
await go(page, leafHref);
const leafPath = new URL(leafHref, BASE).pathname;
const segHref = await compositionHref(page, "AI and machine learning");
await go(page, segHref);
const segPath = new URL(segHref, BASE).pathname;
const companyHref = await compositionHref(page);
const companyPath = new URL(companyHref, BASE).pathname;
await go(page, "/themes");
const themeHref = await V(page, '[data-panel="themes"] tbody a').first().getAttribute("href");
const themePath = new URL(themeHref, BASE).pathname;

const ROUTES = [
  ["brief", "/"],
  ["explore-all", "/explore"],
  ["explore-branch", branchPath],
  ["explore-leaf", leafPath],
  ["explore-segment", segPath],
  ["companies", "/companies"],
  ["deals", "/companies?list=deals"],
  ["company", companyPath],
  ["themes", "/themes"],
  ["theme", themePath],
  ["methods", "/methods"],
  ["explore-unknown", "/explore/no-such-branch"],
  ["company-unknown", "/company/no-such-company"],
  ["theme-unknown", "/themes/no-such-theme"],
];

// ---- 1. Every route renders content with exactly one h1 ------------------------------
for (const [name, url] of ROUTES) {
  await go(page, url);
  const n = await h1Count(page);
  const text = (await V(page, "main").innerText()).trim();
  const title = await page.title();
  check(`route ${name} (${url}) has one h1 and content`, n === 1 && text.length > 40, `h1=${n}, title="${title}"`);
  const bad = (await V(page, "body").innerText()).match(/[\u2013\u2014!]/g);
  check(`route ${name} text has no em or en dashes or exclamation marks`, !bad, bad ? bad.join("") : "");
}
await go(page, leafPath);
const leafName = (await V(page, "h1").innerText()).trim();
await page.waitForTimeout(100);
check("document title names the scope", (await page.title()).startsWith(leafName), await page.title());

// ---- 2. Nav links carry the query string across pages -------------------------------
await go(page, "/explore?g=y&ms=n&st=early");
const navHrefs = await V(page, 'nav[aria-label="Primary"] a').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
check("all nav links carry g, ms and st", navHrefs.length === 5 && navHrefs.every((h) => h.includes("g=y") && h.includes("ms=n") && h.includes("st=early")), navHrefs.join(" "));
await V(page, 'nav[aria-label="Primary"] a', { hasText: "Companies and deals" }).click();
await page.waitForURL(/\/companies\?/, { timeout: 60000 });
await ready(page);
check("following a nav link keeps the query", page.url().includes("st=early") && page.url().includes("g=y"), page.url());
check("nav marks the current page", (await V(page, 'nav[aria-label="Primary"] a[aria-current="page"]').innerText()).includes("Companies"));
const stageChip = await V(page, '[aria-label="Active filters"] button', { hasText: "Stage" }).count();
check("active filter shows as a removable chip", stageChip === 1);

// ---- 3. Drill by clicking composition bars: All VC -> branch -> leaf -> segment -> company
await go(page, "/explore");
await clickBar(page);
const p1 = new URL(page.url()).pathname;
await clickBar(page);
const p2 = new URL(page.url()).pathname;
await clickBar(page, "AI and machine learning");
const p3 = new URL(page.url()).pathname;
const residualLinked = await V(page, '[data-panel="composition"] a', { hasText: "Deals under" }).count();
const crumbs = await V(page, 'nav[aria-label="Breadcrumb"] li').count();
await clickBar(page);
await page.waitForURL(/\/company\//, { timeout: 60000 });
await ready(page);
const dealRows = await V(page, 'tr[id^="deal-"]').count();
check("drill All VC to branch to leaf to segment to company by clicking bars", p1.startsWith("/explore/") && p2.startsWith(p1) && p3.startsWith(p2) && dealRows > 0, `${p1} > ${p2} > ${p3} > ${new URL(page.url()).pathname}, ${dealRows} rounds`);
check("segment breadcrumb has four levels", crumbs === 4, `${crumbs}`);
await go(page, leafPath);
const residualBar = V(page, '[data-panel="composition"] [role="option"]', { hasText: "Deals under" });
const residualLabel = (await residualBar.count()) === 1 ? ((await residualBar.getAttribute("aria-label")) ?? (await residualBar.textContent()) ?? "") : "";
check("residual bar is shown and says it is not drillable", /not available for drill-down/i.test(residualLabel ?? ""), residualLabel ?? "");
const urlBeforeResidual = page.url();
await residualBar.click();
await page.waitForTimeout(500);
check("clicking the residual bar does not navigate", page.url() === urlBeforeResidual, page.url());
await showTable(page, "composition");
check("residual segment is shown but not a link", (await V(page, '[data-panel="composition"]', { hasText: "Deals under" }).count()) === 1 && (await V(page, '[data-panel="composition"] a', { hasText: "Deals under" }).count()) === 0 && residualLinked === 0);

// Deal anchor
const firstDealLink = await V(page, '[data-panel="deals"] tbody a').first().getAttribute("href");
await go(page, firstDealLink);
const hash = new URL(firstDealLink, BASE).hash.slice(1);
check("top-deal link lands on its round row", hash.startsWith("deal-") && (await V(page, `[id="${hash}"]`).count()) === 1, hash);

// ---- 3b. Charts: one tab stop per panel, Enter drills, table toggles -----------------
for (const url of ["/explore", leafPath]) {
  await go(page, url);
  for (const panel of ["trend", "split", "composition"]) {
    const stops = await V(page, `[data-panel="${panel}"]`).first().evaluate((root) => {
      const charts = [...root.querySelectorAll("[data-viz-chart]")];
      const sel = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
      const inCharts = charts.flatMap((c) => [...c.querySelectorAll(sel)]).filter((el) => el.tabIndex >= 0);
      return { charts: charts.length, stops: inCharts.length };
    });
    check(`${url} ${panel} panel exposes exactly one chart tab stop`, stops.charts === 1 && stops.stops === 1, `${stops.charts} charts, ${stops.stops} stops`);
  }
  const frames = V(page, "[data-panel] [data-viz-frame]");
  const nFrames = await frames.count();
  let revealed = 0;
  for (let i = 0; i < nFrames; i++) {
    const f = frames.nth(i);
    const btn = f.locator("button[aria-pressed]", { hasText: "View as table" }).first();
    if ((await btn.getAttribute("aria-pressed")) !== "true") await btn.click();
    const ok = (await f.locator("table caption").count()) === 1 && (await f.locator('th[scope="col"]').count()) > 0 && (await f.locator('tbody th[scope="row"]').count()) > 0;
    if (ok) revealed += 1;
    await btn.click();
  }
  check(`${url} every chart's table toggle reveals a table with caption and scoped headers`, nFrames >= 3 && revealed === nFrames, `${revealed} of ${nFrames}`);
}
await go(page, "/explore?g=y&ms=n&st=early");
const list = V(page, '[data-panel="composition"] [role="listbox"]').first();
await list.focus();
await page.keyboard.press("Enter");
await page.waitForURL((u) => u.pathname.split("/").length === 3, { timeout: 60000 });
await ready(page);
const entered = new URL(page.url());
check(
  "Enter on the first composition bar at /explore opens a branch and keeps the query",
  entered.pathname.startsWith("/explore/") && entered.searchParams.get("g") === "y" && entered.searchParams.get("ms") === "n" && entered.searchParams.get("st") === "early",
  `${entered.pathname}${entered.search}`,
);

// ---- 4. Controls update the URL and the tables -------------------------------------
await go(page, branchPath);
await showTable(page, "trend");
await showTable(page, "composition");
await showTable(page, "split");
const capBefore = await V(page, '[data-panel="trend"] caption').innerText();
const rowsBefore = await V(page, '[data-panel="trend"] tbody tr').count();
await page.getByLabel("Period", { exact: true }).selectOption("t12m");
await page.waitForURL(/from=/, { timeout: 30000 });
await page.waitForTimeout(300);
const capAfter = await V(page, '[data-panel="trend"] caption').innerText();
const rowsAfter = await V(page, '[data-panel="trend"] tbody tr').count();
check("period preset updates URL and trend table", page.url().includes("from=") && capAfter !== capBefore && rowsAfter < rowsBefore, `${rowsBefore} to ${rowsAfter} rows`);

// Controlled inputs follow the URL, so click and then wait for the URL rather than asserting the click itself.
await page.getByRole("radio", { name: "Month" }).click();
await page.waitForURL(/g=m/, { timeout: 30000 });
await page.waitForTimeout(300);
check("granularity updates URL and trend rows", (await V(page, '[data-panel="trend"] tbody tr').count()) === 12 && (await page.getByRole("radio", { name: "Month" }).isChecked()), page.url());

const compHeadBefore = await V(page, '[data-panel="composition"] thead th').nth(1).innerText();
await page.getByRole("radio", { name: "Deal count" }).click();
await page.waitForURL(/ms=n/, { timeout: 30000 });
await page.waitForTimeout(300);
const compHeadAfter = await V(page, '[data-panel="composition"] thead th').nth(1).innerText();
check("measure updates URL and composition table", compHeadBefore === "Capital" && compHeadAfter === "Deals", `${compHeadBefore} to ${compHeadAfter}`);

await page.getByLabel("Split by", { exact: true }).selectOption("geo");
await page.waitForURL(/split=geo/, { timeout: 30000 });
await page.waitForTimeout(300);
const splitH = await V(page, '[data-section="split"] h2').innerText();
const splitRows = await V(page, '[data-panel="split"] tbody th').allInnerTexts();
check("split updates URL, heading and table", splitH.includes("geography") && splitRows.some((t) => /United States|Europe/.test(t)), splitRows.join(", "));

await page.getByLabel("Stage", { exact: true }).selectOption({ label: "Seed" });
await page.waitForURL(/st=seed/, { timeout: 30000 });
await page.waitForTimeout(300);
const chips = await V(page, '[aria-label="Active filters"] button').count();
await V(page, '[aria-label="Active filters"] button', { hasText: "Stage" }).click();
await page.waitForFunction(() => !location.search.includes("st="), null, { timeout: 30000 });
check("filter chip appears and removes the filter", chips >= 1 && !page.url().includes("st="));

await page.getByRole("switch").click();
await page.waitForURL(/x=10/, { timeout: 30000 });
await page.waitForTimeout(300);
check("exclude switch sets x=10 and the lens text shows", (await V(page, "main", { hasText: "Excluding the 10 largest deals" }).count()) > 0);

// Companies search and sort
await go(page, "/companies");
const countBefore = Number(await V(page, "[data-row-count]").getAttribute("data-row-count"));
await page.getByLabel("Search company names and investors", { exact: true }).fill("Labs");
await page.waitForTimeout(600);
const countAfter = Number(await V(page, "[data-row-count]").getAttribute("data-row-count"));
check("companies search narrows the list and keeps a visible label", countAfter > 0 && countAfter < countBefore, `${countBefore} to ${countAfter}`);
await page.getByRole("button", { name: "Rounds", exact: true }).click();
await page.waitForURL(/sort=rounds/, { timeout: 30000 });
await page.waitForTimeout(300);
const ariaSort = await V(page, 'th[aria-sort="descending"]').innerText();
check("sort button sets aria-sort", ariaSort.includes("Rounds"), ariaSort);
const domRows = await V(page, "[data-table-scroll] tbody tr:not([aria-hidden])").count();
check("companies table is virtualised", domRows < countAfter || countAfter < 40, `${domRows} rows in DOM of ${countAfter}`);

// Legacy redirect
await page.goto(`${BASE}/?v=industries&b=1`, { waitUntil: "domcontentloaded" });
await page.waitForURL(/\/explore\//, { timeout: 60000 });
check("v1 link on / redirects into Explore", new URL(page.url()).pathname.startsWith("/explore/"), page.url());

// ---- 5. Skip link and theme toggle ----------------------------------------------------
await go(page, "/methods");
await page.keyboard.press("Tab");
const firstFocus = await page.evaluate(() => document.activeElement?.className ?? "");
await page.keyboard.press("Enter");
await page.waitForTimeout(200);
const afterSkip = await page.evaluate(() => document.activeElement?.id ?? "");
check("skip link is first in tab order and moves focus to main", firstFocus.includes("skip-link") && afterSkip === "main", `${firstFocus} then #${afterSkip}`);

await page.getByLabel("Theme", { exact: true }).selectOption("dark");
const themeAttr = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
await page.reload({ waitUntil: "domcontentloaded" });
const themeAfterReload = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
await ready(page);
await page.getByLabel("Theme", { exact: true }).selectOption("system");
const themeSystem = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
check("theme toggle sets data-theme, persists and clears", themeAttr === "dark" && themeAfterReload === "dark" && themeSystem === null, `${themeAttr}, ${themeAfterReload}, ${themeSystem}`);

// ---- 6. Reflow at 320px, minimum font size, screenshots -------------------------------
const SHOT_ROUTES = ROUTES.filter(([n]) => !n.endsWith("unknown"));
for (const scheme of ["light", "dark"]) {
  for (const width of [1280, 320]) {
    const c = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
    const pg = await c.newPage();
    for (const [name, url] of SHOT_ROUTES) {
      await pg.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded", timeout: 120000 });
      await ready(pg);
      if (width === 320 && scheme === "light") {
        const over = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        check(`no horizontal scroll at 320px on ${name}`, over <= 0, `${over}px over`);
        const small = await pg.evaluate(() => {
          const out = [];
          for (const el of document.querySelectorAll("body *")) {
            const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
            if (!own || el.closest(".sr-only")) continue;
            const fs = parseFloat(getComputedStyle(el).fontSize);
            if (fs < 12) out.push(`${el.tagName.toLowerCase()} ${fs}px "${el.textContent.trim().slice(0, 30)}"`);
          }
          return out;
        });
        check(`no text under 12px on ${name}`, small.length === 0, small.slice(0, 3).join("; "));
      }
      await pg.screenshot({ path: path.join(SHOTS, `${name}-${width}-${scheme}.png`), fullPage: true });
    }
    await c.close();
  }
}

check("no page errors in the console", errors.length === 0, errors.slice(0, 3).join(" | "));

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} of ${results.length} checks pass. Screenshots in ${SHOTS}.`);
process.exit(failed.length ? 1 : 0);
