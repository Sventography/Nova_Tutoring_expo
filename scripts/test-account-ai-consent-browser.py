"""Test signed-in AI consent on a regular-mode local web export.

Use the local public fixture key, the staging host used by test-account-switch-browser,
EXPO_PUBLIC_BACKEND_URL=https://nova-fixture.invalid and QA_EXPORT. All HTTP calls
outside the static export are intercepted. This exercises the UI and SDK only.

The isolated Vercel preview export (VERCEL_ENV=preview) intentionally disables live
tutoring, so it cannot reach the consent flow. Build a separate regular-mode export
without VERCEL_ENV, for example:

    EXPO_NO_DOTENV=1 CI=1 \
    EXPO_PUBLIC_SUPABASE_URL=https://gouhhltupxaycuysdtrw.supabase.co \
    EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_test \
    EXPO_PUBLIC_BACKEND_URL=https://nova-fixture.invalid \
    EXPO_PUBLIC_API_URL=https://nova-fixture.invalid \
    EXPO_PUBLIC_API_BASE=https://nova-fixture.invalid \
    node scripts/export-vercel.cjs --output-dir /tmp/nova-qa-regular --clear

Then run this test with QA_AI_EXPORT=/tmp/nova-qa-regular (falls back to QA_EXPORT).
"""
import os
import runpy
import uuid
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from browser_export import exported_site

accounts = runpy.run_path(str(Path(__file__).with_name("test-account-switch-browser.py")))
disclosure = "ask-openai-v1"


def exercise(browser, origin):
    context = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    auth = accounts["LocalAuth"](origin)
    user = {
        "id": str(uuid.uuid4()), "aud": "authenticated", "role": "authenticated",
        "email": accounts["EMAILS"][0], "user_metadata": {"username": "qa-eligible"},
        "app_metadata": {"provider": "email", "providers": ["email"], "nova_ai_eligible": True},
    }
    auth.users[user["email"]] = user
    granted = False
    mutations = []
    questions = []
    ask_attempts = []
    isolated = os.environ.get("QA_EXPECT_ISOLATED_PREVIEW") == "true"
    clear_attempts = []
    failed_history_read = False
    clear_intent = {"revision": str(uuid.uuid4()), "request_id": str(uuid.uuid4())}

    def intercept(route):
        nonlocal granted, failed_history_read
        request = route.request
        url = urlsplit(request.url)
        if url.path == "/api/ask" and request.method == "POST":
            ask_attempts.append(request.url)
        if url.hostname != "nova-fixture.invalid":
            return auth.route(route)

        def reply(data, status=200):
            return route.fulfill(status=status, json=data, headers={
                "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "*",
                "Access-Control-Allow-Methods": "GET,PUT,POST,DELETE,OPTIONS",
            })

        if request.method == "OPTIONS":
            return reply({})
        token = request.headers.get("authorization", "").removeprefix("Bearer ")
        if auth.sessions.get(token, {}).get("id") != user["id"]:
            return reply({"message": "Sign in"}, 401)
        if url.path == "/api/ask/consent":
            if request.method == "PUT":
                assert request.post_data_json == {"disclosure_version": disclosure, "allow": True}
                granted = True
                mutations.append("allow")
            elif request.method == "DELETE":
                granted = False
                mutations.append("withdraw")
            elif request.method != "GET":
                return reply({}, 405)
            return reply({"ok": True, "disclosure_version": disclosure, "granted": granted})
        if url.path == "/api/ask" and request.method == "POST":
            assert granted and request.headers.get("x-nova-ai-disclosure") == disclosure
            if not failed_history_read:
                failed_history_read = True
                return reply({"error":"History unavailable", "code":"AI_MEMORY_UNAVAILABLE"}, 503)
            questions.append(request.post_data_json["question"])
            return reply({"answer": "Synthetic classroom answer.", "coins_awarded": 0, "memory_saved": False})
        if url.path == "/api/ask/memory" and request.method == "POST":
            clear_attempts.append("prepare")
            return reply(clear_intent)
        if url.path == "/api/ask/memory" and request.method == "DELETE":
            assert request.post_data_json == clear_intent
            clear_attempts.append("apply")
            if "erase" in mutations:
                return reply({"cleared": True})
            mutations.append("erase")
            return reply({"code": "LOST_CLEAR_REPLY"}, 503)
        return reply({}, 404)

    context.route("**/*", intercept)
    context.route_web_socket("**/*", lambda socket: socket.close())
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    later = page.get_by_text("Maybe Later", exact=True)
    page.add_locator_handler(later, lambda: later.click())

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    try:
        page.goto(origin + "/sign-in?mode=login")
        page.get_by_label("Login email").fill(user["email"])
        page.get_by_placeholder("••••••••").last.fill(accounts["PASSWORD"])
        page.get_by_text("Log In", exact=True).last.click()
        page.wait_for_function("location.pathname !== '/sign-in'")
        page.goto(origin + "/ask")
        field = page.locator("textarea,input:not([type=hidden])").filter(visible=True).last
        question = "How do astronomers estimate orbital distance?"
        denied = page.get_by_text("Online tutoring requires an eligible account and current AI permission.", exact=False).last
        field.fill(question)
        button("Send message").click()
        if isolated:
            # This is Ask Nova's preview switch, not a separate tutoring surface.
            expect(page.get_by_text("Live tutoring is unavailable in this preview.", exact=False).last).to_be_visible()
            expect(field).to_have_value(question)
            button("AI privacy").click()
            expect(page.get_by_text("Optional online tutoring sends your question", exact=False)).to_be_visible()
            button("Keep learning locally").click()
            button("Send message").click()
            expect(page.get_by_text("Live tutoring is unavailable in this preview.", exact=False).last).to_be_visible()
            assert ask_attempts == [] and mutations == []
            assert not errors, errors
            return

        expect(denied).to_be_visible()
        expect(field).to_have_value(question)
        assert ask_attempts == []

        # Dismissing the disclosure must not opt the account in.
        button("AI privacy").click()
        button("Keep learning locally").click()
        button("Send message").click()
        expect(denied).to_be_visible()
        assert ask_attempts == [] and mutations == []

        # Explicitly decline using the existing withdrawal control, still unset.
        button("AI privacy").click()
        button("Withdraw AI permission").click()
        expect(page.get_by_text("Study locally with Discover, practice tools and story clues.", exact=True)).to_be_visible()
        button("Keep learning locally").click()
        button("Send message").click()
        expect(denied).to_be_visible()
        assert ask_attempts == [] and mutations == ["withdraw"]

        button("AI privacy").click()
        expect(page.get_by_text("Optional online tutoring sends your question", exact=False)).to_be_visible()
        button("Allow sharing with OpenAI").click()
        expect(page.get_by_text("Online tutoring is on.", exact=True)).to_be_visible()
        button("Close AI privacy").click()
        field.fill(question)
        button("Send message").click()
        expect(page.get_by_text("Nova is temporarily unavailable.", exact=False).last).to_be_visible()
        expect(field).to_have_value(question)
        assert questions == []
        button("Send message").click()
        expect(page.get_by_text("Synthetic classroom answer.", exact=True)).to_be_visible()
        expect(page.get_by_text("Nova could not confirm saving this turn", exact=False)).to_be_visible()

        page.reload()
        expect(page.get_by_text("Online tutoring is on.", exact=True)).to_be_visible()
        button("AI privacy").click()
        button("Withdraw AI permission").click()
        expect(page.get_by_text("Study locally with Discover, practice tools and story clues.", exact=True)).to_be_visible()
        button("Keep learning locally").click()
        field.fill(question)
        button("Send message").click()
        expect(denied).to_be_visible()
        assert questions == [question]
        assert mutations == ["withdraw", "allow", "withdraw"]
        assert len(ask_attempts) == 2

        button("AI privacy").click()
        button("Clear tutoring history and memory").click()
        assert "erase" not in mutations
        button("Confirm deletion of tutoring history and memory").click()
        expect(page.get_by_text("Deletion could not be confirmed.", exact=False)).to_be_visible()
        page.reload()
        button("AI privacy").click()
        button("Clear tutoring history and memory").click()
        button("Confirm deletion of tutoring history and memory").click()
        expect(page.get_by_text("Tutoring history and saved memory cleared.", exact=False)).to_be_visible()
        assert clear_attempts == ["prepare", "apply", "apply"], clear_attempts
        assert mutations == ["withdraw", "allow", "withdraw", "erase"]
        assert not errors, errors
    finally:
        context.close()


def require_regular_export():
    """Point QA_EXPORT at the regular-mode fixture export and refuse an isolated preview."""
    root = Path(os.environ.get("QA_AI_EXPORT") or os.environ["QA_EXPORT"])
    os.environ["QA_EXPORT"] = str(root)
    bundles = list((root / "_expo" / "static" / "js" / "web").glob("*.js"))
    if not any(b"nova-fixture.invalid" in path.read_bytes() for path in bundles):
        raise SystemExit(
            f"{root} is not a regular-mode fixture export (no nova-fixture.invalid backend). "
            "Build one as described in this file's docstring and set QA_AI_EXPORT."
        )


if __name__ == "__main__":
    require_regular_export()
    with exported_site() as origin, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ["QA_CHROMIUM"])
        try:
            exercise(browser, origin)
        finally:
            browser.close()
    print("PASS Ask preview disabled with no request" if os.environ.get("QA_EXPECT_ISOLATED_PREVIEW") == "true" else "PASS Ask consent, dismissal, decline, authorized requests, withdrawal and confirmed erasure")
