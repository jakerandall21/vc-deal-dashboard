"""A November close whose LTM growth and monthly roll-forward intentionally differ."""

import csv
import os
import re
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright
from atlas_browser import fixture


def run():
    data = fixture()
    meta = data["meta.json"]
    months = [f"{2019 + i // 12}-{i % 12 + 1:02}" for i in range(11, 95)]
    meta.update(months=months, dataEnd=months[-1], preliminaryFrom="2026-09", pulledOn="2026-12-14")
    for d in data["deals.json"]:
        m = d["m"]
        d["date"] = months[m] + "-15"
        if m >= 72 and d["companyId"] == "c0":
            extra = 400 if m == 83 else 100
            d["size"] += extra
            for cube in data["cubes.json"].values():
                cube["cap"][4*m] += extra

    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        page = browser.new_page()
        page.set_default_timeout(8000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))

        def mock(route):
            key = urlparse(route.request.url).path.split("/")[-1]
            if key in data:
                route.fulfill(json=data[key])
            else:
                route.fulfill(status=404)

        page.route("**/api/data/**", mock)
        base = "http://127.0.0.1:" + os.getenv("PORT", "3000") + "/?"

        def go(query):
            page.goto(base + query)
            expect(page.get_by_text("Synthetic Demo", exact=True).first).to_be_visible()

        def button(name):
            return page.get_by_role("button", name=name, exact=True)

        def export(name):
            with page.expect_download() as download:
                button(name).click()
            with download.value.path().open(encoding="utf-8-sig", newline="") as source:
                reader = csv.DictReader(source)
                assert len(reader.fieldnames) == len(set(reader.fieldnames))
                rows = list(reader)
                assert all(None not in row and None not in row.values() for row in rows)
                return rows

        go("v=overview")
        expect(button("Year Over Year · Dec 2024 – Nov 2025")).to_be_visible()
        expect(page.get_by_role("group", name="Chart Measure")).to_contain_text("+23.8%")
        button("YTD").click()
        expect(button("Year Over Year · Jan 2025 – Nov 2025")).to_be_visible()
        totals = export("Export Market Totals")
        assert len(totals) == 11
        assert sum(float(r["Capital ($M)"]) for r in totals) == 7175
        assert sum(float(r["Paired Capital ($M)"]) for r in totals) == 5775
        assert totals[-1]["Paired Months"] == "Nov 2025"
        for key, label in [("1M","Nov 2025"), ("3M","Sep 2025 – Nov 2025"), ("12M","Dec 2024 – Nov 2025")]:
            button(key).click()
            expect(button("Year Over Year · " + label)).to_be_visible()

        go("v=explore&chart=rolling")
        comparison = page.get_by_role("region", name="Period Change")
        for label in ("Dec 2025 – Nov 2026", "Dec 2024 – Nov 2025", "+$1.50B", "+23.8%"):
            expect(comparison).to_contain_text(label)
        roll = page.locator("details").filter(has_text="Monthly Roll-Forward")
        expect(roll).not_to_have_attribute("open", "")
        roll.locator("summary").click()
        for label in ("11 months", "Nov 2025 – Oct 2026", "+$400M"):
            expect(roll).to_contain_text(label)
        button("Window Data").click()
        values = export("Export Rolling Data")
        assert values[-1]["Period Change ($M)"] == "1500"
        assert values[-1]["One-Month Change ($M)"] == "400"
        assert values[-1]["Comparison End"] == "2025-11"
        assert all(row["Period Change ($M)"] == "" for row in values[:12])
        page.keyboard.press("Escape")
        button("Earlier Rolling Window").click()
        expect(comparison).to_contain_text("Nov 2024 – Oct 2025")
        expect(comparison).to_contain_text("+$1.10B")
        button("Use This Window").click()
        expect(page.get_by_role("region",name="Market Filters")).to_contain_text("Nov 2025 – Oct 2026")

        # With no full year of prior coverage, the receipt must not fall back to a quarter.
        go("v=explore&chart=rolling&from=2026-09&to=2026-11&compare=2025-09&end=2020-06")
        expect(button("Use This Window")).to_be_disabled()
        page.locator('button[title="Explain Rolling Total"]').click()
        expect(page.get_by_role("dialog")).to_contain_text("Comparison predates coverage")
        expect(page.get_by_role("dialog")).not_to_contain_text("Jan 2020 to Mar 2020")
        page.keyboard.press("Escape")

        go("v=explore&chart=compare&axis=period&vs=2025-11")
        expect(page.get_by_text("These periods overlap",exact=False)).to_be_visible()
        expect(page.get_by_role("region",name="Market Comparison")).to_have_count(0)
        page.get_by_label("Market B", exact=True).select_option("2024-12")
        page.get_by_text("Monthly Values", exact=True).click()
        rows = export("Export Monthly Values")
        assert rows[-1]["A Month"]=="2026-11" and rows[-1]["B Month"]=="2025-11"
        assert "Global VC" in rows[-1]["A Market"] and "Nov 2025" in rows[-1]["B Market"]

        go("v=explore&chart=breadth&trend=growth")
        page.get_by_text("Monthly Values", exact=True).click()
        row = export("Export Monthly Values")[-1]
        assert row["Growth Base Month"]=="2025-11"
        assert abs(float(row["A · All Rounds · Capital Growth (%)"])-400/525*100)<1e-8

        # A temporary one-month report must not change subsequent reports' dates.
        go("v=overview&from=2026-04&to=2026-06&compare=2025-04")
        button("Search or Ask Atlas").click()
        page.get_by_placeholder("Search Atlas").fill("Monthly Changes")
        page.get_by_role("option",name=re.compile("Monthly Changes")).first.click()
        expect(page.locator('[data-chart="Monthly Changes"]')).to_contain_text("Jun 2026 vs. May 2026")
        page.reload()
        button("Market").click()
        expect(button("Year Over Year · Apr 2025 – Jun 2025")).to_be_visible()
        assert parse_qs(urlparse(page.url).query)["from"] == ["2026-04"]
        go("v=overview&to=2026-10")
        expect(button("Year Over Year · Nov 2024 – Oct 2025")).to_be_visible()
        page.goto(base+"v=overview&from=2025-12&to=2026-11&compare=2025-11")
        expect(page.get_by_role("alert").first).to_contain_text("ends before the selection")
        data["cubes.json"]["ig"]["cap"][0] += 1
        page.goto(base+"v=overview")
        expect(page.get_by_text("Market figures withheld",exact=False)).to_be_visible()
        expect(button("Export Market Totals")).to_be_disabled()
        expect(page.get_by_role("group",name="Chart Measure")).to_have_count(0)
        assert not errors, errors
        browser.close()
        print("Financial period checks passed")


if __name__ == "__main__":
    run()
