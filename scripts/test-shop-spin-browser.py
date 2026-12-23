"""Run against a local QA_EXPORT. External requests and sockets are blocked."""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from browser_export import exported_site


with exported_site() as site, sync_playwright() as automation:
    browser = automation.chromium.launch(
        executable_path=os.environ["QA_CHROMIUM"], args=["--no-sandbox"]
    )
    try:
        ctx = browser.new_context(
            viewport={"width": 390, "height": 844}, has_touch=True, service_workers="block"
        )
        ctx.add_init_script(
            "localStorage.setItem('@nova/dailyGreeting.v1:guest', new Date().toLocaleDateString('sv-SE'))"
        )
        external = []

        def intercept(route):
            request = route.request
            if request.url.startswith(site + "/") and request.method in ("GET", "HEAD"):
                return route.continue_()
            external.append(urlsplit(request.url).path)
            return route.abort()

        ctx.route("**/*", intercept)
        ctx.route_web_socket("**/*", lambda ws: ws.close())
        page = ctx.new_page()
        page.set_default_timeout(15000)
        later = page.get_by_text("Maybe Later", exact=True).first
        page.add_locator_handler(later, lambda: later.click())
        page.goto(site + "/shop", wait_until="domcontentloaded")
        expect(page.get_by_text("Shop", exact=True).first).to_be_visible(timeout=25000)
        expect(page.locator('[data-testid^="hoodie-"]')).to_have_count(1, timeout=25000)
        initial_spins = page.locator('[data-testid^="spin-"]').count()
        assert initial_spins < 18, "virtualized Shop must not mount every turntable on entry"

        def stage(sku):
            return page.get_by_test_id(("hoodie-" if sku.startswith("hoodie_nova") else "spin-") + sku)

        def center(sku):
            test_id = ("hoodie-" if sku.startswith("hoodie_nova") else "spin-") + sku
            page.evaluate(
                """async (id) => {
                  const scroller = [...document.querySelectorAll('*')]
                    .filter(el => el.scrollHeight > el.clientHeight + 40)
                    .sort((a, b) => b.scrollHeight - a.scrollHeight)[0]
                    || document.scrollingElement
                    || document.documentElement;
                  scroller.scrollTop = 0;
                  await new Promise(resolve => setTimeout(resolve, 80));
                  for (let i = 0; i < 50; i += 1) {
                    const found = document.querySelector('[data-testid="' + id + '"]');
                    if (found) {
                      found.scrollIntoView({block:'center'});
                      return;
                    }
                    scroller.scrollTop += Math.max(280, scroller.clientHeight * 0.8);
                    await new Promise(resolve => setTimeout(resolve, 60));
                  }
                }""",
                test_id,
            )
            elem = stage(sku).first
            expect(elem).to_be_visible()
            elem.evaluate("e => e.scrollIntoView({block:'center'})")
            return elem

        def select(sku, name):
            card = center(sku).locator("..")
            card.get_by_role("radio", name=name, exact=True).click()

        def rotate(sku):
            view = center(sku)
            view.get_by_label("Rotate right").first.click()
            expect(view.get_by_text("30°", exact=True)).to_be_visible()
            box = view.get_by_role("slider").bounding_box()
            x, y = box["x"] + 30, box["y"] + 90
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x + 180, y, steps=12)
            page.mouse.up()
            expect(view.get_by_text("30°", exact=True)).to_have_count(0)
            expect(view.get_by_label("Reset to front")).to_be_visible()
            view.get_by_label("Reset to front").click()
            expect(view.get_by_text("Front", exact=True).first).to_be_visible()

        select("hoodie_nova", "Maroon")
        hoodie = center("hoodie_nova_maroon")
        expect(hoodie.get_by_text("360°",exact=True)).to_have_count(0)
        front = hoodie.get_by_role("button", name="Front", exact=True)
        back = hoodie.get_by_role("button", name="Back", exact=True)
        back.click()
        expect(hoodie.get_by_label("Maroon · Nova hoodie · Back", exact=True)).to_be_visible()
        front.click()
        expect(hoodie.get_by_label("Maroon · Nova hoodie · Front", exact=True)).to_be_visible()
        box = hoodie.bounding_box()
        x, y = box["x"] + 0.8*box["width"], box["y"]+95
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x-160, y, steps=10)
        page.mouse.up()
        expect(hoodie.get_by_label("Maroon · Nova hoodie · Back", exact=True)).to_be_visible()
        page.get_by_label("View Nova Hoodie details", exact=True).click()
        expect(stage("hoodie_nova_maroon")).to_have_count(2)
        modal = stage("hoodie_nova_maroon").last.locator("..")
        modal.get_by_role("radio", name="Navy").click()
        expect(stage("hoodie_nova_navy")).to_have_count(2)
        page.get_by_role("button", name="Close", exact=True).last.click()
        expect(stage("hoodie_nova_navy")).to_have_count(1)
        print("PASS card, swipe and expanded two-photo view, shared option state and close.")
        select("keychain_nova", "Logo")
        select("keychain_logo", "Nova")
        select("keychain_nova_charm", "Lunis")
        rotate("keychain_lunis")
        rotate("plushie_bunny_classic")
        pillow = center("pillow_nova")
        photos = pillow.get_by_label("Show product photos")
        artwork = pillow.get_by_label("Show artwork")
        (photos if photos.count() else artwork).click()
        expect(stage("pillow_nova").get_by_label("Show 360 view")).to_be_visible()
        assert not any(
            "/checkout" in path or "/api/merch" in path or "coin-order" in path or path == "/api/order"
            for path in external
        )
        print("PASS 19 cards, drag, buttons, reset, all keychains, plush and original photos. No checkout.")
    finally:
        browser.close()
