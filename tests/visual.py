"""Synthetic-only layout, accessibility and interaction budgets for a local production build."""
import os
import time
from pathlib import Path

from atlas_browser import fixture
from playwright.sync_api import expect, sync_playwright

data = fixture()
origin = "http://127.0.0.1:" + str(int(os.environ.get("PORT", "3000")))
out = Path("work/visual")
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
    page = browser.new_page(reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda error: errors.append(error.name))
    def mock(route):
        key = route.request.url.split("/")[-1]
        if key in data:
            route.fulfill(json=data[key])
        else:
            route.fulfill(status=404)

    page.route("**/api/data/**", mock)
    for view, query in [
        ("market", "v=overview"),
        ("model", "v=overview"),
        ("receipt", "v=overview"),
        ("structure", "v=explore&chart=structure"),
        ("rolling", "v=explore&chart=rolling&flow=in"),
        ("companies", "v=deals"),
        ("investors", "v=deals&desk=investors"),
    ]:
        page.set_viewport_size({"width": 1280, "height": 900})
        start = time.monotonic()
        page.goto(origin + "/?" + query)
        expect(page.get_by_text("Synthetic Demo", exact=True).first).to_be_visible()
        expect(page.get_by_role("region", name="Data Scope")).to_contain_text("$5.70B")
        page.evaluate("document.fonts.ready")
        assert time.monotonic() - start < 6, "Warm local load exceeded 6 seconds"
        if view in ("receipt", "model"):
            start = time.monotonic()
            label = "Model Scenario" if view == "model" else "Calculation"
            page.get_by_role("button", name=label, exact=True).click()
            expect(page.get_by_role("dialog", name=label)).to_be_visible()
            assert time.monotonic() - start < 1.5, "Drawer interaction exceeded budget"
        page.add_script_tag(path="node_modules/axe-core/axe.min.js")
        for width in [1280, 1024, 820, 680, 390, 320]:
            page.set_viewport_size({"width": width, "height": 900})
            page.evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
            assert page.evaluate("document.documentElement.scrollWidth") <= width, (view, width, "overflow")
            assert page.evaluate("""() => {
              const r = [...document.querySelectorAll('nav[aria-label=Views] button')].map(n=>n.getBoundingClientRect());
              return r.length===5 && r.every((x,i)=>x.right<=innerWidth+1 && x.height>=24 && (!i || x.left>=r[i-1].right-1));
            }"""), (view, width, "navigation")
            if view == "market":
                geometry = page.evaluate("""() => {
                  const box = sel => document.querySelector(sel).getBoundingClientRect();
                  const amount=box('.fact .amount'), chart=box('.hero > :last-child');
                  const concentration=box('[aria-label="Capital Concentration"]');
                  return [chart.left>=amount.right-1, chart.top>=amount.bottom,concentration.top>=chart.bottom-1];
                }""")
                assert geometry[2] and (geometry[0] or geometry[1]), (width, geometry)
                if width in (1280, 320):
                    assert geometry[0 if width == 1280 else 1], (width, "hero layout")
            if width not in (1280, 320):
                continue
            page.screenshot(path=out / f"{view}-{width}.png", full_page=view not in ("model", "receipt"))
            violations = page.evaluate("""async()=> (await axe.run({runOnly:{type:'tag',
                values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations
                .map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary])""")
            assert not violations, (view, width, violations)
        print(view, "passed", flush=True)
    assert not errors, errors
    browser.close()
