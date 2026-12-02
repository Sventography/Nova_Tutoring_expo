"""Exercise the Discover Lighting Lab with isolated mobile Chromium touch input.

QA_EXPORT=/path/to/export QA_CHROMIUM=/path/to/chromium python scripts/test-lighting-lab-browser.py
Optional QA_SCREENSHOTS writes the actual phone-width lab.
"""
import io
import os
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser_export import exported_site


def exercise(browser, origin, width):
    context = browser.new_context(viewport={"width": width, "height": 844},
                                  has_touch=True, is_mobile=True, service_workers="block")
    context.route("**/*", lambda route: route.continue_()
                  if route.request.url.startswith(origin + "/") else route.abort())
    context.route_web_socket("**/*", lambda ws: ws.close())
    context.add_init_script(
        "localStorage.setItem('@nova/dailyGreeting.v1:guest', new Date().toLocaleDateString('sv-SE'))"
    )
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(15000)
    cdp = context.new_cdp_session(page)

    def open_lab():
        page.goto(origin + "/discover")
        page.get_by_role("textbox", name="Search discovery topics").fill("single light")
        page.get_by_role("button", name="Tell a story with a single light", exact=False).last.tap()
        expect(page.get_by_role("heading", name="Lighting Lab")).to_be_visible()

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def swipe(x, y, dx, dy, steps=8, inspect=None):
        def event(kind, x1, y1):
            points = [] if kind == "touchEnd" else [{"x": x1, "y": y1}]
            cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})
        event("touchStart", x, y)
        for i in range(1, steps + 1):
            event("touchMove", x + dx * i / steps, y + dy * i / steps)
            if inspect and i == steps // 2:
                inspect()
        event("touchEnd", x, y)

    def rendered_portrait(portrait):
        # SVG IDs change across mounts. Compare every paint and geometry attribute
        # with local resource references normalized to their semantic names.
        return portrait.evaluate("""svg => svg.innerHTML.replace(/[\\w-]+-(face|light|drape)/g, '$1')""")

    portrait = page.get_by_test_id("lighting-portrait")
    triangle = page.get_by_test_id("lighting-cheek-triangle")
    handle = page.get_by_test_id("key-light-handle")
    try:
        open_lab()
        expect(page.get_by_text("Key height · 20°")).to_be_visible()
        button("Reopen saved setup").tap()
        expect(page.get_by_text("No setup saved yet.")).to_be_visible()
        expect(triangle).to_have_attribute("opacity", "0")
        button("Rembrandt preset").tap()
        expect(portrait).to_have_attribute("aria-label", "Portrait approximation. Small bright triangle under the right eye.")
        assert float(triangle.get_attribute("opacity")) > 0.85

        # Check rendered pixels under the shadow-side eye against the adjacent cheek.
        png = portrait.screenshot()
        image = Image.open(io.BytesIO(png)).convert("RGB")
        scale = min(image.width / 256, image.height / 252)

        def red(x, y):
            return image.getpixel((round((image.width - 256 * scale) / 2 + x * scale),
                                   round((image.height - 252 * scale) / 2 + y * scale)))[0]

        assert red(151, 120) > red(166, 120) + 25, (red(151, 120), red(166, 120))
        pics = os.environ.get("QA_SCREENSHOTS")
        if pics and width == 390:
            path = Path(pics)
            path.mkdir(parents=True, exist_ok=True)
            heading = page.get_by_role("heading", name="Lighting Lab")
            heading.evaluate("el => el.scrollIntoView({block:'start'})")
            page.screenshot(path=str(path / "Nova-Lighting-Lab.png"))
            (path / "Nova-Lighting-Lab-portrait.png").write_bytes(png)

        handle.scroll_into_view_if_needed()
        box = handle.bounding_box()
        before = triangle.get_attribute("opacity")
        map_top = handle.locator("..").bounding_box()["y"]
        swipe(box["x"] + 24, box["y"] + 24, 68, -24, inspect=lambda:
              expect(triangle).not_to_have_attribute("opacity", before))
        assert abs(handle.locator("..").bounding_box()["y"] - map_top) < 2
        assert portrait.screenshot() != png
        expect(page.get_by_text("Key position · 45° left")).to_have_count(0)

        # A vertical swipe away from the handle scrolls the page.
        handle.scroll_into_view_if_needed()
        diagram = handle.locator("..")
        b = diagram.bounding_box()
        swipe(b["x"] + 16, b["y"] + 85, 0, -72)
        page.wait_for_function(
            "({top}) => Math.abs(document.querySelector('[data-testid=key-light-handle]').parentElement.getBoundingClientRect().top-top)>20",
            arg={"top": b["y"]},
        )
        assert page.evaluate("document.documentElement.scrollWidth") <= width

        button("Increase key height").press("Enter")
        expect(page.get_by_text("Key height · 40°")).to_be_visible()
        button("Decrease key brightness").tap()
        expect(page.get_by_text("Key brightness · 80%")).to_be_visible()
        button("Add fill").tap()
        button("Adjust fill").tap()
        expect(button("Adjust fill")).to_have_attribute("aria-pressed", "true")
        button("Adjust key").press("Enter")
        expect(button("Adjust key")).to_have_attribute("aria-pressed", "true")
        fill = page.get_by_test_id("fill-light-handle")
        fill.scroll_into_view_if_needed()
        b = fill.bounding_box()
        swipe(b["x"] + 24, b["y"] + 24, -35, 0)
        assert abs(fill.bounding_box()["x"] - b["x"]) > 20
        button("Adjust fill").press("Enter")
        expect(button("Adjust fill")).to_have_attribute("aria-pressed", "true")
        button("Move fill light closer").tap()
        button("Add reflector").tap()
        button("Save setup").tap()
        expect(page.get_by_text("Setup saved on this device.")).to_be_visible()
        saved_portrait = rendered_portrait(portrait)
        button("Reset lighting").tap()
        expect(page.get_by_text("Key brightness · 75%")).to_be_visible()

        # A fresh page reload with retained local storage starts at default.
        open_lab()
        button("Reopen saved setup").tap()
        expect(page.get_by_text("Saved setup reopened.")).to_be_visible()
        expect(page.get_by_text("Key height · 40°")).to_be_visible()
        expect(page.get_by_text("Key brightness · 80%")).to_be_visible()
        expect(button("Remove fill")).to_be_visible()
        expect(button("Remove reflector")).to_be_visible()
        assert rendered_portrait(portrait) == saved_portrait
        if pics and width == 390:
            button("Save setup").scroll_into_view_if_needed()
            page.screenshot(path=str(Path(pics) / "Nova-Lighting-Lab-saved-controls.png"))
        assert not errors, errors
        print(f"PASS {width}px Discover: live shadow and triangle pixels, touch drag vs scroll, keyboard adjustment, fill, reflector, reset and reopened render")
    except Exception:
        if os.environ.get("QA_SCREENSHOTS"):
            page.screenshot(path=str(Path(os.environ["QA_SCREENSHOTS"]) / f"lighting-debug-{width}.png"))
        raise
    finally:
        context.close()


with exported_site() as origin, sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ["QA_CHROMIUM"], args=["--no-sandbox"])
    try:
        for width in (390, 320):
            exercise(browser, origin, width)
    finally:
        browser.close()
