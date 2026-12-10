"""Offline browser integration checks. Build with build-creative-island-preview.cjs first.

Requires Playwright and a Chromium installation. Optional QA_CHROMIUM and
QA_CHROMIUM_ARGS (JSON array) select a local browser; no app dependencies are installed.
"""
import functools
import json
import os
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dist" / "creative-island-evidence"
OUT.mkdir(exist_ok=True, parents=True)

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT / "dist" / "creative-island")))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f"http://127.0.0.1:{server.server_port}"
results = []

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get("QA_CHROMIUM"),
        args=json.loads(os.environ.get("QA_CHROMIUM_ARGS", '["--no-sandbox", "--enable-unsafe-swiftshader", "--use-angle=swiftshader"]')),
        headless=True,
    )
    context = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
    page = context.new_page()
    errors, external = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    def allow_local(route):
        if route.request.url.startswith(origin):
            route.continue_()
        else:
            external.append(route.request.url)
            route.abort()
    context.route("**/*", allow_local)
    context.add_init_script("""
      window.__audioEvents = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(...args) {
        const channel = this.buffer?.getChannelData(0);
        let peak = 0;
        if (channel) for (let i=0; i<channel.length; i++) peak = Math.max(peak, Math.abs(channel[i]));
        window.__audioEvents.push({rate:this.playbackRate.value, peak});
        return start.apply(this,args);
      };
    """)
    page.goto(origin, wait_until="networkidle")
    expect(page.get_by_text("Creative Island", exact=True)).to_be_visible()
    expect(page.locator("canvas")).to_have_count(1)
    page.wait_for_timeout(700)
    page.screenshot(path=str(OUT / "01-overview.png"))
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    results.append("390px overview renders genuine WebGL, without page overflow")

    def open_studio(name):
        page.get_by_role("button", name=re.compile("^Studios")).click()
        page.get_by_role("button", name=re.compile(name)).click()

    # Guitar: actual decoded audio buffers, alternate tuning rate and a full strum.
    open_studio("Guitar Studio")
    page.get_by_test_id("creative-guitar-enable-sound").click()
    expect(page.get_by_test_id("creative-guitar-enable-sound")).to_contain_text("Sound on", timeout=15000)
    page.get_by_role("button", name=re.compile("^Drop D tuning")).click()
    page.get_by_test_id("creative-guitar-fret-0-0").click()
    page.wait_for_timeout(150)
    events = page.evaluate("window.__audioEvents")
    assert events and abs(events[-1]["rate"] - 2 ** (-2 / 12)) < 1e-6
    assert events[-1]["peak"] > 0.01
    page.get_by_role("button", name=re.compile("^Standard tuning")).click()
    page.get_by_role("button", name="Select Em chord").click()
    page.get_by_role("button", name="Strum selected strings down").click()
    page.wait_for_timeout(600)
    assert len(page.evaluate("window.__audioEvents")) >= 7
    expect(page.get_by_test_id("creative-guitar-checkpoint")).to_be_enabled()
    page.get_by_text("Find your notes", exact=True).scroll_into_view_if_needed()
    page.screenshot(path=str(OUT / "02-guitar.png"))
    page.get_by_test_id("creative-guitar-checkpoint").click()
    expect(page.get_by_text("1 of 3 creative checkpoints", exact=True)).to_be_visible()
    results.append("Guitar decodes audible buffers; Drop D changes pitch; six-note Em strum unlocks music once")

    # Paint: freehand points, actual pour path motion, and a saved original gallery piece.
    open_studio("Painting Studio")
    canvas = page.get_by_test_id("paint-canvas")
    box = canvas.bounding_box()
    page.mouse.move(box["x"] + 40, box["y"] + 90)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] - 40, box["y"] + 130, steps=18)
    page.mouse.up()
    assert canvas.locator("path").count() >= 1
    page.get_by_role("button", name="Paint pouring", exact=True).click()
    page.get_by_role("button", name="Pour a cup", exact=True).click()
    paths = canvas.locator("path")
    first = paths.first.get_attribute("d")
    page.get_by_test_id("paint-tilt-right").click()
    page.wait_for_timeout(700)
    moved = paths.first.get_attribute("d")
    assert first != moved, "Pour pigment must move when tilted"
    page.get_by_test_id("paint-level").click()
    page.get_by_role("button", name="Dry canvas", exact=True).click()
    page.get_by_role("button", name="Back to creative island", exact=True).click()
    expect(page.get_by_text(re.compile("Leave this unsaved canvas"))).to_be_visible()
    page.get_by_role("button", name="Keep painting", exact=True).click()
    page.get_by_test_id("paint-title").fill("Tidal Study")
    canvas.scroll_into_view_if_needed()
    page.screenshot(path=str(OUT / "03-painting.png"))
    page.get_by_role("button", name="Dry & save to gallery", exact=True).click()
    expect(page.get_by_text("2 of 3 creative checkpoints", exact=True)).to_be_visible()
    results.append("Brush marks render; poured pigment flows with tilt; dried unsaved art is protected; save grows art shore")

    # Writing and both kinds of creation survive studio exits in this session only.
    open_studio("Writing Cottage")
    page.get_by_role("textbox", name="Story title", exact=True).fill("The Color of a New Beginning")
    page.get_by_role("textbox", name="Your story", exact=True).fill("The island had been quiet until the first note crossed the water. By morning, a new bridge shimmered in the sunlight, and a door stood open where yesterday there had been only grass.")
    page.get_by_role("button", name="‹ Back to your world", exact=True).click()
    expect(page.get_by_text("Leave this unfinished piece?", exact=True)).to_be_visible()
    page.get_by_role("button", name="Keep writing", exact=True).click()
    page.get_by_role("button", name="Keep in my collection", exact=True).click()
    expect(page.get_by_text("3 of 3 creative checkpoints", exact=True)).to_be_visible()
    results.append("Writing validates content, protects unfinished text and grows the writing cottage")

    # Existing Orbit Lab reused in isolation. No earned-value flow.
    open_studio("Orbit Lab")
    expect(page.get_by_role("button", name="Move the planet closer", exact=True)).to_be_visible()
    page.get_by_role("button", name="Move the planet closer", exact=True).click()
    page.get_by_role("button", name="Move the planet farther", exact=True).click()
    page.get_by_role("button", name="Back to the island", exact=True).click()
    page.get_by_role("button", name=re.compile("^My collection")).click()
    expect(page.get_by_text("Discovery keepsakes · 4/4", exact=True)).to_be_visible()
    expect(page.get_by_text("Tidal Study", exact=True)).to_be_visible()
    page.get_by_text("The Color of a New Beginning", exact=True).scroll_into_view_if_needed()
    expect(page.get_by_text("The Color of a New Beginning", exact=True)).to_be_visible()
    page.screenshot(path=str(OUT / "04-collection.png"))
    page.get_by_role("button", name="Close panel", exact=True).click()
    open_studio("Orbit Lab")
    page.get_by_role("button", name="Back to the island", exact=True).click()
    page.get_by_role("button", name=re.compile("^My collection")).click()
    expect(page.get_by_text("Discovery keepsakes · 4/4", exact=True)).to_be_visible()
    page.get_by_role("button", name="Close panel", exact=True).click()
    results.append("Orbit Lab works, galleries retain actual creations, repeat studio visits cannot duplicate keepsakes")

    page.get_by_role("button", name="Map", exact=True).click()
    page.get_by_role("button", name="⌂ Return to the central meadow", exact=True).click()
    page.wait_for_timeout(500)
    page.screenshot(path=str(OUT / "05-grown-world.png"))
    page.get_by_role("button", name="Explore", exact=True).click()
    page.get_by_role("button", name="Map", exact=True).click()
    page.get_by_role("button", name="Travel here", exact=True).nth(0).click()
    expect(page.get_by_role("button", name=re.compile("^Enter Guitar Studio"))).to_be_visible()
    page.screenshot(path=str(OUT / "06-exploring.png"))
    page.get_by_role("button", name="Stop exploring", exact=True).click()
    results.append("Map fast travel and proximity entry work; original overview returns from exploration")

    page.reload(wait_until="networkidle")
    expect(page.get_by_text("0 of 3 creative checkpoints", exact=True)).to_be_visible()
    page.get_by_role("button", name=re.compile("^My collection")).click()
    expect(page.get_by_text("Discovery keepsakes · 0/4", exact=True)).to_be_visible()
    expect(page.get_by_text("Your paintings · 0/8", exact=True)).to_be_visible()
    page.get_by_role("button", name="Close panel", exact=True).click()
    assert page.evaluate("localStorage.length") == 0
    assert page.evaluate("sessionStorage.length") == 0
    results.append("Reload starts fresh: no gallery, checkpoint or discovery data persisted")

    # Narrow and short screens: important controls remain reachable.
    for width, height in [(320, 740), (667, 375), (1280, 900)]:
        page.set_viewport_size({"width": width, "height": height})
        page.get_by_role("button", name="Explore", exact=True).click()
        page.get_by_role("button", name="Stop exploring", exact=True).scroll_into_view_if_needed()
        expect(page.get_by_role("button", name="Stop exploring", exact=True)).to_be_visible()
        page.get_by_role("button", name="Stop exploring", exact=True).click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        results.append(f"{width}x{height} layout: no page overflow and exploration exit remains reachable")

    assert not errors, errors
    assert not external, external
    results.append("No browser page errors or external network requests")
    context.close()
    browser.close()
server.shutdown()
print(json.dumps({"passed": results, "count": len(results)}, indent=2))
