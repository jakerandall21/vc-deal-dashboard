"""Search profiles keep the same records as their destination. Synthetic data only."""
import os
import re
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

from ask_fixture import research_fixture

data = research_fixture()
origin = "http://127.0.0.1:" + os.getenv("PORT", "3000")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1300, "height": 850})
    page.set_default_timeout(8500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def mock(route):
        key = urlparse(route.request.url).path.split("/")[-1]
        if key in data:
            route.fulfill(json=data[key])
        else:
            route.fulfill(status=404)

    page.route("**/api/data/**", mock)
    drawer = page.get_by_role("dialog", name="Research Drawer")

    def profile(query, name):
        page.goto(origin + "/?" + query)
        expect(page.get_by_text("Synthetic Demo", exact=True).first).to_be_visible()
        page.keyboard.press("Control+k")
        field = page.get_by_placeholder("Search Atlas")
        field.fill(name)
        expect(page.get_by_role("option").filter(has_text=name).first).to_be_visible()
        field.press("Enter")
        expect(drawer.get_by_role("heading", name=name, exact=True)).to_be_visible()
        assert drawer.evaluate("d=>d.scrollWidth<=d.clientWidth+1")

    def open_profile(action):
        drawer.get_by_role("button", name=action, exact=True).click()
        expect(drawer).not_to_be_visible()
        expect(page).to_have_url(re.compile("desk="))
        return {k: v[0] for k, v in parse_qs(urlparse(page.url).query).items()}

    window = "from=2024-01&to=2024-02&geo=us&st=angel"
    profile(window, "Arbor")
    expect(drawer).to_contain_text("$400M")
    expect(drawer).to_contain_text("Jan 2024 to Feb 2024")
    expect(drawer).to_contain_text("Across All Years")
    s = open_profile("Open Company")
    assert s["from"] == "2024-01" and s["to"] == "2024-02"
    assert s["deal"] == "d61-0" and s["st"] == "angel" and s["geo"] == "us"

    profile(window, "Oak")
    expect(drawer).to_contain_text("$400M")
    s = open_profile("Open Investor")
    assert s["from"] == "2024-01" and s["to"] == "2024-02"
    assert s["investor"] == "Oak" and s["st"] == "angel" and s["geo"] == "us"

    page.set_viewport_size({"width": 320, "height": 760})
    profile(window, "Cedar")
    expect(drawer).to_contain_text("No recorded rounds in this selection.")
    expect(drawer.get_by_role("button", name="Open Company", exact=True)).to_have_count(0)
    s = open_profile("Across All Years")
    assert s["from"] == "2019-01" and s["to"] == "2025-12" and s["deal"] == "d83-2"
    assert not {"st", "geo", "pool", "compare", "ex"}.intersection(s)

    profile(window, "Elm")
    expect(drawer).to_contain_text("No recorded rounds in this selection.")
    s = open_profile("Across All Years")
    assert s["investor"] == "Elm" and not {"st", "geo"}.intersection(s)

    profile(window + "&v=deals&desk=rounds&pool=d60-0&asof=SYNTHETIC", "Arbor")
    expect(drawer).to_contain_text("$200M")
    s = open_profile("Open Company")
    assert s["pool"] == s["deal"] == "d60-0" and s["asof"] == "SYNTHETIC"

    profile(window + "&v=explore&chart=themes&topic=ai&without=1", "Birch")
    expect(drawer).to_contain_text("$300M")
    s = open_profile("Open Company")
    assert s["pool"] == "d61-1,d60-1" and s["deal"] == "d61-1" and "theme" not in s
    assert not errors, errors
    browser.close()
    print("Finder scope, keyboard, narrow screen, pins and explicit history passed.")
