"""Exercise WebGL startup failure and recovery on the exported 3D Island."""
import os

from playwright.sync_api import expect, sync_playwright

from browser_export import exported_site


CONTEXT_HOOK = """
localStorage.setItem('@nova/islandGuide.v2:guest', 'seen');
localStorage.setItem('@nova/dailyGreeting.v1:guest', new Date().toLocaleDateString('sv-SE'));
window.blockIslandGL = true;
window.failedContexts = 0;
window.islandDraws = 0;
const getContext = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function(type, ...options) {
  if (window.blockIslandGL && type.includes('webgl')) {
    window.failedContexts++;
    return null;
  }
  return getContext.call(this, type, ...options);
};
const drawElements = WebGL2RenderingContext.prototype.drawElements;
WebGL2RenderingContext.prototype.drawElements = function(...args) {
  window.islandDraws++;
  return drawElements.apply(this, args);
};
"""


def check(browser, origin):
    context = browser.new_context(reduced_motion="reduce", service_workers="block")
    try:
        context.route("**/*", lambda route: route.continue_() if
                      route.request.url.startswith(origin + "/") and route.request.method == "GET"
                      else route.abort())
        context.route_web_socket("**/*", lambda socket: socket.close())
        context.add_init_script(CONTEXT_HOOK)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(origin + "/island", wait_until="domcontentloaded")
        retry = page.get_by_role("button", name="Retry 3D")
        expect(retry).to_be_visible(timeout=60000)
        attempts = page.evaluate("window.failedContexts")
        assert attempts > 0
        retry.click()
        page.wait_for_function("old => window.failedContexts > old", arg=attempts)
        expect(retry).to_be_visible()
        assert page.evaluate("window.islandDraws") == 0

        page.get_by_role("button", name="Visit my Island interest garden").click()
        page.wait_for_url("**/interest-garden")
        page.go_back()
        expect(retry).to_be_visible(timeout=60000)
        page.evaluate("window.blockIslandGL = false")
        retry.click()
        page.wait_for_function("window.islandDraws > 20", timeout=90000)
        expect(retry).to_have_count(0)
        assert not errors, errors
        print("PASS: WebGL failure, repeat retry, navigation, and resumed 3D rendering")
    finally:
        context.close()


if __name__ == "__main__":
    with exported_site() as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.environ["QA_CHROMIUM"],
            args=["--no-sandbox", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"],
        )
        try:
            check(browser, origin)
        finally:
            browser.close()
