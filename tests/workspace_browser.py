"""Two separate pilot members use the same server handler and disjoint browser storage."""
import json
import os
import subprocess
import re
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from atlas_browser import fixture

source = fixture()
base = "http://127.0.0.1:" + os.getenv("PORT", "3000") + "/"
shots = Path("work/visual")
shots.mkdir(parents=True, exist_ok=True)
errors = []
offline = False


def button(page, label):
    return page.get_by_role("button", name=label, exact=True)


def dialog(page):
    return page.get_by_role("dialog", name="Workspaces")


def layouts(page, name):
    for width in (1280, 320):
        page.set_viewport_size({"width": width, "height": 850})
        page.evaluate("document.fonts.ready")
        page.screenshot(path=shots / f"{name}-{width}.png")
        assert page.evaluate("document.documentElement.scrollWidth") == width
        assert page.evaluate("Array.from(document.querySelectorAll('dialog')).every(d=>d.scrollWidth<=d.clientWidth+1)")
        failures = page.evaluate("""async()=> (await axe.run({runOnly:{type:"tag",
          values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]}})).violations
          .map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary])""")
        assert not failures, (name, width, failures)
    page.set_viewport_size({"width": 1280, "height": 850})


with subprocess.Popen(["node", "tests/pilot-repository.mjs"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as repo, sync_playwright() as driver:
    def serve(route):
        if offline:
            return route.fulfill(status=503, json={"error": "Workspace unavailable."})
        repo.stdin.write((route.request.post_data or "null") + "\n")
        repo.stdin.flush()
        resp = json.loads(repo.stdout.readline())
        route.fulfill(status=resp["status"], body=resp["body"], content_type="application/json")

    browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    a, b = browser.new_page(), browser.new_page()
    for page in (a, b):
        page.set_default_timeout(6500)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("**/api/workspace", serve)
        page.route("**/api/data/**", lambda r: r.fulfill(json=source[r.request.url.split('/')[-1]]) if r.request.url.split('/')[-1] in source else r.fulfill(status=404))
        page.goto(base + "?v=overview&from=2025-10&to=2025-12&compare=2024-10&geo=us")
        expect(page.get_by_text("Synthetic Demo", exact=True).first).to_be_visible()
        page.add_script_tag(path="node_modules/axe-core/axe.min.js")
        button(page, "Workspaces").click()
        expect(dialog(page).get_by_role("link",name=re.compile("Capital by Round Size"))).to_be_visible()
    layouts(a, "workspace")
    button(a, "Save Current View").click()
    a.get_by_label("View Name").fill("US Growth")
    layouts(a, "save-team")
    button(a, "Save to Team").click()
    expect(dialog(a).get_by_text("US Growth",exact=True)).to_be_visible()
    button(b, "Save Current View").click()
    b.get_by_label("View Name").fill("IC Review")
    dialog(b).get_by_role("combobox", name="Period").select_option("fixed")
    button(b, "Save to Team").click()
    expect(dialog(b)).to_contain_text("A teammate made a change")
    expect(dialog(b)).to_contain_text("US Growth")
    button(b, "Save to Team").click()
    expect(dialog(b).get_by_text("IC Review",exact=True)).to_be_visible()
    button(a,"Refresh").click()
    expect(dialog(a)).to_contain_text("IC Review")
    button(a,"Manage").click()
    button(a,"Archive IC Review").click()
    expect(dialog(a)).to_contain_text("View archived")
    button(a,"Restore").click()
    expect(dialog(a)).to_contain_text("View restored")
    button(a,"Back to Views").click()
    dialog(a).get_by_text("IC Review",exact=True).click()
    expect(a).to_have_url(re.compile("asof=SYNTHETIC"))
    dialog(b).get_by_text("US Growth",exact=True).click()
    for page in (a,b):
        expect(page).to_have_url(re.compile("compare=2024-10"))
        expect(page.get_by_role("region",name="Data Scope")).to_contain_text("$1.58B")
        expect(button(page,"Year Over Year · Oct 2024 – Dec 2024")).to_be_visible()
    assert a.get_by_role("group", name="Chart Measure").inner_text() == b.get_by_role("group", name="Chart Measure").inner_text()
    button(a,"Workspaces").click()
    button(a,"+ New Workspace").click()
    a.get_by_label("Workspace Name").fill("Software")
    button(a,"Create Workspace").click()
    expect(dialog(a)).to_contain_text("Workspace created")
    dialog(a).get_by_text("Team Watchlist",exact=True).click()
    a.get_by_label("Find Company").fill("Arbor")
    a.get_by_role("button",name=re.compile(r"^\+ Arbor")).click()
    expect(button(a,"Remove Arbor")).to_be_visible()
    expect(a.get_by_text("Software · Watchlist")).to_be_visible()
    b.goto(a.url)
    expect(button(b,"Remove Arbor")).to_be_visible()
    expect(b.locator('[data-chart="Watchlist"]')).to_contain_text("$600M")
    b.get_by_label("Find Company").fill("Birch")
    b.get_by_role("button",name=re.compile(r"^\+ Birch")).click()
    expect(button(b,"Remove Birch")).to_be_visible()
    button(a,"Refresh").click()
    expect(button(a,"Remove Birch")).to_be_visible()
    expect(a.locator('[data-chart="Watchlist"]')).to_contain_text("$1.05B")
    layouts(a,"team-watchlist")
    a.locator('[data-deal="d83-0"]').click()
    button(a,"Next Company").click()
    expect(a.locator("h1")).to_have_text("Birch")
    button(a,"Back to Watchlist").click()
    expect(button(a,"Remove Birch")).to_be_visible()
    a.get_by_label("Choose Watchlist").select_option("")
    expect(button(a,"Remove Birch")).to_have_count(0)
    expect(a.get_by_text("Watchlist saved in this browser.",exact=False)).to_be_visible()
    button(b,"Workspaces").click()
    button(b,"Personal").click()
    b.get_by_label("View Name").fill("My Private List")
    button(b,"Save Current View").click()
    expect(dialog(b)).to_contain_text("My Private List")
    button(a,"Workspaces").click()
    button(a,"Personal").click()
    expect(dialog(a)).not_to_contain_text("My Private List")
    offline = True
    button(a,"Team").click()
    expect(dialog(a)).to_contain_text("Workspace unavailable.")
    offline = False
    button(dialog(a),"Refresh").click()
    expect(dialog(a)).to_contain_text("Capital by Round Size")
    # A fixed link is shared between browsers. The question stays in the first browser.
    for page in (a, b):
        page.keyboard.press("Escape")
        expect(dialog(page)).not_to_be_visible()
    button(a, "Search or Ask Atlas").click()
    a.get_by_role("button",name=re.compile("^Ask Atlas")).click()
    question = "What drove the change in November funding?"
    field = a.get_by_label("Ask a Question")
    field.fill(question)
    field.press("Enter")
    button(a, "Save Team View").click()
    a.get_by_label("View Name").fill("November Review")
    button(a, "Save to Team").click()
    expect(a.get_by_role("status").filter(has_text="Saved to the team workspace.")).to_be_visible()
    button(b, "Workspaces").click()
    if button(b,"Team").count():
        button(b,"Team").click()
    dialog(b).get_by_label("Team Workspace").select_option("team")
    expect(dialog(b)).not_to_contain_text(question)
    dialog(b).get_by_text("November Review",exact=True).click()
    expect(b).to_have_url(re.compile("from=2025-11"))
    expect(b).to_have_url(re.compile("compare=2024-11"))
    expect(b).to_have_url(re.compile("asof=SYNTHETIC"))
    saved=b.get_by_role("dialog",name="Ask Atlas")
    expect(saved).to_contain_text("Saved Answer · November Review")
    expect(saved).to_contain_text("Capital Was Flat")
    expect(saved).not_to_contain_text(question)
    expect(saved.get_by_role("alert")).to_have_count(0)
    assert not errors, errors
    browser.close()
    repo.stdin.close()
    print("Workspace collaboration, personal isolation, recovery, layout and accessibility passed")
