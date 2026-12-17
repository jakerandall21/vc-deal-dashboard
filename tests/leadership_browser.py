"""Run against a build with NEXT_PUBLIC_ATLAS_LEADERSHIP=1. Synthetic data only."""
import os
import re
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright
from ask_fixture import research_fixture

data = research_fixture()
person = dict(name="Alex Wells", role="Founder & CEO",url="https://example.org/about",
              previous=[dict(employer=e, url="https://example.org/bio") for e in ["Broadleaf", "New Research", "Heron"]])
book = dict(checked="2026-12-17",receipt="a"*64,release="SYNTHETIC",ids=["d82-0","d83-1","d83-2"],
            companies=[dict(companyId="c0",people=[person,dict(person,name="Casey Smith",role="Founder")]),
                       dict(companyId="c1",people=[dict(person,name="Ari Young",previous=person["previous"][:1])])])
data["leadership.json"]=book
out=Path("work/visual")
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page=browser.new_page(viewport=dict(width=1350,height=975))
    page.set_default_timeout(7000)
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.route("**/api/data/**",lambda r:r.fulfill(json=data[urlparse(r.request.url).path.split("/")[-1]]) if urlparse(r.request.url).path.split("/")[-1] in data else r.fulfill(status=404))
    page.goto("http://127.0.0.1:"+os.getenv("PORT","3000")+"/?v=deals&desk=leadership&from=2019-01&to=2025-12")
    page.get_by_text("Founder DNA",exact=True).first.wait_for()
    page.add_script_tag(path="node_modules/axe-core/axe.min.js")
    def layouts(label):
        for w in [1350,1050,768,390,320]:
            page.set_viewport_size(dict(width=w,height=975))
            page.evaluate("document.fonts.ready")
            assert page.evaluate("document.documentElement.scrollWidth")<=w,(w,label)
            if w in [1350,320]:
                page.screenshot(path=out/f"leadership-{label}-{w}.png")
                errors_found=page.evaluate("""async()=> (await axe.run({runOnly:{type:'tag',
                    values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations
                    .map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary])""")
                assert not errors_found,(w,label,errors_found)
        page.set_viewport_size(dict(width=1350,height=975))
    region=page.get_by_role("region",name="Leadership",exact=True)
    layouts("directory")
    expect(region.get_by_role("status")).to_contain_text("3 Companies")
    region.get_by_role("button",name=re.compile("^Broadleaf")).press("Enter")
    expect(region.get_by_role("status")).to_contain_text("2 Companies")
    region.get_by_role("searchbox").fill("Casey")
    expect(region.get_by_role("status")).to_contain_text("1 Company")
    region.get_by_role("button",name=re.compile("Casey Smith")).click()
    profile=page.get_by_role("region",name="Company Leadership")
    expect(profile).to_contain_text("Casey Smith")
    expect(profile.get_by_role("link",name="Company Site · Role source for Casey Smith")).to_have_attribute("href","https://example.org/about")
    profile.scroll_into_view_if_needed()
    layouts("profile")
    page.go_back()
    expect(region.get_by_role("searchbox")).to_have_value("Casey")
    region.get_by_role("button",name="Unverified",exact=True).click()
    expect(region.get_by_role("status")).to_contain_text("1 Company")
    page.get_by_role("button",name="Search or Ask Atlas").click()
    page.get_by_role("button",name=re.compile("^Ask Atlas")).click()
    box=page.get_by_role("dialog",name="Ask Atlas")
    field=box.get_by_label("Ask a Question")
    field.fill("Which founders worked at Broadleaf?")
    field.press("Enter")
    expect(box).to_contain_text("Casey Smith")
    layouts("answer")
    assert not errors,errors
    browser.close()
    print("Leadership desktop, mobile, keyboard, filters, history, citations, Ask Atlas and axe passed.")
