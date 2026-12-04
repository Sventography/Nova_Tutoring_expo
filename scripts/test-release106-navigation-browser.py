"""Phone-width Adventure resume and secondary navigation on the exported app."""
import os
import runpy
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from browser_export import exported_site

fixture = runpy.run_path(str(Path(__file__).with_name("test-adventure-save-browser.py")))


def check(browser, origin):
    context, page, *_ = fixture["setup"](browser, origin, width=390, touch=True)
    page.goto(origin + "/discover")
    fixture["dismiss"](page)
    try:
        panel = fixture["open_adventure"](page)
        panel.get_by_role("button", name="The wrapped gift", exact=True).click()
        panel.get_by_role("button", name="Continue the story", exact=True).click()
        expect(panel.get_by_text("A possible reunion", exact=True)).to_be_visible()
        panel.get_by_role("button", name="Let the ticking continue", exact=True).click()
        panel.get_by_role("button", name="Leave adventure", exact=True).click()
        panel = fixture["open_adventure"](page)
        expect(panel.get_by_text("YOUR CHOICE", exact=True)).to_be_visible()
        page.reload()
        panel = fixture["open_adventure"](page)
        expect(panel.get_by_text("A possible reunion", exact=True)).to_be_visible()
        expect(panel.get_by_text("YOUR CHOICE", exact=True)).to_be_visible()
        page.get_by_role("button", name="JOURNAL tab", exact=True).click()
        page.get_by_role("button", name="DISCOVER tab", exact=True).click()
        if not page.get_by_text("A possible reunion", exact=True).is_visible():
            fixture["open_adventure"](page)
        expect(page.get_by_text("A possible reunion", exact=True)).to_be_visible()
        page.get_by_role("button", name="Open Nova Events").click()
        page.get_by_role("button", name="Go back", exact=True).click()
        expect(page).to_have_url(origin + "/discover")
        page.goto(origin + "/events")
        page.get_by_role("button", name="Go back", exact=True).click()
        expect(page).to_have_url(origin + "/discover")
        page.get_by_role("button", name="JOURNAL tab", exact=True).click()
        page.get_by_role("button", name="New note", exact=True).click()
        page.get_by_role("textbox", name="Note title", exact=True).fill("Build 106 mixed note")
        page.get_by_role("button", name="Heading", exact=True).click()
        page.get_by_role("textbox", name="Note heading", exact=True).fill("Heading example")
        page.get_by_role("button", name="Checklist", exact=True).click()
        page.get_by_role("textbox", name="Checklist item text", exact=True).fill("Check this")
        page.get_by_role("button", name="Bullet", exact=True).click()
        page.get_by_role("textbox", name="Bullet text", exact=True).fill("Keep this bullet")
        page.get_by_role("button", name="Text", exact=True).click()
        page.get_by_role("textbox", name="Note body", exact=True).last.fill("Keep this paragraph")
        page.get_by_role("button", name="Save note", exact=True).click()
        expect(page.get_by_role("textbox", name="Note title", exact=True)).to_have_count(0)
        check = page.get_by_role("checkbox", name="Check this")
        expect(check).to_have_attribute("aria-checked", "false")
        check.click()
        expect(check).to_have_attribute("aria-checked", "true")
        expect(page.get_by_text("Check this", exact=True)).to_have_css("text-decoration-line", "line-through")
        expect(page.get_by_text("Keep this bullet", exact=True)).to_be_visible()
        expect(page.get_by_text("Keep this paragraph", exact=True)).to_be_visible()
        expect(page.get_by_text("Heading example", exact=True)).to_have_css("font-size", "20px")
        check.click()
        expect(check).to_have_attribute("aria-checked", "false")
        print("PASS Journal save, mixed checklist/bullet/plain text, heading and two toggles")
        print("PASS Adventure choice survives exit, reload and Journal/Discover tabs; Events Back returns to Discover")
    finally:
        context.close()


with exported_site() as origin, sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ["QA_CHROMIUM"], args=["--no-sandbox"])
    try:
        check(browser, origin)
    finally:
        browser.close()
