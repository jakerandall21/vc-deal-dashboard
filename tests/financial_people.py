"""Check investor attribution, list scope, and company drill paths on synthetic data."""

import csv
import os
from urllib.parse import urlencode, urlparse

from playwright.sync_api import expect, sync_playwright

from atlas_browser import fixture


def run():
    data = fixture()
    rows = {d["id"]: d for d in data["deals.json"]}
    # Same amounts and cubes. New Fund participated in the comparison month
    # and led only in December. Roster duplicates must not add appearances.
    rows["d71-0"]["investors"] = "New Fund; Acorn"
    rows["d83-0"].update(investors="New Fund; Acorn; Acorn", post=0)
    rows["d83-1"].update(est=True)
    rows["d83-2"].update(companyId="")
    december = "&from=2025-12&to=2025-12&compare=2024-12"
    port = int(os.getenv("PORT", "3000"))

    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        page.set_default_timeout(8000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        def mock(route):
            key = urlparse(route.request.url).path.split("/")[-1]
            if key in data:
                route.fulfill(json=data[key])
            else:
                route.fulfill(status=404)

        page.route("**/api/data/**", mock)

        def go(query):
            page.goto(f"http://127.0.0.1:{port}/?{query}")
            expect(page.get_by_text("Synthetic Demo", exact=True).first).to_be_visible()

        def button(name):
            return page.get_by_role("button", name=name, exact=True)

        def export(label):
            with page.expect_download() as download:
                button(label).click()
            with download.value.path().open(encoding="utf-8-sig", newline="") as source:
                reader = csv.DictReader(source)
                assert len(reader.fieldnames) == len(set(reader.fieldnames))
                return list(reader)

        # Search within the alphabetical list is a display order, not a size rank.
        go("v=deals&sort=company&find=Birch&page=2&from=2025-01&to=2025-12")
        visible = export("Export Visible Rows")
        assert [r["Display Position"] for r in visible] == ["11", "12"]
        assert all(r["Sort"] == "Company A–Z" and r["Search"] == "Birch" for r in visible)
        assert all(r["Matching Rounds"] == "12" and r["Exported Rounds"] == "2" for r in visible)
        assert all(r["PitchBook Company ID"] == "c1" and "Rank" not in r for r in visible)

        # Header discovery groups only released IDs. An unlinked round counts
        # toward coverage but never becomes an additional identified company.
        button("Companies").click()
        expect(button("By Company")).to_have_attribute("aria-pressed", "true")
        expect(page.locator(".dintro")).to_contain_text("3 identified companies")
        groups = export("Export Visible Companies")
        assert len(groups) == 4 and sum(int(r["Matching Rounds"]) for r in groups) == 36
        assert sum(float(r["Full Round Value ($M)"]) for r in groups) == 5700
        ids = [i for row in groups for i in row["PitchBook Deal IDs"].split(" | ")]
        assert len(set(ids)) == len(ids) == 36
        assert [r["PitchBook Deal IDs"] for r in groups if r["Unlinked Record"]] == ["d83-2"]
        assert sum(int(r["Estimated Size Count"]) for r in groups) == 1
        disclosure = page.locator("summary", has_text="Arbor").first
        disclosure.focus()
        disclosure.press("Enter")
        previous = page.locator('button[data-deal="d82-0"]')
        previous.click()
        expect(page.locator("h1")).to_have_text("Arbor")
        expect(button("Previous Company")).to_be_disabled()
        button("Back to Companies").click()
        expect(previous).to_be_focused()
        page.set_viewport_size({"width": 320, "height": 780})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.set_viewport_size({"width": 1280, "height": 900})
        page.get_by_label("Search Company or Investor").fill("Oak")
        expect(page.get_by_role("status")).to_contain_text("11 matching rounds")
        filtered = export("Export Visible Companies")
        assert len(filtered) == 1 and float(filtered[0]["Full Round Value ($M)"]) == 2200
        page.locator('button[data-deal="d82-0"]').first.click()
        expect(page.locator(".history")).to_contain_text("$2.20B in 11 rounds")
        expect(page.locator(".history .events [data-outside]")).to_have_count(73)
        button("Back to Companies").click()
        button("Rounds").click()
        expect(page.get_by_label("Sort Deals")).to_be_visible()

        go("v=deals&desk=investors" + december)
        ranking = {r["Investor"]: r for r in export("Export Ranking")}
        assert ranking["New Fund"]["Prior Deal IDs"] == "d71-0"
        assert ranking["New Fund"]["Deal IDs"] == "d83-0"
        assert ranking["Acorn"]["Participant Rounds"] == "3"
        assert ranking["Acorn"]["Comparison"] == "Dec 2024"
        button("New vs Prior").click()
        expect(page.locator('[data-name="New Fund"]')).to_have_count(0)
        page.get_by_label("Investor Role").select_option("leads")
        expect(page.locator('[data-name="New Fund"]')).to_be_visible()
        expect(page.get_by_text("Only lead names absent in Dec 2024", exact=False)).to_be_visible()
        expect(page.locator('[data-chart="New Fund · Activity"]')).to_have_attribute("data-rolling", "true")

        go("v=deals&desk=investors&investor=Maple" + december)
        expect(page.locator('button[data-deal="d83-1"]')).to_contain_text("Est. $150M")
        page.get_by_text("Reconcile Investor Activity", exact=True).click()
        records = export("Export Rounds")
        assert len(records) == 1 and records[0]["Company ID"] == "c1"
        assert records[0]["Full round ($M)"] == "150" and records[0]["Size Estimated"] == "yes"

        # Comparison arrows stay within the selected companies in selection order.
        peers = urlencode({"peers": '["company/c1","company/c0"]'})
        go("v=deals&desk=compare&" + peers + december)
        page.locator('button[data-deal="d83-1"]').click()
        expect(button("Previous Company")).to_be_disabled()
        button("Next Company").click()
        expect(page.locator("h1")).to_have_text("Arbor")
        expect(button("Next Company")).to_be_disabled()
        detail = page.locator(".roundhero")
        expect(detail.get_by_role("button", name="New Fund", exact=True)).to_have_count(1)
        expect(detail.get_by_role("button", name="Acorn", exact=True)).to_have_count(1)
        expect(detail).to_contain_text("Unmapped")
        expect(detail).not_to_contain_text("$0.00M")
        button("Back to Comparison").click()
        expect(page.locator('button[data-deal="d83-0"]')).to_be_focused()

        go("v=deals&deal=d83-2" + december)
        expect(page.locator(".identity")).to_contain_text("Company ID unavailable")
        expect(page.locator(".events button")).to_have_count(1)
        go("v=industries&l=software&geo=us" + december)
        page.locator("button.irank.resid").click()
        expect(page.get_by_role("dialog")).to_contain_text("no independent size split")
        assert not errors, errors
        browser.close()
        print("Financial people checks passed")


if __name__ == "__main__":
    run()
