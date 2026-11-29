"""Verify the exported homepage and 3D Island against local assets only."""
import os
from playwright.sync_api import expect, sync_playwright
from browser_export import exported_site

with exported_site() as origin, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get("QA_CHROMIUM") or None,
        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    )
    try:
        context = browser.new_context(service_workers="block")
        context.route("**/*", lambda route: route.continue_()
                      if route.request.url.startswith(origin + "/") else route.abort())
        context.route_web_socket("**/*", lambda socket: socket.close())
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.goto(origin)
        expect(page.get_by_text("Welcome to Nova", exact=True).first).to_be_visible()
        page.goto(origin + "/island")
        expect(page.get_by_text("Nova Island", exact=True).first).to_be_visible()
        page.wait_for_function("""() => [...document.querySelectorAll('canvas')].some(
          c => {const gl=c.getContext('webgl2') || c.getContext('webgl');
                return gl && !gl.isContextLost() && gl.drawingBufferWidth > 0;})""")
        page.evaluate("""() => new Promise(resolve => {
          let frames=0; function frame() {if (++frames===12) resolve(); else requestAnimationFrame(frame);}
          requestAnimationFrame(frame);
        })""")
        assert not errors, errors
        print("PASS homepage, Island controls, live WebGL context and 12 animation frames")
    finally:
        browser.close()
