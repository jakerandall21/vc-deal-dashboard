"""Touch interaction and narrow screen regressions. Local synthetic data only."""
import os
import re
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

from atlas_browser import fixture


def run():
    data = fixture()
    origin = "http://127.0.0.1:" + str(int(os.getenv("PORT", "3000")))
    engine = os.getenv("MOBILE_ENGINE", "chromium")
    with sync_playwright() as pw:
        browser = (pw.webkit.launch() if engine == "webkit"
                   else pw.chromium.launch(executable_path=os.getenv("CHROMIUM")))
        page = browser.new_page(viewport=dict(width=390, height=844), is_mobile=True,
                                has_touch=True, device_scale_factor=2, reduced_motion="reduce")
        page.set_default_timeout(8500)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        def mock(route):
            key = urlparse(route.request.url).path.split("/")[-1]
            if key in data:
                route.fulfill(json=data[key])
            else:
                route.fulfill(status=404)

        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin + "/") else r.abort())
        page.route("**/api/data/**", mock)

        def button(name):
            return page.get_by_role("button", name=name, exact=True)

        def go(query):
            page.goto(origin + "/?" + query)
            expect(page.get_by_text("Synthetic Demo", exact=True).first).to_be_visible()
            page.evaluate("document.fonts.ready")

        def resize(width, height):
            page.set_viewport_size(dict(width=width, height=height))
            page.evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")

        def fit():
            assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
                [...document.querySelectorAll('dialog[open]')].every(d => d.scrollWidth <= d.clientWidth + 1)
            """), (engine, page.url, page.viewport_size)

        core = page.get_by_role("navigation", name="Views")
        chart = page.get_by_label("Inspect Monthly History")
        scope = page.get_by_role("region", name="Data Scope")
        market = page.get_by_role("region", name="Market Filters")
        go("v=overview")
        initial = page.url
        # A vertical swipe over a chart must scroll, never commit a new period.
        if engine == "chromium":
            cdp = page.context.new_cdp_session(page)
            rect = chart.bounding_box()
            x, y = rect["x"] + 150, rect["y"] + 186
            for i in range(8):
                cdp.send("Input.dispatchTouchEvent", dict(type="touchStart" if not i else "touchMove",
                         touchPoints=[dict(x=x, y=y - 23 * i)]))
                page.wait_for_timeout(30)
            cdp.send("Input.dispatchTouchEvent", dict(type="touchEnd", touchPoints=[]))
            page.wait_for_function("scrollY > 50")
            assert page.url == initial
            expect(page.get_by_label("Month Inspection")).to_have_count(0)
            go("v=overview")
        chart.tap(position=dict(x=170, y=140))
        controls = page.get_by_role("group", name="Month Inspection")
        expect(controls).to_be_visible()
        prev = chart.get_attribute("aria-valuenow")
        button("Previous Month").tap()
        expect(chart).to_have_attribute("aria-valuenow", str(int(prev) - 1))
        assert page.url == initial
        button("Close Inspection").tap()
        expect(controls).to_have_count(0)
        assert page.url == initial
        chart.tap(position=dict(x=212, y=120))
        chosen = data["meta.json"]["months"][int(chart.get_attribute("aria-valuenow"))]
        controls.get_by_role("button", name=re.compile("^Apply ")).tap()
        expect(page).to_have_url(re.compile("from=" + chosen))
        assert parse_qs(urlparse(page.url).query)["to"] == [chosen]
        expect(scope).to_contain_text("$525M · 4 deals")
        go("v=overview")
        for width, height in [(320, 568), (375, 667), (390, 844), (430, 932), (568, 320), (768, 1024)]:
            resize(width, height)
            fit()
            if width <= 640:
                assert page.evaluate("""() => [...document.querySelectorAll(
                    '.bar nav button,.bar > div > button,[aria-label="Period Presets"] button'
                )].every(n => n.offsetHeight >= 44 && n.offsetWidth >= 42)"""), width
            market.get_by_role("button", name="Filters").tap()
            form = page.get_by_role("dialog", name="Filters")
            expect(form).to_be_visible()
            fit()
            form.get_by_role("button", name="Close", exact=True).tap()
            expect(form).not_to_be_visible()
        resize(390, 844)
        page.locator("button[data-branch=tech]").tap()
        page.locator("button[data-tile=software]").tap()
        expect(page.get_by_label("Inspect Segment")).to_be_visible()
        page.locator("button[data-tile=residual]").tap()
        expect(page.get_by_role("dialog")).to_contain_text("$600M · 12 deals")
        button("Close").tap()
        # Persistent navigation must be hittable deep in the market map.
        assert core.evaluate("""n => Math.abs(n.getBoundingClientRect().bottom - innerHeight) < 1""")
        core.get_by_text("Companies").tap()
        expect(market).to_contain_text("Technology / Business & Productivity Software")
        expect(scope).to_contain_text("$6.30B · 48 deals")
        expect(scope).to_contain_text("$5.70B · 36 rounds")
        market.get_by_role("button", name=re.compile("^Filters")).tap()
        form.get_by_role("combobox", name="Geography", exact=True).select_option("us")
        form.get_by_role("combobox", name="Stage", exact=True).select_option("seed")
        expect(button("Apply Filters")).to_be_disabled()
        button("Keep Geography").tap()
        form.get_by_role("combobox", name="Theme", exact=True).select_option("crypto")
        expect(form.get_by_role("status")).to_contain_text("$1.80B · 12 rounds")
        button("Apply Filters").tap()
        expect(scope).to_contain_text("$1.80B · 12 rounds")
        expect(scope).to_contain_text("$6.30B · 48 deals")
        go("v=deals&desk=companies")
        for width in [320, 360, 390, 430, 480, 600]:
            resize(width, 740)
            fit()
            assert page.get_by_label("Company View").evaluate("""n =>
                new Set([...n.children].map(b => b.offsetTop)).size === 1"""), width
        resize(390, 844)
        page.locator("summary", has_text="Arbor").first.tap()
        deal = page.locator('button[data-deal="d82-0"]').first
        deal.tap()
        expect(page.locator("h1")).to_have_text("Arbor")
        jump = page.get_by_label("Jump To Company Section")
        jump.select_option("company-evidence")
        expect(page.locator("#company-evidence")).to_be_in_viewport()
        jump.select_option("company-funding")
        expect(page.locator("#company-funding")).to_be_in_viewport()
        page.locator(".events button").first.tap()
        expect(page.locator("#company-round")).to_be_in_viewport()
        button("Back to Companies").tap()
        expect(deal).to_be_in_viewport()
        button("Rounds").tap()
        expect(page.get_by_label("Sort Deals")).to_be_visible()
        core.get_by_text("Investors").tap()
        page.locator('[data-name="Acorn"]').tap()
        expect(page).to_have_url(re.compile("investor=Acorn"))
        core.get_by_text("Industries").tap()
        expect(core.get_by_text("Industries")).to_have_attribute("aria-current", "page")
        go("v=overview")
        button("Search or Ask Atlas").tap()
        page.get_by_role("button", name=re.compile("^Ask Atlas")).tap()
        box = page.get_by_role("dialog", name="Ask Atlas")
        field = box.get_by_label("Ask a Question")
        field.tap()
        resize(375, 428)
        fit()
        expect(field).to_be_in_viewport()
        expect(button("Send Question")).to_be_in_viewport()
        button("Close Ask Atlas").tap()
        expect(box).not_to_be_visible()
        assert not errors, errors
        browser.close()
        print(engine, "mobile navigation, chart, filters, scope, profiles and search passed")


if __name__ == "__main__":
    run()
