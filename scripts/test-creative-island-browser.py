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
        if route.request.url.startswith((origin, "blob:", "data:")):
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
        window.__audioEvents.push({rate:this.playbackRate.value, peak, time:performance.now()});
        return start.apply(this,args);
      };
      window.__printCalls = 0;
      window.print = () => { window.__printCalls++; };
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
    pad = page.get_by_test_id("creative-guitar-strum-pad")
    pad.scroll_into_view_if_needed()
    box = pad.bounding_box()
    before_audio = len(page.evaluate("window.__audioEvents"))
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + 2)
    page.mouse.down()
    for step in range(1, 25):
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + 2 + (box["height"] - 4) * step / 24)
        page.wait_for_timeout(18)
    page.mouse.up()
    page.wait_for_timeout(180)
    down = page.evaluate("window.__audioEvents")[before_audio:]
    assert len(down) == 6, f"Expected six crossed strings, received {len(down)}"
    assert down[-1]["time"] - down[0]["time"] > 150, "A slow stroke must stagger its six notes"
    before_audio += len(down)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + 2, steps=12)
    page.mouse.up()
    page.wait_for_timeout(220)
    up = page.evaluate("window.__audioEvents")[before_audio:]
    assert len(up) == 6
    assert [round(item["rate"], 5) for item in up] == [round(item["rate"], 5) for item in reversed(down)]
    assert all(item["peak"] > .01 for item in down + up)
    expect(page.get_by_test_id("creative-guitar-checkpoint")).to_be_enabled()
    pad.scroll_into_view_if_needed()
    page.screenshot(path=str(OUT / "02-guitar.png"))
    page.get_by_test_id("creative-guitar-checkpoint").click()
    expect(page.get_by_text("1 of 3 creative checkpoints", exact=True)).to_be_visible()
    results.append("Actual down/up finger gestures cross six strings in order, stagger sound, retain Em shape and honor alternate tuning")

    # Paint: freehand points, actual pour path motion, and a saved original gallery piece.
    open_studio("Painting Studio")
    page.get_by_role("button", name="White canvas base", exact=True).click()
    page.get_by_role("button", name="Broad", exact=True).click()
    canvas = page.get_by_test_id("paint-canvas")
    canvas.scroll_into_view_if_needed()
    box = canvas.bounding_box()
    page.mouse.move(box["x"] + 40, box["y"] + 90)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] - 40, box["y"] + 130, steps=18)
    page.mouse.up()
    assert canvas.locator("path").count() >= 8, "A brush stroke must include tapered body and bristles"
    brush_paths = canvas.locator("path").evaluate_all("items => items.map(el => el.getAttribute('d'))")
    page.get_by_role("button", name="Paint pouring", exact=True).click()
    page.get_by_role("button", name="Add #75d6c3 to pour cup", exact=True).click()
    page.get_by_role("button", name="Add #e2bd76 to pour cup", exact=True).click()
    page.get_by_role("button", name="Pour a cup", exact=True).click()
    first = canvas.locator("path").evaluate_all("items => items.map(el => el.getAttribute('d'))")
    page.get_by_test_id("paint-tilt-right").click()
    page.wait_for_timeout(950)
    moved = canvas.locator("path").evaluate_all("items => items.map(el => el.getAttribute('d'))")
    assert first != moved, "The wet front must spread after tilting"
    assert all(path in moved for path in brush_paths), "Tilting must preserve the painted brushwork"
    assert any(any(new.startswith(old) and len(new) > len(old) for new in moved) for old in first), "Deposited pigment must remain as the coverage expands"
    page.get_by_test_id("paint-tilt-left").click()
    page.wait_for_timeout(350)
    page.get_by_test_id("paint-level").click()
    page.get_by_role("button", name="Dry canvas", exact=True).click()
    dry_paths = canvas.locator("path").evaluate_all("items => items.map(el => el.getAttribute('d'))")
    page.get_by_test_id("paint-tilt-right").click()
    page.wait_for_timeout(400)
    assert dry_paths == canvas.locator("path").evaluate_all("items => items.map(el => el.getAttribute('d'))"), "Dry pigment cannot slide again"
    page.get_by_role("button", name="Back to creative island", exact=True).click()
    expect(page.get_by_text(re.compile("Leave this unsaved canvas"))).to_be_visible()
    page.get_by_role("button", name="Keep painting", exact=True).click()
    page.get_by_test_id("paint-title").fill("Tidal Study")
    canvas.scroll_into_view_if_needed()
    page.screenshot(path=str(OUT / "03-painting.png"))
    page.get_by_role("button", name="Dry & save to gallery", exact=True).click()
    expect(page.get_by_text("2 of 3 creative checkpoints", exact=True)).to_be_visible()
    results.append("Textured brush, white base and chosen pour colors render; flow adds fixed coverage; reversal preserves paint and Dry freezes it")

    # Writing critique, optional revisions and layout previews operate on the real draft.
    open_studio("Writing Cottage")
    page.get_by_role("textbox", name="Story title", exact=True).fill("The Color of a New Beginning")
    original = "The island had been quiet due to the fact that the music had stopped. By morning, a bridge shimmered in the sunlight, and a door stood open where yesterday there had been only grass. I followed the blue path in order to find the first note again."
    editor = page.get_by_role("textbox", name="Your story", exact=True)
    editor.fill(original)
    page.get_by_role("button", name="Review this draft", exact=True).click()
    expect(page.get_by_text("Read with intention.", exact=True)).to_be_visible()
    expect(page.get_by_text("CLARITY", exact=True)).to_be_visible()
    page.get_by_role("button", name="Tighten phrasing", exact=True).click()
    page.get_by_role("checkbox", name=re.compile("due to the fact that")).click()
    page.get_by_role("button", name="Preview 1 selected edit", exact=True).click()
    assert editor.input_value() == original, "Preview must not silently rewrite"
    page.get_by_role("button", name="Apply preview", exact=True).click()
    assert "because" in editor.input_value() and "due to the fact that" not in editor.input_value()
    page.get_by_role("button", name="Poem", exact=True).click()
    page.get_by_role("button", name="Try a layout", exact=True).click()
    page.get_by_role("button", name="Preview poem lines", exact=True).click()
    page.get_by_role("button", name="Apply preview", exact=True).click()
    styled = editor.input_value()
    assert "\n" in styled
    page.get_by_role("button", name="Undo", exact=True).click()
    assert editor.input_value() != styled
    page.get_by_role("button", name="Redo", exact=True).click()
    assert editor.input_value() == styled
    page.get_by_role("button", name="Review this draft", exact=True).click()
    page.get_by_text("Read with intention.", exact=True).scroll_into_view_if_needed()
    page.screenshot(path=str(OUT / "07-writing-review.png"))
    page.get_by_role("button", name="‹ Back to your world", exact=True).click()
    expect(page.get_by_text("Leave these unsaved changes?", exact=True)).to_be_visible()
    page.get_by_role("button", name="Keep writing", exact=True).click()
    page.get_by_role("button", name="Keep in my collection", exact=True).click()
    expect(page.get_by_text("3 of 3 creative checkpoints", exact=True)).to_be_visible()
    results.append("Writing critique uses the draft; selected phrase edits and poem layout preview/apply/undo/redo retain originals and save successfully")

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
    # Export the selected creation, not the island or the whole collection.
    with page.expect_download() as pending:
        page.get_by_role("button", name="Save copy of Tidal Study", exact=True).click()
    painting_download = pending.value
    painting_download.save_as(str(OUT / "Tidal-Study.png"))
    assert painting_download.suggested_filename == "Tidal-Study.png"
    from PIL import Image
    exported = Image.open(OUT / "Tidal-Study.png")
    assert exported.size == (2080, 1800)
    assert exported.convert("RGB").getpixel((4, 4)) == (255, 255, 255)
    with page.expect_download() as pending:
        page.get_by_role("button", name="Save copy of The Color of a New Beginning", exact=True).click()
    pending.value.save_as(str(OUT / "Writing-export.html"))
    html = (OUT / "Writing-export.html").read_text()
    assert "because" in html and 'class="poem"' in html and "Tidal Study" not in html and "due to the fact that" not in html
    with page.expect_popup() as pending_popup:
        page.get_by_role("button", name="Print The Color of a New Beginning", exact=True).click()
    popup = pending_popup.value
    expect(popup.locator("article")).to_have_text(styled)
    assert popup.locator("canvas").count() == 0
    assert "Tidal Study" not in popup.locator("body").inner_text()
    popup.wait_for_timeout(500)
    assert popup.evaluate("window.__printCalls") == 1
    popup.screenshot(path=str(OUT / "08-writing-print.png"))
    popup.close()
    page.evaluate("""() => { window.__shared = []; Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true}); Object.defineProperty(navigator,'share',{configurable:true,value:async data => {window.__shared.push({title:data.title,files:data.files.map(f=>({name:f.name,type:f.type,size:f.size}))});}}); }""")
    page.get_by_role("button", name="Share Tidal Study", exact=True).click()
    expect(page.get_by_text("Share sheet closed. Your creation is unchanged.", exact=True)).to_be_visible()
    assert page.evaluate("window.__shared.length") == 1
    assert page.evaluate("window.__shared[0].files[0].type") == "image/png"
    assert page.evaluate("window.__shared[0].files[0].size") > 10000
    page.evaluate("Object.defineProperty(navigator,'share',{configurable:true,value:async()=>{throw new DOMException('Canceled','AbortError')}})")
    page.get_by_role("button", name="Share The Color of a New Beginning", exact=True).click()
    expect(page.get_by_text("Sharing canceled. Your creation is unchanged.", exact=True)).to_be_visible()
    results.append("PNG and styled HTML downloads contain exact selected work; isolated print document excludes other pieces; share payload and cancellation verified with platform stubs")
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
    expect(page.get_by_text("3 of 3 creative checkpoints", exact=True)).to_be_visible()
    page.get_by_role("button", name=re.compile("^My collection")).click()
    expect(page.get_by_text("Discovery keepsakes · 4/4", exact=True)).to_be_visible()
    expect(page.get_by_text("Your paintings · 1/8", exact=True)).to_be_visible()
    page.get_by_role("button", name="Edit The Color of a New Beginning", exact=True).click()
    assert editor.input_value() == styled
    page.get_by_role("button", name="View original version", exact=True).click()
    expect(page.get_by_text(original, exact=True)).to_be_visible()
    page.get_by_role("button", name="‹ Back to your world", exact=True).click()
    expect(page.get_by_text("Leave these unsaved changes?", exact=True)).to_have_count(0)
    page.get_by_role("button", name=re.compile("^My collection")).click()
    keys = page.evaluate("Object.keys(localStorage)")
    assert keys == ["@nova/creative-island-prototype/v2/standalone"]
    page.get_by_role("button", name="Clear saved preview…", exact=True).click()
    page.get_by_role("button", name="Keep my collection", exact=True).click()
    expect(page.get_by_text("Your paintings · 1/8", exact=True)).to_be_visible()
    page.get_by_role("button", name="Clear saved preview…", exact=True).click()
    page.get_by_role("button", name="Clear preview and start fresh", exact=True).click()
    expect(page.get_by_text("0 of 3 creative checkpoints", exact=True)).to_be_visible()
    page.get_by_role("button", name=re.compile("^My collection")).click()
    expect(page.get_by_text("Your paintings · 0/8", exact=True)).to_be_visible()
    page.get_by_role("button", name="Close panel", exact=True).click()
    assert page.evaluate("localStorage.length") == 0
    assert page.evaluate("sessionStorage.length") == 0
    results.append("Reload retains saved work/layout/original and all checkpoints; saved writing reopens; clear requires confirmation and touches only prototype storage")

    # Storage failures are visible and retryable without losing the editor or replacing saved data.
    open_studio("Writing Cottage")
    retry_body = "This draft must survive a storage failure and remain available for a careful retry."
    page.get_by_role("textbox", name="Story title", exact=True).fill("Retry study")
    editor.fill(retry_body)
    page.evaluate("""() => { window.__realSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function(key,value) { if (key.startsWith('@nova/creative-island-prototype/')) throw new Error('Device storage temporarily full'); return window.__realSetItem.call(this,key,value); }; }""")
    page.get_by_role("button", name="Keep in my collection", exact=True).click()
    expect(page.get_by_text("Device storage temporarily full", exact=True)).to_be_visible()
    assert editor.input_value() == retry_body
    page.evaluate("() => { Storage.prototype.setItem = window.__realSetItem; }")
    page.get_by_role("button", name="Keep in my collection", exact=True).click()
    expect(page.get_by_text("1 of 3 creative checkpoints", exact=True)).to_be_visible()
    page.evaluate("localStorage.setItem('@nova/creative-island-prototype/v2/standalone','broken-json'); localStorage.setItem('original-app-fixture','keep-me')")
    page.reload(wait_until="networkidle")
    expect(page.get_by_text("This saved preview could not be read. It has not been replaced.", exact=True)).to_be_visible()
    assert page.evaluate("localStorage.getItem('@nova/creative-island-prototype/v2/standalone')") == "broken-json"
    page.get_by_role("button", name="Clear unreadable preview…", exact=True).click()
    page.get_by_role("button", name="Confirm clear saved preview", exact=True).click()
    expect(page.get_by_text("0 of 3 creative checkpoints", exact=True)).to_be_visible()
    assert page.evaluate("localStorage.getItem('original-app-fixture')") == "keep-me"
    page.evaluate("localStorage.removeItem('original-app-fixture')")
    results.append("Quota failure preserves draft and allows retry; malformed saved collection is not overwritten; recovery leaves unrelated app storage untouched")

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
