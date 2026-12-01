"""Verify offline guest learning and AI privacy on a local Expo export.

Use QA_EXPORT and QA_CHROMIUM. For an isolated Vercel preview export set
QA_ISOLATED_PREVIEW=1 to check its additional network disablement message.
"""
import os
import re
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright
from browser_export import exported_site


def check(browser, origin):
    context = browser.new_context(service_workers="block", viewport={"width": 390, "height": 844},
                                  is_mobile=True, has_touch=True, reduced_motion="reduce")
    errors = []
    ai_requests = []
    prompt = "What helps a student estimate the size of a shadow?"
    old_guest_id = "@nova/guest-ai-installation-id.v1"

    def intercept(route):
        req = route.request
        if req.url.startswith(origin + "/") and req.method in ("GET", "HEAD"):
            return route.continue_()
        path = urlsplit(req.url).path
        if (path.startswith(("/api/ask", "/api/ai")) or "ai_plans" in path or
                "x-nova-guest-id" in req.headers or prompt in (req.post_data or "")):
            ai_requests.append((req.method, path))
        return route.abort()

    try:
        context.route("**/*", intercept)
        context.route_web_socket("**/*", lambda socket: socket.close())
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        later = page.get_by_text("Maybe Later", exact=True)
        page.add_locator_handler(later, lambda: later.click())
        page.goto(origin + "/ask")
        expect(page.get_by_text("Study locally with Discover, practice tools and story clues.")).to_be_visible()
        field = page.locator("textarea,input:not([type=hidden])").filter(visible=True).last
        send = page.get_by_role("button", name="Send message", exact=True)
        field.fill("She was here first")
        send.click()
        expect(page.get_by_text(re.compile("folded note in the Starlight Garden", re.I)).last).to_be_visible()
        field.fill(prompt)
        send.click()
        message = ("Live tutoring is unavailable in this preview." if os.getenv("QA_ISOLATED_PREVIEW") == "1"
                   else "Online tutoring requires an eligible account and current AI permission.")
        expect(page.get_by_text(message, exact=False).last).to_be_visible()
        expect(field).to_have_value(prompt)
        assert page.evaluate("(key) => localStorage.getItem(key)", old_guest_id) is None
        assert not ai_requests, ai_requests
        assert not errors, errors
    finally:
        context.close()


if __name__ == "__main__":
    with exported_site() as origin, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ["QA_CHROMIUM"])
        try:
            check(browser, origin)
        finally:
            browser.close()
    print("PASS guest local story clue, retained question and zero AI or guest identifier traffic")
