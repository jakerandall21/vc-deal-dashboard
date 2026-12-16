"""Exercise research figures and downloads against synthetic dashboard records."""

import csv
import os
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

from atlas_browser import fixture


def run():
    data = fixture()
    deals = {row["id"]: row for row in data["deals.json"]}
    # Keep every source amount and cube unchanged. Create a tied first date,
    # one unidentifiable issuer, and one estimated amount.
    deals["d0-1"].update(company="Arbor", companyId="c0")
    deals["d83-0"].update(companyId="")
    deals["d83-1"].update(est=True)
    port = int(os.getenv("PORT", "3000"))
    december = "&from=2025-12&to=2025-12"
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        page.set_default_timeout(8000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))

        def mock(route):
            name = urlparse(route.request.url).path.split("/")[-1]
            if name in data:
                route.fulfill(json=data[name])
            else:
                route.fulfill(status=404)

        page.route("**/api/data/**", mock)

        def go(query):
            page.goto(f"http://127.0.0.1:{port}/?{query}")
            expect(page.get_by_text("Synthetic Demo", exact=True).first).to_be_visible()

        def export(label):
            with page.expect_download() as download:
                page.get_by_role("button", name=label, exact=True).click()
            with download.value.path().open(encoding="utf-8-sig", newline="") as source:
                reader = csv.DictReader(source)
                assert len(reader.fieldnames) == len(set(reader.fieldnames))
                return list(reader)

        # One $50M aggregate and three records ($200M + $150M + $125M).
        go("v=explore&chart=monitor" + december)
        summary = page.locator('[data-chart="Monthly Changes"]')
        share = summary.get_by_text("Top 10 Share", exact=True).locator("..").locator("strong")
        expect(share).to_have_text("90.5%")
        expect(page.locator('[data-chart="Monthly Recorded Rounds"]')).to_contain_text("Est. $150M")
        for scope in ("st=seed", "band=low"):
            go("v=explore&chart=monitor&" + scope + december)
            expect(share).to_have_text("—")
            expect(summary).to_contain_text("Ranking requires verified")

        # Theme peak must follow the tagged subset, not the $475M described total.
        go("v=explore&chart=themes&topic=ai" + december)
        trend = page.locator('[data-chart="Theme Activity"]')
        expect(trend).to_contain_text("Peak With Tag · $325M")
        page.get_by_role("button", name="Without AI Tag", exact=True).click()
        expect(trend).to_contain_text("Peak Without Tag · $150M")

        go("v=industries&b=tech" + december)
        ranking = page.locator('[data-chart="Largest Companies"]')
        expect(ranking).to_contain_text("Top 2 · 52.4%")
        expect(ranking).not_to_contain_text("Arbor")
        go("v=explore&chart=structure" + december)
        metrics = export("Export Metrics")
        median = next(r for r in metrics if r["Metric"] == "Median Round Size ($M)")
        assert median["Current"] == "150" and median["Current Sample"] == "3"
        assert median["Comparison"] == "150" and median["Dashboard Comparison"] == "Nov 2025"

        go("v=deals&from=2019-01&to=2019-01&deal=d0-0")
        expect(page.get_by_label("Round Evidence")).to_contain_text("Tied First Date")
        go("v=explore&chart=coverage&field=prior&missing=1&from=2019-01&to=2019-01")
        expect(page.get_by_label("Selected Field")).to_contain_text("No Earlier Recorded Date")

        go("v=explore&chart=context&ex=custom&omit=%5B%22deal%2Fd83-1%22%5D" + december)
        signals = export("Export Signals")
        assert len(signals) == 1
        row = signals[0]
        assert row["Period"] == "Dec 2025" and row["Custom Exclusion IDs"] == "deal/d83-1"
        assert row["Capital ($M)"] == "375" and row["Deals"] == "3"
        assert row["Prior Treasury Date"].startswith("2025-11")
        assert not errors, errors
        browser.close()
        print("Financial research checks passed")


if __name__ == "__main__":
    run()
