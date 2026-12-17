"""Run with Python Playwright against a local Atlas build. Every data request is synthetic."""
import csv
import os
import re
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright


def fixture():
    months = [f"{2019 + m // 12}-{m % 12 + 1:02}" for m in range(84)]
    meta = dict(
        months=months, dataEnd=months[-1], pulledOn="2026-01-15", preliminaryFrom="2025-11",
        runId="SYNTHETIC", universe="Test", checks=[], codeMap=[], notes=[], cubeTotals={}, dealFloor=100,
        branches=[dict(id="tech", name="Technology")],
        leaves=[dict(id="software", branch="tech", name="Business & productivity software")],
        geos=[dict(id="us", name="United States")],
        stages=[dict(id="seed", name="Seed"), dict(id="early", name="Early Stage")],
        bands=[dict(id="low", name="Under $100M"), dict(id="ge100", name="$100M+")],
    )
    dims = dict(it=["leaf", "stage"], ig=["leaf", "geo"], **{"is": ["leaf", "band"]},
                tgs=["stage", "geo", "band"])
    cubes = {k: dict(dims=v, **{x: [] for x in ["m", "cap", "n"] + v}) for k, v in dims.items()}
    deals = []
    for m in range(len(months)):
        for i, amount in enumerate([200, 150, 125, 50]):
            cell = dict(m=m, leaf=0, geo=0, stage=int(i == 2), cap=amount, n=1, band=int(i != 3))
            for cube in cubes.values():
                for key in cell:
                    if key in cube:
                        cube[key].append(cell[key])
            if i == 3:
                continue
            deals.append(dict(
                m=m, id=f"d{m}-{i}", companyId=f"c{i}", company=["Arbor", "Birch", "Cedar"][i],
                date=months[m]+"-15", size=amount, stage=None if (m,i)==(83,0) else cell["stage"],
                leaf=0, geo=0, type="VC", city="Austin", country="US", investors="Acorn",
                leads="New Fund" if (m,i)==(83,0) else ["Oak", "Maple", "Elm"][i],
                verticals="Workflow automation" if i!=2 else "Cloud management",
                keywords=["AI", "Blockchain", "Enterprise software, AI"][i],
                desc="Cybersecurity" if i == 0 else None,
            ))
    return {"meta.json":meta, "cubes.json":cubes, "deals.json":deals}


def run():
    data = fixture()
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        page = browser.new_page(viewport={"width":1280, "height":900})
        page.set_default_timeout(6500)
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
            page.goto("http://127.0.0.1:"+str(int(os.getenv("PORT", "3000")))+"/?"+query)
            expect(page.get_by_text("Synthetic Demo", exact=True).first).to_be_visible()

        def button(label):
            return page.get_by_role("button", name=label, exact=True)

        def csv_rows(label):
            with page.expect_download() as download:
                button(label).click()
            with download.value.path().open(encoding="utf-8-sig") as f:
                records=csv.DictReader(f)
                assert len(set(records.fieldnames))==len(records.fieldnames), (label,records.fieldnames)
                return list(records)

        scope=page.get_by_role("region", name="Data Scope", exact=True)
        # The plot, active measure, company overlay, exports and windows all
        # describe the same records, including months outside both windows.
        go("v=overview")
        plot=page.get_by_role("slider",name="Inspect Monthly History")
        rows=page.get_by_role("region", name="Largest Financings")
        rows.get_by_role("button",name=re.compile("^Highlight Arbor")).first.click()
        contribution=page.get_by_role("status",name="Company Contribution")
        expect(contribution).to_contain_text("$2.40B · 38.1% of Capital")
        expect(plot).to_have_attribute("aria-valuetext",re.compile("38.1% of Monthly Capital"))
        page.get_by_role("group",name="Chart Measure").get_by_role("button",name=re.compile("^Deal Count")).click()
        expect(contribution).to_contain_text("12 of 48 Deals · 25.0%")
        expect(plot).to_have_attribute("aria-valuetext",re.compile("25.0% of Monthly Deals"))
        rows.get_by_role("button",name=re.compile("^Open Arbor")).first.click()
        button("Back to Market").click()
        expect(contribution).to_contain_text("12 of 48 Deals")
        page.reload()
        expect(contribution).to_contain_text("12 of 48 Deals")
        button("View Data Table").click()
        monthly=csv_rows("Export Monthly Data")
        assert len(monthly)==84 and sum(r["Period Role"]=="Comparison" for r in monthly)==12
        assert all(float(r["Arbor ($M)"])==200 and r["Arbor Rounds"]=="1" for r in monthly)
        page.keyboard.press("Escape")
        rows.get_by_role("button",name=re.compile("^Clear Highlight for Arbor")).first.click()
        expect(contribution).to_have_count(0)
        expect(scope).to_contain_text("$6.30B · 48 deals")
        expect(button("Model Scenario")).to_have_count(0)
        # Old links are still reproducible, including every earlier month.
        go("v=overview&ex=custom&omit=%5B%22company%2Fc0%22%5D")
        expect(scope).to_contain_text("$3.90B · 36 deals")
        button("View Data Table").click()
        assert all(float(r["Capital ($M)"])==325 and r["Deals"]=="3" for r in csv_rows("Export Monthly Data"))
        page.keyboard.press("Escape")
        button("Restore All").click()
        expect(scope).to_contain_text("$6.30B · 48 deals")
        plot.press("Shift+ArrowLeft")
        expect(scope).to_contain_text("$1.05B · 8 deals")
        plot.press("Escape")
        expect(scope).to_contain_text("$6.30B · 48 deals")
        plot.press("Shift+ArrowLeft")
        plot.press("Enter")
        expect(scope).to_contain_text("$1.05B · 8 deals")
        expect(page.get_by_role("region",name="Market Filters")).to_contain_text("Nov 2025 – Dec 2025")
        page.go_back()
        expect(scope).to_contain_text("$6.30B · 48 deals")
        go("v=overview&st=seed")
        facts=page.get_by_role("region",name="Sub-Industry Detail")
        expect(facts).not_to_contain_text("Deals Under $100M")
        button("Clear All Filters").click()
        expect(scope).to_contain_text("$6.30B · 48 deals")
        expect(facts).to_contain_text("Deals Under $100M")
        expect(facts).to_contain_text("3.2% of Capital")
        # Preview never mutates a share link. Headings and tiles drill directly,
        # with a matching table path for tiny or zero-area cells.
        market=page.get_by_role("region",name="Market Map",exact=True)
        technology=market.locator("button[data-branch=tech]")
        software=market.locator("button[data-tile=software]")
        technology.press("ArrowDown")
        expect(software).to_be_focused()
        expect(page.get_by_label("Inspect Sub-Industry")).to_have_value("software")
        assert "cell" not in parse_qs(urlparse(page.url).query)
        technology.press("Enter")
        expect(technology).to_have_count(0)
        assert parse_qs(urlparse(page.url).query)["b"]==["tech"]
        software.press("Enter")
        workflow=market.locator("button[data-tile=workflow]")
        residual=market.locator("button[data-tile=residual]")
        expect(workflow).to_be_visible()
        expect(page.get_by_label("Inspect Segment")).to_have_value("workflow")
        expect(market.get_by_role("region",name="Segment Detail")).to_contain_text("$4.20B")
        residual.press("Enter")
        expect(page.get_by_role("dialog")).to_contain_text("$600M · 12 deals")
        page.keyboard.press("Escape")
        expect(residual).to_be_focused()
        button("All Segments").click()
        segments=csv_rows("Export Market Map")
        assert sum(float(r["Capital ($M)"]) for r in segments)==6300
        assert sum(int(r["Deals"]) for r in segments)==48
        assert sum(int(r["Deals"]) for r in segments if r["Segment"]=="Workflow Automation")==24
        page.get_by_role("dialog").get_by_role("button",name="Workflow Automation",exact=True).click()
        expect(scope).to_contain_text("$4.20B · 24 rounds")
        assert parse_qs(urlparse(page.url).query)["seg"]==["workflow"]
        page.locator("button[data-deal]").first.click()
        expect(page.get_by_role("heading",name="Arbor",exact=True).first).to_be_visible()
        button("Back to Companies").click()
        expect(scope).to_contain_text("$4.20B · 24 rounds")
        button("Business & Productivity Software").click()
        expect(workflow).to_be_focused()
        market.get_by_role("button",name="Technology",exact=True).click()
        expect(software).to_be_focused()
        assert parse_qs(urlparse(page.url).query)["cell"]==["software"]
        market.get_by_role("button",name="All Industries",exact=True).click()
        expect(technology).to_be_focused()
        software.click()
        expect(workflow).to_be_visible()
        page.go_back()
        expect(software).to_be_focused()
        button("All Sub-Industries").click()
        cells=csv_rows("Export Market Map")
        assert len(cells)==1 and cells[0]["Deals"]=="48" and cells[0]["Under $100M Deals"]=="12"
        assert cells[0]["Share (%)"]=="100" and cells[0]["Change (pp)"]=="0"
        page.keyboard.press("Escape")
        button("First $100M+").click()
        firsts=page.get_by_role("region",name="First Recorded $100M+ Rounds")
        expect(firsts).to_contain_text("No unique first")
        button("All").click()
        expect(firsts).to_contain_text("3 Rounds")
        expect(scope).to_contain_text("$44.10B · 336 deals")
        page.reload()
        expect(button("First $100M+")).to_have_attribute("aria-pressed","true")
        button("First Round Details").click()
        first=csv_rows("Export Financings")
        assert sorted(x["Deal ID"] for x in first)==["d0-0","d0-1","d0-2"]
        assert sum(float(x["Capital ($M)"]) for x in first)==475
        expect(page.get_by_role("dialog")).to_contain_text("249 are repeats")
        page.get_by_role("dialog").get_by_role("button",name="Oak",exact=True).click()
        expect(page.get_by_role("heading",name="Oak",exact=True).first).to_be_visible()

        # The map spans all themes, while the financing list is theme-specific.
        go("v=overview&theme=crypto&pin=d83-1&cell=software")
        expect(facts).to_contain_text("Outside the list theme")
        facts.get_by_role("button",name=re.compile("Arbor")).click()
        button("Back to Market").click()
        expect(scope).to_contain_text("$1.80B · 12 rounds")
        returned=parse_qs(urlparse(page.url).query)
        assert returned["pin"]==["d83-1"] and returned["cell"]==["software"]

        # The mobile picker, count measure, comparison window and stage all
        # survive a complete drill. A list overlay must not shrink the map.
        page.set_viewport_size({"width":320,"height":900})
        go("v=overview&from=2025-11&to=2025-12&compare=2024-11&st=seed&ms=n&theme=crypto")
        market.get_by_role("combobox",name="All Industries").select_option("tech")
        expect(technology).to_have_count(0)
        software.click()
        expect(market).to_contain_text("Unverified Remainder")
        expect(market).to_contain_text("All Themes")
        residual.click()
        expect(page.get_by_role("dialog")).to_contain_text("$300M · 3 deals")
        page.keyboard.press("Escape")
        workflow.click()
        expect(page.locator(".dintro")).to_contain_text("3 rounds")
        selected=parse_qs(urlparse(page.url).query)
        assert all(selected[k]==[v] for k,v in dict(ms="n",st="seed",seg="workflow",compare="2024-11",backTheme="crypto").items())
        assert "theme" not in selected
        button("Business & Productivity Software").click()
        expect(workflow).to_be_focused()
        assert parse_qs(urlparse(page.url).query)["theme"]==["crypto"]
        assert page.evaluate("document.body.scrollWidth===innerWidth")
        page.set_viewport_size({"width":1280,"height":900})

        go("v=overview&from=2025-10&to=2025-12&compare=2024-10")
        # March through May, drawn backwards. The 12-month custom offset
        # follows the selected range and commits once on release.
        target=plot.locator("svg > rect").first
        expect(target).to_be_visible()
        box=target.bounding_box()
        step=box["width"]/3
        y=box["y"]+box["height"]*.6
        page.mouse.move(box["x"]-4.5*step,y)
        page.mouse.down()
        page.mouse.move(box["x"]-6.5*step,y,steps=4)
        expect(scope).to_contain_text("$1.58B · 12 deals")
        assert "from=2025-10" in page.url
        page.mouse.up()
        expect(page.get_by_role("region",name="Market Filters")).to_contain_text("Mar 2025 – May 2025")
        assert parse_qs(urlparse(page.url).query)["compare"]==["2024-03"]
        page.go_back()
        expect(page.get_by_role("region",name="Market Filters")).to_contain_text("Oct 2025 – Dec 2025")
        mix=page.get_by_role("combobox",name="Breakdown")
        mix.select_option("stage")
        expect(page.get_by_role("region",name="Stage Breakdown")).to_contain_text("Seed")
        mix.select_option("theme")
        expect(page.get_by_role("region",name="Themes",exact=True)).to_contain_text("Themes May Overlap")
        expect(scope).to_contain_text("$1.58B · 12 deals")

        # Company AND round exclusions are a union. The current-period removal
        # includes 12 Arbor rounds and one Birch ID, while comparison has Arbor only.
        go("v=overview")
        button("Workspaces").click()
        button("Personal").click()
        page.get_by_role("dialog",name="Workspaces").get_by_role("button",name=re.compile("^Scenarios")).click()
        model=page.get_by_role("dialog",name="Model Scenario")
        model.get_by_role("button",name=re.compile("Arbor")).first.click()
        expect(model).to_contain_text("$3.90B")
        button("Individual Rounds").click()
        page.get_by_label("Search Exclusions").fill("d83-1")
        model.get_by_role("button",name=re.compile("Birch")).first.click()
        expect(model).to_contain_text("$3.75B")
        page.get_by_label("Scenario Name").fill("Test Scenario")
        model.get_by_role("button", name="Save", exact=True).click()
        button("Apply Scenario").click()
        expect(scope).to_contain_text("$3.75B · 35 deals")
        button("Impact").click()
        receipt=page.get_by_role("dialog", name="Calculation")
        expect(receipt).to_contain_text("$3,750M")
        expect(receipt).to_contain_text("$3,900M")
        page.keyboard.press("Escape")
        page.reload()
        expect(scope).to_contain_text("$3.75B · 35 deals")
        button("Research").click()
        page.get_by_role("dialog",name="Research").get_by_role("button",name=re.compile("^Market Structure")).click()
        expect(page.get_by_role("heading",name="Market Structure")).to_be_visible()
        expect(page.get_by_role("region",name="Capital by Company History")).to_contain_text("$3.75B")
        assert len(csv_rows("Export Metrics"))==5
        button("All Reports").click()
        page.get_by_role("dialog",name="Research").get_by_role("button",name=re.compile("^Rolling Trends")).click()
        expect(page.get_by_role("region",name="Rolling Trends")).to_contain_text("$3.75B")
        slider=page.get_by_role("slider",name="Inspect Rolling Windows")
        slider.press("ArrowLeft")
        expect(page.get_by_label("Window Ending",exact=True)).to_have_value("71")
        page.reload()
        expect(page.get_by_label("Window Ending",exact=True)).to_have_value("71")
        expect(scope).to_contain_text("$3.75B · 35 deals")
        button("Restore All").click()
        expect(scope).to_contain_text("$6.30B · 48 deals")
        button("Market").click()
        button("Workspaces").click()
        button("Personal").click()
        page.get_by_role("dialog",name="Workspaces").get_by_role("button",name=re.compile("^Scenarios")).click()
        model.get_by_role("button",name=re.compile("^Test Scenario")).click()
        expect(model).to_contain_text("$3.75B")
        page.keyboard.press("Escape")
        page.goto("http://127.0.0.1:"+str(int(os.getenv("PORT", "3000")))+"/?ex=custom&omit=%5B%22deal%2Fd83-0%22%5D&st=seed")
        expect(page.get_by_text(re.compile("An excluded round has no mapped stage")).first).to_be_visible()
        button("Clear Stage").click()
        expect(scope).to_contain_text("$6.10B · 47 deals")
        page.goto("http://127.0.0.1:"+str(int(os.getenv("PORT", "3000")))+"/?ex=custom&omit=%5B%22deal%2Fmissing%22%5D")
        expect(page.locator("main").get_by_role("alert")).to_contain_text("No partial scenario")
        button("Restore All Rounds").click()
        expect(scope).to_contain_text("$6.30B · 48 deals")


        # Filters are staged, and each scope remains independently auditable.
        go("v=overview")
        scope=page.get_by_role("region", name="Data Scope")
        market=page.get_by_role("region", name="Market Filters")
        expect(scope).to_contain_text("$6.30B · 48 deals")
        expect(scope).to_contain_text("$5.70B · 36 rounds")
        button("Filters").click()
        form=page.get_by_role("dialog",name="Filters")
        expect(form.get_by_role("combobox",name="Sub-Industry",exact=True)).to_be_disabled()
        form.get_by_role("combobox",name="Industry",exact=True).select_option("tech")
        form.get_by_role("combobox",name="Sub-Industry",exact=True).select_option("software")
        form.get_by_role("combobox",name="Geography",exact=True).select_option("us")
        form.get_by_role("combobox",name="Stage",exact=True).select_option("seed")
        expect(button("Apply Filters")).to_be_disabled()
        expect(form.get_by_role("alert")).to_contain_text("Industry supports only one")
        button("Keep Geography").click()
        expect(form.get_by_role("combobox",name="Stage",exact=True)).to_have_value("")
        form.get_by_role("combobox",name="Theme",exact=True).select_option("crypto")
        preview=form.get_by_role("status",name="Selection Preview")
        expect(preview).to_contain_text("$6.30B · 48 deals")
        expect(preview).to_contain_text("$1.80B · 12 rounds")
        button("Apply Filters").click()
        expect(scope).to_contain_text("$1.80B · 12 rounds")
        expect(market).to_contain_text("Technology / Business & Productivity Software")
        button("Data Scope").click()
        detail=page.get_by_role("dialog",name="Data Scope")
        expect(detail).to_contain_text("Unverified Remainder")
        expect(detail).to_contain_text("$600M")
        expect(detail).to_contain_text("Matching Records")
        page.keyboard.press("Escape")
        page.get_by_role("navigation",name="Views").get_by_role("button",name="Companies").click()
        expect(page.locator(".dintro")).to_contain_text("12 rounds")
        market.get_by_role("button",name=re.compile("^Filters")).click()
        form.get_by_role("combobox",name="Geography",exact=True).select_option("")
        form.get_by_role("combobox",name="Deal Size",exact=True).select_option("low")
        expect(form).to_contain_text("clears the incompatible theme")
        expect(preview).to_contain_text("Aggregate Only")
        button("Cancel").click()
        expect(scope).to_contain_text("$1.80B · 12 rounds")
        button("Research").click()
        page.get_by_role("dialog",name="Research").get_by_role("button",name=re.compile("^Market Review")).click()
        expect(page.get_by_text("Paused on This Page",exact=True)).to_be_visible()
        expect(scope).to_contain_text("$5.70B · 36 rounds")
        button("All Reports").click()
        directory=page.get_by_role("dialog",name="Research")
        directory.get_by_role("button",name=re.compile("^Financing Research")).click()
        expect(scope).to_contain_text("Public Sources")
        expect(market).to_have_count(0)
        button("Return to Market Review").click()
        expect(scope).to_contain_text("$6.30B · 48 deals")
        page.get_by_role("navigation",name="Views").get_by_role("button",name="Companies").click()
        expect(page.locator(".dintro")).to_contain_text("12 rounds")
        button("Clear All Filters").click()
        expect(scope).to_contain_text("$5.70B · 36 rounds")
        market.get_by_role("button",name=re.compile("^Period")).click()
        button("Latest Month").click()
        expect(page.get_by_role("status",name="Selection Preview")).to_contain_text("$525M · 4 deals")
        button("Apply Period").click()
        expect(scope).to_contain_text("$525M · 4 deals")
        page.reload()
        expect(scope).to_contain_text("$475M · 3 rounds")
        page.locator("button[data-deal]").first.click()
        page.locator(".events button").last.click()
        expect(page.get_by_role("status").filter(has_text="outside the selected records")).to_be_visible()
        button("Return to Selected Round").click()
        expect(page.get_by_text("outside the selected records", exact=False)).to_have_count(0)
        go("v=overview&geo=us&st=seed")
        expect(page.get_by_role("region",name="Industry Breakdown")).to_contain_text("Industry supports one")
        expect(page.get_by_role("region",name="Market Map")).to_have_count(0)
        button("Filters").click()
        form.get_by_role("combobox",name="Worldwide Exclusions").select_option("m100")
        expect(button("Apply Filters")).to_be_disabled()
        expect(form.get_by_role("alert")).to_contain_text("no mapped stage")
        button("Cancel").click()
        expect(scope).to_contain_text("$4.80B · 36 deals")
        expect(scope).to_contain_text("$4.00B · 23 rounds")
        go("v=deals&band=low")
        expect(scope).to_contain_text("Aggregate Only")
        expect(scope).to_contain_text("$600M · 12 deals")
        go("v=overview&from=2019-01&to=2019-12&geo=us&ex=top10")
        expect(scope).to_contain_text("$4.30B · 38 deals")
        button("Clear All Filters").click()
        expect(scope).to_contain_text("$6.30B · 48 deals")
        expect(market).to_contain_text("Jan 2019 – Dec 2019")
        page.go_back()
        expect(scope).to_contain_text("$4.30B · 38 deals")
        go("v=explore&chart=breadth&from=2019-01&to=2019-12&geo=us&ex=top10")
        # 12 months x ($200M + $150M + $125M + $50M), less ten $200M rounds.
        expect(scope).to_contain_text("$6.30B · 48 deals")
        expect(scope).to_contain_text("$4.30B · 38 deals")
        market.get_by_role("button",name=re.compile("^Filters")).click()
        expect(preview).to_contain_text("$6.30B · 48 deals")
        expect(preview).to_contain_text("$4.30B · 38 deals")
        button("Cancel").click()
        button("Data Scope").click()
        expect(detail).to_contain_text("$2.00B · 10 deals")
        expect(detail).to_contain_text("Record Coverage After Exclusions")
        page.keyboard.press("Escape")

        # 84 calendar months yield 73 consecutive 12-month windows. Every
        # comparison here exercises the actual controls, tables and exports.
        go("v=overview")
        button("Research").click()
        page.get_by_role("dialog",name="Research").get_by_role("button",name=re.compile("^Rolling Trends")).click()
        rolling=page.get_by_role("region",name="Rolling Trends",exact=True)
        expect(rolling).to_contain_text("1 / 73")
        drivers=page.get_by_role("region",name="Round Attribution",exact=True)
        expect(drivers).to_contain_text("Jan 2025 – Dec 2025")
        scrub=rolling.get_by_role("slider",name="Inspect Rolling Windows")
        scrub.press("ArrowLeft")
        expect(rolling.get_by_label("Window Ending",exact=True)).to_have_value("71")
        expect(drivers).to_contain_text("Dec 2024 – Nov 2025")
        expect(market).to_contain_text("Jan 2025 – Dec 2025")
        scrub.press("Home")
        expect(rolling).to_contain_text("first complete window")
        scrub.press("End")
        button("Window Data").click()
        expect(page.get_by_role("region",name="Rolling Windows").locator("tbody tr")).to_have_count(73)
        monthly=csv_rows("Export Rolling Data")
        assert monthly[0]["Window Start"]=="2019-01" and monthly[-1]["Window End"]=="2025-12"
        assert len(monthly)==73 and monthly[-1]["Status"]=="Preliminary"
        assert all(float(x["Capital ($M)"])==6300 and x["Deals"]=="48" for x in monthly)
        assert all(x["Rolling In ($M)"]=="525" and x["Rolling Out (positive) ($M)"]=="525" and x["One-Month Change ($M)"]=="0" for x in monthly[1:])
        page.keyboard.press("Escape")
        rolling.get_by_text("Monthly Roll-Forward",exact=True).click()
        button("Rolling In Dec 2025").click()
        expect(drivers.get_by_role("button",name="Rolling In",exact=True)).to_have_attribute("aria-pressed","true")
        expect(drivers).to_contain_text("$525M · 4 deals")
        incoming=csv_rows("Export Attribution")
        assert len(incoming)==3 and all(x["Date"].startswith("2025-12") for x in incoming)
        page.reload()
        expect(drivers).to_contain_text("$525M · 4 deals")
        drivers.get_by_role("button",name=re.compile("^Birch")).first.click()
        expect(button("Open Company")).to_be_visible()
        button("Open Company").click()
        button("Back to Research").click()
        expect(button("Open Company")).to_be_visible()
        expect(drivers.get_by_role("button",name="Rolling In",exact=True)).to_have_attribute("aria-pressed","true")
        button("Rolling Out Dec 2024").click()
        expect(drivers.get_by_role("button",name="Rolling Out",exact=True)).to_have_attribute("aria-pressed","true")
        outgoing=csv_rows("Export Attribution")
        assert len(outgoing)==3 and all(x["Date"].startswith("2024-12") for x in outgoing)
        drivers.get_by_role("button",name="Window",exact=True).click()
        button("Change by Company").click()
        expect(drivers).to_contain_text("Total Market Change")
        button("Change by Company").click()
        button("Deals · Rolling Deal Count").click()
        expect(rolling).to_contain_text("Deals by Round Size")
        button("Window Data").click()
        expect(page.get_by_role("region",name="Rolling Windows")).to_contain_text("One-Month Change (Deals)")
        page.keyboard.press("Escape")
        go("v=explore&chart=rolling&st=seed")
        expect(rolling).to_contain_text("Unmapped Stage")
        go("v=explore&chart=rolling&l=software&geo=us")
        expect(rolling).to_contain_text("Unverified Remainder")
        go("v=explore&chart=rolling&band=low")
        expect(drivers).to_contain_text("Only aggregates")
        go("v=explore&chart=rolling&from=2025-12&to=2025-12")
        expect(rolling).to_contain_text("Monthly Trend")
        button("Use 12 Months").click()
        expect(rolling).to_contain_text("Trailing 12 Months")


        go("v=explore&chart=themes&st=seed&band=ge100")
        table = page.get_by_label("Theme Reconciliation")
        expect(table.get_by_text("Stage Difference · $100M+").locator("..")).to_contain_text("200")
        assert table.get_by_text("Deals Under $100M").locator("..").locator("td").all_text_contents()==["0","0"]
        page.get_by_text("Period Values", exact=True).click()
        periods = csv_rows("Export Periods")
        assert sum(float(r["Stage Difference ($M)"]) for r in periods)==200
        assert all(float(r["Under $100M ($M)"])==0 for r in periods)

        go("v=industries&l=software&theme=crypto")
        segment = page.locator("button.irank").filter(has_text="Workflow Automation")
        expect(segment).to_contain_text("24")
        segment.click()
        expect(page.locator(".dintro")).to_contain_text("24 rounds")
        button("Business & Productivity Software").click()
        page.locator("button[aria-label*='Workflow Automation'][aria-label*='Subset']").click()
        expect(page.locator(".dintro")).to_contain_text("12 rounds")
        assert parse_qs(urlparse(page.url).query)["theme"]==["crypto"]
        button("Business & Productivity Software").click()
        button("Review Classifications").click()
        page.get_by_label("Evidence Strength").select_option("Mixed")
        field=page.get_by_label("Segment for Arbor")
        field.select_option("security")
        expect(page.get_by_role("dialog")).to_contain_text("Outside Selection")
        button("Apply Classification").click()
        expect(button("Undo")).to_be_visible()
        expect(page.get_by_label("Segment for Cedar")).to_be_focused()
        assert len(csv_rows("Export All Decisions")) == 84
        button("Undo").click()
        expect(field).to_have_value("")
        page.get_by_text("Local Classification History · 2").click()
        assert len(csv_rows("Export History")) == 2
        page.keyboard.press("Escape")

        go("v=deals&desk=investors")
        button("New vs Prior").click()
        page.locator('[data-name="New Fund"]').click()
        button("Network").click()
        page.wait_for_url("**panel=partners*")
        page.reload()
        expect(button("New vs Prior")).to_have_attribute("aria-pressed","true")
        expect(button("Network")).to_have_attribute("aria-pressed","true")
        tx = page.locator("button[data-deal]")
        expect(tx).to_have_count(1)
        tx.click()
        expect(button("Next Company")).to_be_disabled()
        expect(button("Previous Company")).to_be_disabled()
        button("Back to New Fund").click()
        expect(tx).to_be_focused()
        expect(button("Network")).to_have_attribute("aria-pressed","true")
        go("v=deals&desk=investors&role=leads&investor=Maple")
        page.get_by_label("Find Investor").fill("Oak")
        expect(page.locator('[data-chart="Investor Profile"] h2')).to_have_text("Maple")
        ranking=csv_rows("Export Ranking")
        assert len(ranking)==1 and ranking[0]["Investor"]=="Oak" and ranking[0]["Role"]=="Lead Rounds"
        assert len(ranking[0]["Deal IDs"].split(" | "))==int(ranking[0]["Lead Rounds"])==11
        page.set_viewport_size({"width":320,"height":800})
        button("Back to Ranking").click()
        trigger = page.locator('[data-name="Oak"]')
        trigger.click()
        expect(button("Back to Ranking")).to_be_in_viewport()
        button("Back to Ranking").click()
        expect(trigger).to_be_focused()
        go("v=explore&chart=themes&from=2019-01")
        slider=page.get_by_label("Inspect Theme Periods")
        expect(button("Earlier Periods")).to_be_enabled()
        slider.press("Home")
        expect(slider).to_have_value("0")
        slider.press("End")
        expect(slider).to_have_value("83")
        assert slider.evaluate("el=>el.parentNode.children[1].getBoundingClientRect().width")>=10
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        go("v=explore&chart=evidence&st=seed&band=ge100")
        expect(page.get_by_text("Stage Difference", exact=True)).to_be_visible()
        expect(page.get_by_text("Inspect Removed Rounds")).to_have_count(0)
        go("v=explore&chart=evidence&l=software")
        expect(page.get_by_text("Capital Coverage", exact=True)).to_be_visible()
        page.get_by_label("Remove Largest in Selection").select_option("5")
        expect(page).to_have_url(re.compile("take=5"))
        page.get_by_text("Inspect Removed Rounds").click()
        expect(page.locator("details").filter(has_text="Inspect Removed Rounds").locator("button")).to_have_count(10)
        page.locator("summary").filter(has_text="Issuer Library").click()
        expect(page.get_by_text("Unfunded Revolver",exact=True)).to_be_visible()
        page.get_by_label("Public Investor").select_option("Sequoia Capital")
        expect(page.get_by_text("Harvey ·",exact=False).first).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        page.get_by_label("Select Issuer").select_option("Commonwealth Fusion Systems")
        expect(page.get_by_role("link",name="cfs.energy ↗").first).to_have_attribute("rel","noreferrer noopener")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        page.locator("summary").filter(has_text="Data Quality").click()
        page.get_by_role("button",name="Stage Unmapped 1 / 36").click()
        expect(page.get_by_label("Review Queue",exact=True)).to_have_value("unmapped")
        assert len(csv_rows("Export Queue"))==1
        page.get_by_label("Review Queue", exact=True).select_option("repeat")
        expect(page).to_have_url(re.compile("queue=repeat"))
        page.get_by_label("Search Evidence by Company").fill("Arbor")
        records=csv_rows("Export Queue")
        assert len(records)==12 and all(r["Company"]=="Arbor" and r["Previous Recorded Date"]<r["Date"] for r in records)
        page.locator("article").get_by_role("button",name="Arbor").first.click()
        expect(page.get_by_label("Round Evidence")).to_contain_text("Days Earlier")
        expect(page.get_by_label("Round Evidence")).to_contain_text("Acorn")
        page.locator("summary").filter(has_text="SEC Issuer and Prior Yield Curve").click()
        expect(page.get_by_text("Treasury on ",exact=False).first).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        button("Back to Research").click()
        expect(page.get_by_label("Review Queue", exact=True)).to_have_value("repeat")
        go("v=explore&chart=evidence&band=low")
        expect(page.get_by_text("Aggregate only.",exact=False).first).to_be_visible()
        # Strong and weak evidence must stay disjoint. Keep the protected
        # source comparison synthetic, including the SEC archive response.
        record=data["deals.json"][-2]
        record.update(company="Elm Labs",companyId="new",pre=500,post=600,
                      synopsis="The round included $50 million of debt and $100 million in equity.")
        data["form-d.json"]=dict(through="2026q3",filings=[dict(
            name="Elm Labs Inc.",cik="123",number="021-123",city="Austin",
            sale=record["date"],filed=record["date"],amendment=False,versions=1,
            accession="0000000123-25-000001",first="0000000123-25-000001",kind=["Equity"],
            sold=100,offered=150)])
        go("v=explore&chart=evidence&queue=mismatch&gapOrder=1&proof=amount")
        expect(page.get_by_label("Order Evidence")).to_have_value("gap")
        expect(page.get_by_label("Filter by Evidence")).to_have_value("amount")
        expect(page.get_by_role("link",name="SEC Filing ↗")).to_be_visible()
        expect(page.get_by_text("Sold near valuation change",exact=False).first).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        exported=csv_rows("Export Queue")
        assert len(exported)==1 and exported[0]["Price Check"]=="Increase Below Size"
        assert exported[0]["SEC Sold ($M)"]=="100" and exported[0]["SEC Offered ($M)"]=="150"
        assert exported[0]["Post Less Pre and Size ($M)"]=="-50"
        assert exported[0]["Best Lead"]=="Amount Lead" and None not in exported[0]
        assert exported[0]["Component Sum ($M)"]=="150" and exported[0]["Component Sum Less Size ($M)"]=="0"
        page.get_by_label("Filter by Evidence").select_option("split")
        expect(page.get_by_text("Both Components",exact=True)).to_be_visible()
        page.get_by_label("Filter by Evidence").select_option("none")
        expect(page.get_by_text("No rounds match this queue.",exact=False)).to_be_visible()
        go("v=explore&chart=evidence&queue=largest&from=2019-01")
        exported=csv_rows("Export Queue")
        assert len(exported)==50 and exported[-1]["Selection Rank"]=="50"
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        # The review inherits selection, exact global exclusions and evidence.
        go("v=explore&chart=review")
        expect(page.get_by_label("Round Scenarios")).to_have_count(0)
        page.get_by_label("Round Selection").select_option("top10")
        expect(page.get_by_label("Round Selection")).to_have_value("top10")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        rows=csv_rows("Export Drivers")
        assert len(rows)==1 and int(rows[0]["Current Deals"])==38 and float(rows[0]["Current ($M)"])==4300
        page.get_by_label("Round Scenarios").get_by_role("button",name=re.compile("All Rounds")).click()
        expect(page.get_by_label("Round Selection")).to_have_value("all")
        button("Next Six Financings").click()
        expect(page.get_by_label("Selected Financing")).to_contain_text("7 of 36")
        page.reload()
        expect(page.get_by_label("Selected Financing")).to_contain_text("7 of 36")
        button("Previous Six Financings").click()
        expect(page.get_by_label("Selected Financing")).to_contain_text("1 of 36")
        button("Next Financing").click()
        expect(button("Previous Financing")).to_be_enabled()
        button("Back to List").click()
        assert page.evaluate('document.activeElement.getAttribute("aria-pressed")')=="true"
        page.get_by_label("Review Financings").select_option("mismatch")
        expect(page.get_by_label("Selected Financing")).to_contain_text("Elm Labs")
        expect(page.get_by_label("Selected Financing")).to_contain_text("Both Components")
        button("Open Queue").click()
        expect(page.get_by_label("Review Queue",exact=True)).to_have_value("mismatch")
        page.get_by_label("Research View").select_option("research")
        button("Breakdowns Only").click()
        expect(page).to_have_url(re.compile("breakdowns=1"))
        page.reload()
        expect(button("Breakdowns Only")).to_have_attribute("aria-pressed","true")
        assert len(csv_rows("Export Statements"))==15
        page.get_by_label("Research Investor").select_option("Sequoia Capital")
        expect(page).to_have_url(re.compile("backer=Sequoia"))
        assert len(csv_rows("Export Statements"))==4
        page.get_by_label("Research Issuer").select_option("Databricks")
        expect(page.get_by_text("Unfunded Revolver",exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        go("v=explore&chart=coverage")
        expect(page.get_by_text("Issuer index unavailable.", exact=False).first).to_be_visible()
        page.get_by_role("button", name=re.compile("^Named Lead")).click()
        expect(page).to_have_url(re.compile("field=lead"))
        button("Next Coverage Page").click()
        expect(button("Previous Coverage Page")).to_be_enabled()
        page.locator("summary").filter(has_text="Coverage by Period").click()
        page.get_by_label("Group Coverage By").select_option("month")
        groups=csv_rows("Export Groups")
        assert len(groups)==12 and sum(int(x["Covered Deals"]) for x in groups)==36
        summary=csv_rows("Export Summary")
        assert len(summary)==9 and int(summary[0]["Unavailable Deals"])==36
        exported=csv_rows("Export Coverage")
        assert len(exported)==36 and exported[0]["SEC Candidate Status"]=="Unavailable"
        page.get_by_label("Selected Field").get_by_role("button",name="Arbor").first.click()
        expect(page.get_by_label("Round Evidence")).to_be_visible()
        button("Back to Research").click()
        expect(page).to_have_url(re.compile("field=lead"))
        button("Outside · 0").click()
        expect(page).to_have_url(re.compile("missing=1"))
        page.reload()
        expect(button("Outside · 0")).to_have_attribute("aria-pressed","true")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        button("Market Context").click()
        slider=page.get_by_label("Signal Month",exact=True)
        slider.press("Home")
        expect(slider).to_have_value("0")
        signals=csv_rows("Export Signals")
        assert len(signals)==12 and signals[0]["Prior Treasury Date"]<signals[0]["Month"]
        assert sum(int(x["Deals"]) for x in signals)==48
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        # Future snapshots can revise prices without changing any monthly total.
        monthly=[{"month":ym,"cap":525,"n":4} for ym in data["meta.json"]["months"]]
        data["versions.json"]={
            "runs":[{"run":"original","pulled":"2026-01-01","monthly":monthly},
                    {"run":"SYNTHETIC","pulled":"2026-01-15","monthly":monthly}],
            "added":[],"revisions":{"previous":252,"current":252,"missing":0,"unchanged":251,"changed":1,"fields":{"post":1}},
            "timeline":[{"from":"original","to":"SYNTHETIC","previousPreliminaryFrom":"2025-09","preliminaryFrom":"2025-11",
                         "events":[{"id":"d83-0","kind":"changed","fields":["post"],"deltas":{"post":10}}]}]}
        go("v=explore&chart=monitor&from=2025-12&to=2025-12")
        page.get_by_text(re.compile("^Deal History · 1")).click()
        page.get_by_label("Search Release History").fill("Arbor")
        expect(page.get_by_role("region",name="Deal History",exact=True)).to_contain_text("post 10")
        assert not errors, errors
        browser.close()
        print("Atlas browser regressions passed")


if __name__ == "__main__":
    run()
