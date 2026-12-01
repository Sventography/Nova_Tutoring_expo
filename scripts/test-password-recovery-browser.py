"""Exercise recovery on a local isolated web export, including a denied background streak claim."""
import os
import runpy
import uuid
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from browser_export import exported_site

accounts = runpy.run_path(str(Path(__file__).with_name("test-account-switch-browser.py")))


def exercise(browser, origin):
    context = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    fixture = accounts["LocalAuth"](origin)
    user = {
        "id": str(uuid.uuid4()), "aud": "authenticated", "role": "authenticated",
        "email": accounts["EMAILS"][0], "user_metadata": {"username": "qa-reset"},
        "app_metadata": {"provider": "email", "providers": ["email"]},
    }
    mode = "unavailable"
    counts = {"recover": 0, "verify": 0, "update": 0, "streak": 0}

    def intercept(route):
        request = route.request
        url = urlsplit(request.url)
        if url.hostname != accounts["STAGING_HOST"] or request.method == "OPTIONS":
            return fixture.route(route)

        def reply(body, status=200):
            return route.fulfill(status=status, headers={"Access-Control-Allow-Origin": origin}, json=body)

        if url.path in ("/auth/v1/token", "/auth/v1/recover"):
            if url.path.endswith("/recover"):
                counts["recover"] += 1
            if mode == "unavailable":
                return reply({"message": "upstream unavailable"}, 503)
            if mode == "verify-delete-password":
                assert url.path == "/auth/v1/token"
                return reply({"message": "Invalid login credentials"}, 400)
            if mode == "offline":
                return route.abort("internetdisconnected")
            if url.path.endswith("/recover"):
                return reply({})
        if url.path == "/auth/v1/verify":
            assert request.post_data_json["type"] == "recovery"
            counts["verify"] += 1
            return reply(fixture.session(user))
        if url.path == "/auth/v1/user" and request.method == "PUT":
            token = request.headers["authorization"].removeprefix("Bearer ")
            assert fixture.sessions[token]["id"] == user["id"]
            counts["update"] += 1
            return reply(user)
        if url.path == "/rest/v1/rpc/nova_mark_daily_streak":
            counts["streak"] += 1
            return reply({"message": "streak unavailable"}, 403)
        return fixture.route(route)

    context.route("**/*", intercept)
    context.route_web_socket("**/*", lambda ws: ws.close())
    context.add_init_script("localStorage.setItem('@nova/dailyGreeting.v1:guest', new Date().toLocaleDateString('sv-SE'));")
    page = context.new_page()
    page.set_default_timeout(20000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def label(value):
        return page.get_by_text(value, exact=True).last

    try:
        page.goto(origin + "/sign-in?mode=login")
        page.get_by_label("Login email").fill(user["email"])
        page.get_by_placeholder("••••••••").last.fill(accounts["PASSWORD"])
        label("Log In").click()
        expect(page.get_by_role("alert")).to_contain_text("account service is temporarily unavailable")
        label("OK").click()
        mode = "offline"
        label("Forgot Password?").click()
        expect(page.get_by_role("alert")).to_contain_text("couldn’t reach the account service")
        label("OK").click()
        mode = "ready"
        label("Forgot Password?").click()
        expect(page.get_by_role("alert")).to_contain_text("email", ignore_case=True)
        assert counts["recover"] == 2
        label("OK").click()
        page.goto(origin + "/auth/callback?type=recovery&token_hash=local-fixture-only")
        page.wait_for_url("**/reset-password")
        page.get_by_placeholder("At least 8 characters").fill("new-local-password")
        page.get_by_placeholder("Enter it again").fill("new-local-password")
        page.get_by_role("button", name="Update Password", exact=True).click()
        expect(label("Password updated!")).to_be_visible()
        with page.expect_response(lambda response: response.url.endswith("/rpc/nova_mark_daily_streak") and response.status == 403):
            label("Continue").click()
        page.wait_for_url("**/account")
        expect(label("Sign Out")).to_be_visible()
        label("Delete My Account Permanently").click()
        label("Delete Forever").click()
        expect(page.get_by_role("alert")).to_contain_text("Password required")
        label("OK").click()
        mode = "verify-delete-password"
        page.get_by_placeholder("Enter current password").fill("incorrect-synthetic-password")
        label("Delete Forever").click()
        expect(page.get_by_role("alert")).to_contain_text("Your current password is incorrect.")
        label("OK").click()
        label("Cancel").click()
        expect(label("Sign Out")).to_be_visible()
        # Let the rejected background promise and browser error event settle.
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        assert counts["verify"] == counts["update"] == 1 and counts["streak"] >= 1
        assert not errors, errors
    finally:
        context.close()


if __name__ == "__main__":
    with exported_site() as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ["QA_CHROMIUM"])
        try:
            exercise(browser, origin)
            print("PASS login outage, offline reset/retry, callback, single password update, and recovery navigation")
        finally:
            browser.close()
