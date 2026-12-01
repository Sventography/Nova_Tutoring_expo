"""Exercise returning guest entry, local wallet persistence and guest plan traffic."""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from browser_export import exported_site

WALLET = "@nova/coins:guest:v4"


def check(browser, origin, width, touch):
    context = browser.new_context(
        viewport={"width": width, "height": 844}, has_touch=touch, is_mobile=touch,
        service_workers="block", reduced_motion="reduce",
    )
    external_requests = []
    errors = []

    def intercept(route):
        if route.request.url.startswith(origin + "/") and route.request.method == "GET":
            return route.continue_()
        external_requests.append(urlsplit(route.request.url).path)
        return route.abort()

    try:
        context.route("**/*", intercept)
        context.route_web_socket("**/*", lambda socket: socket.close())
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        dismiss = page.get_by_text("Maybe Later", exact=True)
        page.add_locator_handler(dismiss, lambda: dismiss.click())

        page.goto(origin + "/")
        expect(page.get_by_text("Welcome to Nova", exact=True)).to_be_visible()
        page.get_by_text("Skip", exact=True).click()
        enter = page.get_by_text("Continue as Guest", exact=True)
        enter.click()
        page.wait_for_url("**/discover")

        # Stand in for the balance written by a previous learning session.
        page.evaluate("(key) => localStorage.setItem(key, '37')", WALLET)
        page.goto(origin + "/")
        enter.click()
        page.wait_for_url("**/discover")
        page.reload()
        expect(page.get_by_text("100 discoveries found", exact=True)).to_be_visible()
        assert page.evaluate("(key) => localStorage.getItem(key)", WALLET) == "37"
        assert "/rest/v1/ai_plans" not in external_requests, external_requests
        assert not errors, errors
        print(f"PASS {width}px: returning guest kept 37 Nova Coins after reload; zero AI plan lookups")
    finally:
        context.close()


if __name__ == "__main__":
    with exported_site() as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ["QA_CHROMIUM"])
        try:
            for width, touch in [(1280, False), (390, True)]:
                check(browser, origin, width, touch)
        finally:
            browser.close()
