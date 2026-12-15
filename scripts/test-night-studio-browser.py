"""Real Discover/Night Studio/Journal controls with synthetic accounts and wallet receipts."""
import json
import os
import runpy
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from browser_export import exported_site

auth = runpy.run_path(str(Path(__file__).with_name("test-account-switch-browser.py")))
TAKEAWAY = "A supply vent only helps if the air it pushes has a way out."


def check(browser, origin):
    fixture = auth["LocalAuth"](origin)
    owner = fixture.add_user("a@example.invalid", "StudioLearner")
    peer = fixture.add_user("b@example.invalid", "PeerLearner")
    session = fixture.session(owner)
    peer_session = fixture.session(peer)
    balance = 40
    calls = 0
    # The isolated preview document allows connections only to its Supabase host.
    # The wallet fixture is a different host, so the test browser must not enforce that policy.
    context = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block", bypass_csp=True)
    context.route_web_socket("**/*", lambda socket: socket.close())

    def route(r):
        nonlocal calls, balance
        req = r.request
        url = urlsplit(req.url)
        if url.path != "/api/wallet/night-studio":
            return fixture.route(r)
        headers = {"Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "*",
                   "Access-Control-Allow-Methods": "POST,OPTIONS"}
        if req.method == "OPTIONS":
            return r.fulfill(status=200, headers=headers, body="{}")
        assert fixture.sessions.get(req.headers.get("authorization", "").removeprefix("Bearer ")) == owner
        assert set(req.post_data_json) == {"lesson_id", "choice"}
        assert req.post_data_json["lesson_id"] == "hvac-1"
        assert (owner["id"], "night-studio-hvac-1") in fixture.notes
        if calls == 0:
            balance += 8
            calls += 1
            return r.abort()
        calls += 1
        return r.fulfill(status=200, headers=headers, json={"status": "duplicate", "lesson_id": "hvac-1", "balance": balance})

    context.route("**/*", route)
    context.add_init_script("""
      const originalGet = Storage.prototype.getItem;
      Storage.prototype.getItem = function(key) {
        return String(key).startsWith('@nova/dailyGreeting.v1:') ? new Date().toLocaleDateString('sv-SE') : originalGet.call(this,key);
      };
      Object.defineProperty(navigator,'share',{value: data => { window.__shared = data; return Promise.resolve(); }});
      const template = {document:{write(html){window.__printed=html},close(){}},focus(){},print(){}};
      window.open = () => template;
    """)
    page = context.new_page()
    page.set_default_timeout(15000)
    page.goto(origin + "/discover")
    page.evaluate("(session) => localStorage.setItem('nova.supabase.auth.v3',JSON.stringify(session))", session)
    page.reload()
    page.get_by_text("Night Studio", exact=True).click()
    expect(page).to_have_url(origin + "/night-studio")
    for choice in ("HVAC", "Photography", "Drawing"):
        page.get_by_text(choice, exact=True).click()
    page.get_by_text("Open tonight’s three", exact=True).click()
    page.get_by_text("HVAC", exact=True).click()
    page.get_by_role("switch", name="Open the return").click()
    expect(page.get_by_text("Lesson filed in your Journal.", exact=True)).to_be_visible()
    answer = page.get_by_role("button", name=TAKEAWAY, exact=False)
    answer.evaluate("el => {el.click(); el.click();}")
    expect(page.get_by_text("Your note is saved. Retry to confirm the reward.", exact=True)).to_be_visible()
    assert balance == 48 and calls == 1
    page.reload()
    page.get_by_role("button", name=TAKEAWAY, exact=False).click()
    expect(page.get_by_text("Reward was already credited.", exact=True)).to_be_visible()
    assert balance == 48 and calls == 2
    assert len(fixture.notes) == 1
    page.get_by_text("HVAC", exact=True).click()
    page.get_by_text("Open it in your journal", exact=True).click()
    # The inactive bench retains its "The return" heading behind the Journal.
    expect(page.get_by_role("heading", name="My Journal", exact=True)).to_be_visible()
    expect(page.get_by_text("The return", exact=True).filter(visible=True)).to_be_visible()
    page.get_by_role("button", name="Share", exact=True).click()
    assert page.evaluate("window.__shared.title") == "The return"
    for label in ("Print", "PDF"):
        page.get_by_role("button", name=label, exact=True).click()
        assert TAKEAWAY in page.evaluate("window.__printed")
    expect(page.get_by_text("Show all notes", exact=True)).to_be_visible()

    page.evaluate("(session) => localStorage.setItem('nova.supabase.auth.v3',JSON.stringify(session))", peer_session)
    page.goto(origin + "/night-studio")
    expect(page.get_by_text("0 of 3 tonight", exact=True)).to_be_visible()
    expect(page.get_by_text("Reward pending", exact=False)).to_have_count(0)
    page.evaluate("localStorage.removeItem('nova.supabase.auth.v3')")
    page.reload()
    expect(page.get_by_text("0 of 3 tonight", exact=True)).to_be_visible()
    page.evaluate("(session) => localStorage.setItem('nova.supabase.auth.v3',JSON.stringify(session))", session)
    page.reload()
    expect(page.get_by_text("HVAC", exact=True)).to_be_visible()
    expect(page.get_by_text("Reward pending", exact=False)).to_have_count(0)
    assert calls == 2 and len(fixture.notes) == 1
    print("PASS Discover entry, Night Studio double tap/lost reply/restart/switch, one note, Share/Print/PDF payload")
    context.close()


with exported_site() as origin, sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ["QA_CHROMIUM"], args=["--no-sandbox"])
    try:
        check(browser, origin)
    finally:
        browser.close()
