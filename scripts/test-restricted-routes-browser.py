"""Exercise release privacy defaults on an unisolated web export with synthetic Auth."""

import os
from pathlib import Path
import runpy
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from browser_export import exported_site

accounts = runpy.run_path(str(Path(__file__).with_name("test-account-switch-browser.py")))


def exercise(browser, origin):
    context = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    fixture = accounts["LocalAuth"](origin)
    email = accounts["EMAILS"][0]
    fixture.add_user(email, "qa-release", user_metadata={
        "nova_ai_eligible": True, "nova_shop_eligible": True,
    })
    restricted_requests = []

    def intercept(route):
        req = route.request
        path = urlsplit(req.url).path
        if (path.startswith(("/api/ask", "/api/merch", "/api/wallet", "/api/apple-subscriptions"))
                or path in ("/rest/v1/rpc/check_username", "/auth/v1/signup")
                or "x-nova-guest-id" in req.headers):
            restricted_requests.append((req.method, path))
            return route.abort()
        return fixture.route(route)

    context.route("**/*", intercept)
    context.route_web_socket("**/*", lambda socket: socket.close())
    page = context.new_page()
    page.set_default_timeout(25000)
    welcome = page.get_by_text("Maybe Later", exact=True)
    page.add_locator_handler(welcome, lambda: welcome.click())
    try:
        for route in ("/register", "/sign-in?mode=signup"):
            page.goto(origin + route, wait_until="domcontentloaded")
            expect(page.get_by_text("New account registration is paused.", exact=True)).to_be_visible()
            expect(page.locator("input,textarea").filter(visible=True)).to_have_count(0)
        page.get_by_role("button", name="Explore Discover", exact=True).click()
        expect(page.get_by_text("Surprise me", exact=True)).to_be_visible()
        for attempt in range(2):
            page.goto(origin + "/shop", wait_until="domcontentloaded")
            expect(page.get_by_text("The Shop is available only to eligible accounts.", exact=True)).to_be_visible()
            expect(page.locator("input,textarea").filter(visible=True)).to_have_count(0)
            if attempt == 0:
                page.reload(wait_until="domcontentloaded")
                expect(page.get_by_text("The Shop is available only to eligible accounts.", exact=True)).to_be_visible()
                page.goto(origin + "/sign-in?mode=login", wait_until="domcontentloaded")
                page.get_by_label("Login email").fill(email)
                page.get_by_placeholder("••••••••").last.fill(accounts["PASSWORD"])
                page.get_by_text("Log In", exact=True).last.click()
                page.wait_for_function("location.pathname !== '/sign-in'")
        page.goto(origin + "/ask", wait_until="domcontentloaded")
        expect(page.get_by_text("Study locally with Discover, practice tools and story clues.")).to_be_visible()
        assert page.evaluate("localStorage.getItem('@nova/guest-ai-installation-id.v1')") is None
        assert not restricted_requests, restricted_requests
    finally:
        context.close()


if __name__ == "__main__":
    with exported_site() as origin, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ["QA_CHROMIUM"])
        try:
            exercise(browser, origin)
        finally:
            browser.close()
    print("PASS direct registration and Shop, restart, local Discover and denial for an existing account without trusted eligibility")
