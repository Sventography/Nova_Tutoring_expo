import functools
import os
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import expect, sync_playwright
from browser_export import ExportHandler

export = os.environ["QA_EXPORT"]
server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(ExportHandler, directory=export))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f"http://127.0.0.1:{server.server_port}"

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("QA_CHROMIUM"), args=["--no-sandbox"])
    for width in (320, 390):
        context = browser.new_context(viewport={"width": width, "height": 844}, has_touch=True, is_mobile=True, service_workers="block")
        context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(origin + "/") else route.abort())
        context.add_init_script("""
          localStorage.setItem('@nova/dailyGreeting.v1:guest', new Date().toLocaleDateString('sv-SE'));
          window.playedMusicTones = [];
          const play = HTMLMediaElement.prototype.play;
          HTMLMediaElement.prototype.play = async function() {
            await play.call(this);
            if (this.src.startsWith('data:audio/wav')) window.playedMusicTones.push(this.src);
          };
        """)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(origin + "/discover")
        for label in ("Maybe Later", "Got It"):
            dismissal = page.get_by_role("button", name=label, exact=True)
            if dismissal.count() and dismissal.first.is_visible():
                dismissal.first.tap()
        page.get_by_role("textbox", name="Search discovery topics").fill("One note can change the mood")
        page.get_by_role("button", name="One note can change the mood", exact=False).last.tap()
        expect(page.get_by_text("Build a chord", exact=True)).to_be_visible()
        for key, note in ((0, "C4"), (1, "C♯4"), (12, "C5")):
            page.get_by_test_id(f"harmony-key-{key}").tap()
            expect(page.get_by_text(f"Playing {note}", exact=True)).to_be_visible()
        page.get_by_role("button", name="Play chord", exact=True).tap()
        expect(page.get_by_text("Playing C4 + E4 + G4", exact=True)).to_be_visible()
        page.get_by_role("button", name="Minor", exact=True).tap()
        page.get_by_role("button", name="Play chord", exact=True).tap()
        expect(page.get_by_text("Playing C4 + E♭4 + G4", exact=True)).to_be_visible()
        page.get_by_role("button", name="Guitar", exact=True).tap()
        for note in ("E2", "A2", "D3", "G3", "B3", "E4"):
            page.get_by_test_id(f"harmony-string-{note}").tap()
            expect(page.get_by_text(f"Playing {note}", exact=True)).to_be_visible()
        page.get_by_role("button", name="Stop sound", exact=True).tap()
        expect(page.get_by_text("Playing E4", exact=True)).to_have_count(0)
        assert page.evaluate("new Set(window.playedMusicTones).size") == 11
        assert not errors, errors
        context.close()
        print(f"Discover: keyboard, chord contrast and six plucked strings passed at {width}px")
server.shutdown()
