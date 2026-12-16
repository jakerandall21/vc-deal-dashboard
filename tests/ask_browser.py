"""Synthetic investor questions with contrasting year-over-year and roll-forward results."""
import os
import re
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright
from atlas_browser import fixture

src=fixture()
src["meta.json"]["stages"]=[dict(id="angel", name="Pre-Seed & Angel"),dict(id="seed",name="Seed")]
for deal in src["deals.json"]:
    deal["series"]=["Series A1","Series A",None][int(deal["companyId"][1:])]
    deal["type"]="Seed Round" if deal["stage"]==1 else "Angel (individual)"
    if deal["companyId"]=="c0":
        deal["desc"]="Vertical software for insurance companies automating risk assessment."
    if deal["id"]=="d82-0":
        deal["size"]+=1250
        for cube in src["cubes.json"].values():
            cube["cap"][82*4]+=1250

out=Path("work/visual")
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page=browser.new_page(viewport=dict(width=1350,height=930))
    page.set_default_timeout(7000)
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.route("**/api/data/**",lambda r:r.fulfill(json=src[urlparse(r.request.url).path.split("/")[-1]]) if urlparse(r.request.url).path.split("/")[-1] in src else r.fulfill(status=404))
    page.goto("http://127.0.0.1:"+os.getenv("PORT","3000")+"/")
    page.get_by_text("Synthetic Demo",exact=True).first.wait_for()
    page.add_script_tag(path="node_modules/axe-core/axe.min.js")
    def button(name):
        return page.get_by_role("button",name=name,exact=True)
    box=page.get_by_role("dialog",name="Ask Atlas")
    def layouts(label):
        for w in [1350,1100,820,650,390,320]:
            page.set_viewport_size(dict(width=w,height=875))
            page.evaluate("document.fonts.ready")
            assert page.evaluate("document.documentElement.scrollWidth")<=w,(w,label)
            assert page.evaluate("Array.from(document.querySelectorAll('dialog[open]')).every(d=>d.scrollWidth<=d.clientWidth+1)"),(w,label)
            if w in (1350,320):
                page.screenshot(path=out/f"ask-{label}-{w}.png")
                violations=page.evaluate("""async()=> (await axe.run({runOnly:{type:'tag',
                    values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations
                    .map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary])""")
                assert not violations, (label,w,violations)
        page.set_viewport_size(dict(width=1350,height=875))
    def ask(q):
        field=box.get_by_label("Ask a Question")
        field.fill(q)
        field.press("Enter")
        expect(box.locator("[data-latest] h3")).to_have_text(q)
    layouts("home")
    button("Search or Ask Atlas").click()
    page.get_by_role("button",name=re.compile("^Ask Atlas")).click()
    layouts("empty")
    ask("What drove the increase in November funding?")
    expect(box).to_contain_text("Capital Rose by $1.25B")
    expect(box).to_contain_text("Nov 2024")
    expect(box).to_contain_text("Arbor")
    layouts("answer")
    ask("Exclude the three largest financings. How does that change the picture?")
    expect(box).to_contain_text("Capital Was Flat")
    box.get_by_text("Sources & Calculation").click()
    expect(box).to_contain_text("d82-0")
    box.get_by_role("link",name="Open Analysis").click()
    expect(page).to_have_url(re.compile("ex=custom"))
    expect(page.get_by_role("region",name="Data Scope")).to_contain_text("$50")
    page.go_back()
    expect(box).to_contain_text("Capital Was Flat")
    button("New Chat").click()
    ask("Show me companies building vertical software for insurance")
    expect(box).to_contain_text("Arbor")
    expect(box).to_contain_text("Description")
    expect(box).to_contain_text("Keyword + Concept Search")
    layouts("discovery")
    page.set_viewport_size(dict(width=320,height=875))
    assert box.get_by_text("Arbor",exact=True).first.bounding_box()["y"] < box.get_by_label("Ask a Question").bounding_box()["y"]-70
    page.set_viewport_size(dict(width=1350,height=875))
    ask("Who led these rounds?")
    expect(box).to_contain_text("Most Active Lead Investors")
    button("New Chat").click()
    ask("What were the top 10 seed deals in 2025?")
    expect(box).to_contain_text("10 selected rounds of 12 matching")
    expect(box).to_contain_text("$1.25B")
    expect(box).to_contain_text("Cedar")
    expect(box).not_to_contain_text("Arbor")
    layouts("seed")
    button("Adjust Filters").click()
    filters=box.get_by_role("form",name="Answer Filters")
    expect(filters.get_by_label("Stage")).to_have_value("1")
    filters.get_by_label("Period").select_option("2024")
    filters.get_by_label("Stage").select_option("0")
    filters.get_by_label("Region").select_option("0")
    filters.get_by_label("Ranking").select_option("3")
    layouts("filters")
    button("Update Ranking").click()
    latest=box.locator("[data-latest]")
    expect(latest).to_contain_text("3 selected rounds of 24 matching")
    expect(latest).to_contain_text("United States · Pre-Seed & Angel · Top 3 Rounds")
    expect(latest).to_contain_text("Jan 2024 – Dec 2024")
    expect(latest).to_contain_text("$600M")
    ask("Who led these rounds?")
    expect(latest).to_contain_text("Oak")
    expect(latest).not_to_contain_text("Elm")
    button("New Chat").click()
    ask("What are the ten largest Series A rounds from last year?")
    expect(latest).to_contain_text("Series A · Top 10 Rounds")
    expect(latest).to_contain_text("Jan 2024 – Dec 2024")
    expect(latest).to_contain_text("10 selected rounds of 12 matching")
    expect(latest).to_contain_text("$1.50B")
    expect(latest).to_contain_text("Birch")
    expect(latest).not_to_contain_text("Arbor")
    layouts("series-a")
    ask("Which investors appeared multiple times?")
    expect(latest).to_contain_text("Repeat Investors")
    ask("Compare their activity with 2023")
    expect(latest).to_contain_text("Repeat Investor Activity")
    expect(latest).to_contain_text("Jan 2023")
    layouts("comparison")
    ask("Show me the underlying companies")
    expect(latest).to_contain_text("Companies by Repeat Investor")
    expect(latest).to_contain_text("Birch")
    for _ in range(3):
        button("Undo").click()
    expect(latest).to_contain_text("Series A · Top 10 Rounds")
    box.get_by_text("Sources & Calculation").click()
    expect(latest).to_contain_text("Series Unreported in Source Market")
    box.get_by_text("Sources & Calculation").click()
    button("Adjust Filters").click()
    expect(filters.get_by_label("Reported Series")).to_have_value("Series A")
    filters.get_by_label("Reported Series").select_option(label="Series A1")
    button("Update Ranking").click()
    expect(latest).to_contain_text("Series A1 · Top 10 Rounds")
    expect(latest).to_contain_text("$2.00B")
    ask("Who led these rounds?")
    expect(latest).to_contain_text("Oak")
    expect(latest).not_to_contain_text("Maple")
    button("New Chat").click()
    ask("Which enterprise AI companies raised Series A rounds last year, had previously raised less than $50M, and attracted a new institutional lead?")
    expect(box.get_by_role("alert")).to_contain_text("Prior funding")
    layouts("limits")
    button("Run This Search").click()
    expect(latest).to_contain_text("enterprise ai")
    button("New Chat").click()
    ask("Show me individual $30M rounds")
    expect(box.get_by_role("alert")).to_contain_text("Individual financings start at $100M")
    page.keyboard.press("Escape")
    expect(box).not_to_be_visible()
    page.keyboard.press("Control+k")
    search=page.get_by_placeholder("Search Atlas")
    search.fill("What was the capital invested YTD?")
    search.press("Enter")
    expect(box).to_contain_text("Dec 2025")
    assert not errors, errors
    browser.close()
    print("Ask Atlas browser checks passed")
