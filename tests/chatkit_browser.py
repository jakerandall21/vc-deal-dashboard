"""Exercise the hosted ChatKit component against loopback synthetic data only."""
import os
import re
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright
from ask_fixture import research_fixture

src = research_fixture()
out = Path("work/visual")
out.mkdir(parents=True, exist_ok=True)
errors, requests = [], []
rank = "What are the ten largest Series A rounds from last year?"
cdn = "https://cdn.platform.openai.com/deployments/chatkit/"
axe = """async () => (await axe.run({runOnly:{type:'tag',
    values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations
    .map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary])"""


def serve(route):
    key = urlparse(route.request.url).path.split("/")[-1]
    if key in src:
        route.fulfill(json=src[key])
    else:
        route.fulfill(status=404)


def button(name):
    return page.get_by_role("button", name=name, exact=True)


def frame():
    page.wait_for_timeout(100)
    for _ in range(150):
        for f in page.frames:
            if f.url.startswith(cdn) and f.locator('[contenteditable=true]').count():
                return f
        page.wait_for_timeout(100)
    raise AssertionError("ChatKit never became ready")


def ask(question):
    composer = frame().locator('[contenteditable=true]').first
    composer.fill(question)
    composer.press("Enter")


def check(label, width):
    page.set_viewport_size(dict(width=width, height=875))
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(350)
    assert page.evaluate("document.documentElement.scrollWidth") <= width
    assert box.evaluate("n=>n.scrollWidth<=n.clientWidth+1")
    violations = page.evaluate(axe)
    assert not violations, (label, width, violations)
    if not box.get_attribute("data-details"):
        assert frame().evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    box.screenshot(path=out/f"chatkit-{label}-{width}.png")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(
        ignore_https_errors=os.getenv("ATLAS_TEST_PROXY_CA") == "1",
        viewport=dict(width=1350, height=875),
    )
    page.set_default_timeout(15000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: requests.append(urlparse(r.url).path))
    page.route("**/api/data/**", serve)
    page.goto("http://localhost:" + str(int(os.getenv("PORT", "3000"))) + "/")
    page.get_by_text("Synthetic Demo", exact=True).first.wait_for()
    page.add_script_tag(path="node_modules/axe-core/axe.min.js")
    box = page.get_by_role("dialog", name="Ask Atlas")
    button("Search or Ask Atlas").click()
    page.get_by_role("button", name=re.compile("^(Resume )?Ask Atlas")).click()
    frame().get_by_text("Largest Series A Rounds Last Year").click()
    expect(frame().get_by_text("10 selected rounds of 12 matching")).to_be_visible()
    expect(frame().get_by_text("$1.50B", exact=True)).to_be_visible()
    check("rank", 1350)
    check("rank", 320)
    frame().get_by_text("Full Answer & Sources").click()
    expect(box).to_contain_text("$1.50B")
    expect(box).to_contain_text("Jan 2024")
    expect(box).to_contain_text("Maple")
    box.get_by_text("Sources & Calculation").click()
    expect(box).to_contain_text("Series Unreported in Source Market")
    check("proof", 320)
    check("proof", 1350)
    button("Back to Chat").click()
    ask("Which investors appeared multiple times?")
    expect(frame().get_by_text("Repeat Investors", exact=True)).to_be_visible()
    expect(frame().get_by_text("Who led these rounds?")).to_have_count(0)
    frame().get_by_text("Full Answer & Sources").first.click()
    expect(box).to_contain_text("Earlier Answer")
    expect(box).to_contain_text("Largest Financings")
    expect(button("Adjust Filters")).to_have_count(0)
    button("Back to Chat").click()
    button("Undo").click()
    expect(frame().get_by_text("10 selected rounds of 12 matching")).to_be_visible()
    button("Edit Last Question").click()
    expect(frame().locator("[contenteditable=true]").first).to_contain_text(rank)
    button("Cancel Edit").click()
    expect(frame().get_by_text("10 selected rounds of 12 matching")).to_be_visible()
    frame().get_by_text("Who led these rounds?").click()
    expect(frame().get_by_text("Most Active Lead Investors")).to_be_visible()
    button("Undo").click()
    expect(frame().get_by_text("10 selected rounds of 12 matching")).to_be_visible()
    button("Sources").click()
    button("Adjust Filters").click()
    filters = box.get_by_role("form", name="Answer Filters")
    filters.get_by_label("Reported Series").select_option(label="Series A1")
    button("Update Ranking").click()
    expect(box).to_contain_text("Series A1 · Top 10 Rounds")
    expect(box).to_contain_text("$2.00B")
    button("Back to Chat").click()
    expect(frame().get_by_text("$2.00B", exact=True)).to_be_visible()
    button("Close Ask Atlas").click()
    button("Search or Ask Atlas").click()
    page.get_by_role("button", name=re.compile("^(Resume )?Ask Atlas")).click()
    expect(frame().get_by_text("$2.00B", exact=True)).to_be_visible()
    ask("Who led these rounds?")
    expect(frame().get_by_text("Oak", exact=True)).to_be_visible()
    # An explicit one-turn follow-up must expire on commit. No New Chat.
    expect(box).to_contain_text("Dashboard · Global VC")
    button("Use Last Answer").click()
    expect(box).to_contain_text("Last Answer · Series A1")
    ask("How many deals were there?")
    expect(frame().get_by_text("10", exact=True).last).to_be_visible()
    expect(box).to_contain_text("Dashboard · Global VC")
    expect(button("Use Last Answer")).to_have_attribute("aria-pressed","false")
    ask("How many deals were there?")
    expect(frame().get_by_text("48", exact=True).last).to_be_visible()
    button("Sources").click()
    expect(box).to_contain_text("All Sizes")
    expect(box).not_to_contain_text("Series A1")
    button("Back to Chat").click()
    ask("Top 5 Seed rounds last year")
    expect(frame().get_by_text("5 selected rounds of 12 matching")).to_be_visible()
    ask("What was total VC funding in 2025?")
    expect(frame().get_by_text("$7.55B", exact=True).last).to_be_visible()
    button("New Chat").click()
    frame().get_by_text("Repeat Investors in the Top 10").click()
    expect(frame().get_by_text("Full Answer & Sources")).to_have_count(2)
    expect(frame().get_by_text("Repeat Investors", exact=True)).to_be_visible()
    button("New Chat").click()
    ask("How much did Acorn invest in 2025?")
    expect(frame().get_by_text(re.compile("Investor checks are unavailable"))).to_be_visible()
    expect(frame().get_by_text("Full Answer & Sources")).to_have_count(0)
    expect(frame().get_by_text("How many deals did Acorn back in 2025?", exact=True)).to_be_visible()
    frame().get_by_text("Run This Search").click()
    expect(frame().get_by_text("36", exact=True).last).to_be_visible()
    ask("What was the biggest Seed round in 2025?")
    expect(frame().get_by_text("1 selected round of 12 matching")).to_be_visible()
    ask("How many unique companies raised $100M+ in 2025?")
    expect(frame().get_by_text("Identified Companies", exact=True)).to_be_visible()
    expect(frame().get_by_text("3", exact=True).last).to_be_visible()
    button("New Chat").click()
    ask("Show me individual $30M rounds")
    expect(frame().get_by_text(re.compile("Individual financings start at"))).to_be_visible()
    ask("Which companies raised Series A rounds last year, had previously raised less than $50M?")
    frame().get_by_text("Run This Search").click()
    expect(frame().get_by_text("Full Answer & Sources")).to_be_visible()
    button("Standard View").click()
    expect(box.get_by_label("Ask a Question")).to_be_visible()
    expect(box).to_contain_text("Series A")
    button("New Chat").click()
    page.keyboard.press("Escape")
    expect(box).not_to_be_visible()
    page.keyboard.press("Control+k")
    search = page.get_by_placeholder("Search Atlas")
    search.fill(rank)
    search.press("Enter")
    expect(frame().get_by_text("10 selected rounds of 12 matching")).to_be_visible()
    assert not errors, errors
    assert "/api/chatkit" not in requests
    assert "/api/plan" not in requests

    page.route(cdn + "chatkit.js", lambda r: r.abort())
    page.reload()
    page.get_by_text("Synthetic Demo", exact=True).first.wait_for()
    page.keyboard.press("Control+k")
    search.fill(rank)
    search.press("Enter")
    expect(box).to_contain_text("ChatKit unavailable")
    expect(box).to_contain_text("$1.50B")
    expect(box.get_by_label("Ask a Question")).to_be_visible()
    browser.close()
    print("ChatKit desktop, mobile, evidence, follow-ups, editing and fallback verified")
