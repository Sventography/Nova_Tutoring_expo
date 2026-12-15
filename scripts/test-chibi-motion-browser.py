"""Check center companions in the exported island with synthetic guest progress."""
import os
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from playwright.sync_api import sync_playwright

from browser_export import exported_site


# Observe the real Three.js scene through its development-tools event.
SETUP = """
window.__THREE_DEVTOOLS__ = new EventTarget();
__THREE_DEVTOOLS__.addEventListener('observe', event => {
  if (event.detail.isScene) window.islandScene = event.detail;
});
localStorage.setItem('@nova/companion.friendship.v1/guest', JSON.stringify({
  'companion:star_throw': 120, 'companion:party_3d': 120, 'companion:party_3d_2': 120
}));
localStorage.setItem('@nova/islandGuide.v2:guest','seen');
"""
POSES = """
() => {
  const samples = [];
  window.islandScene?.traverse(actor => {
    if (!actor.isGroup || !['Nova', 'Lunis'].includes(actor.name)) return;
    // Observe the poses, including blinks and ears, and Nova's existing action props.
    const figure = actor.name === 'Nova' ? actor.parent.parent : actor.parent;
    const transforms = [];
    figure.traverse(part => {
      transforms.push([part.matrixWorld.elements.slice(), part.visible]);
    });
    samples.push([actor.uuid, actor.name, transforms]);
  });
  return samples;
}
"""


def check_walk(page):
    walk = page.get_by_role("button", name="Walk around the island at eye level")
    walk.scroll_into_view_if_needed()
    canvas = page.locator("canvas").first
    original = canvas.bounding_box()
    page.evaluate("""() => {
      window.initialCanvas = document.querySelector("canvas");
      const scene = window.islandScene;
      const before = scene.onBeforeRender;
      scene.onBeforeRender = function(renderer, world, camera, ...rest) {
        window.islandCamera = camera;
        before.call(this, renderer, world, camera, ...rest);
      };
    }""")
    walk.tap()
    overview = page.get_by_role("button", name="Return to the island overview")
    overview.wait_for()
    page.wait_for_function("""() => {
      const rect = window.initialCanvas.getBoundingClientRect();
      return rect.x === 0 && rect.y === 0 &&
        rect.width === innerWidth && rect.height === innerHeight;
    }""")
    assert 44 <= overview.bounding_box()["height"] < 100, "Overview control stretched vertically"
    # At eye level the camera should face the island center, not open sky.
    page.wait_for_function("""() => {
      const camera = window.islandCamera;
      return camera && camera.position.y < 2.2;
    }""")
    assert page.evaluate("""() => {
      const camera = window.islandCamera;
      return camera.getWorldDirection(camera.position.clone()).dot(camera.position) < 0;
    }"""), "Walk camera points away from the island"
    overview.tap()
    walk.wait_for()
    page.wait_for_function("""box => {
      const rect = window.initialCanvas.getBoundingClientRect();
      return Object.entries(box).every(([key, value]) => Math.abs(rect[key] - value) < 1);
    }""", arg=original)
    print("PASS: same canvas expands to the viewport, faces inward and returns to overview", flush=True)


def exercise(browser, origin, reduced):
    context = browser.new_context(
        viewport={"width": 390 if reduced else 1100, "height": 844},
        reduced_motion="reduce" if reduced else "no-preference",
        has_touch=reduced, is_mobile=reduced, timezone_id="America/New_York",
        service_workers="block",
    )
    try:
        context.route("**/*", lambda r: r.continue_() if
                      r.request.url.startswith(origin + "/") and r.request.method in ("GET", "HEAD")
                      else r.abort())
        context.route_web_socket("**/*", lambda ws: ws.close())
        context.add_init_script(SETUP)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        now = datetime(2026, 11, 27, 3 if reduced else 17, tzinfo=timezone.utc)
        page.clock.set_fixed_time(now)
        # Install the fixed local date explicitly so the greeting cannot cover Walk.
        local_date = now.astimezone(ZoneInfo("America/New_York")).date().isoformat()
        page.add_init_script(f"localStorage.setItem('@nova/dailyGreeting.v1:guest','{local_date}')")
        page.goto(origin + "/island")
        page.wait_for_function(f"({POSES})().length === 4", timeout=90000)
        page.wait_for_timeout(750)
        frames = []
        for _ in range(9):
            frames.append(page.evaluate(POSES))
            page.wait_for_timeout(150)
        for frame in frames:
            assert sorted(sample[1] for sample in frame) == ["Lunis", "Nova", "Nova", "Nova"]
        for index in range(4):
            samples = [frame[index] for frame in frames]
            assert len({sample[0] for sample in samples}) == 1, "Companion remounted during sample"
            moved = any(sample[1:] != samples[0][1:] for sample in samples[1:])
            assert moved != reduced, (index, reduced, moved)
        if reduced:
            check_walk(page)
        assert not errors, errors
        print(f"PASS: Lunis and three Nova variants, reduced motion={reduced}", flush=True)
    finally:
        context.close()


if __name__ == "__main__":
    with exported_site() as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.environ["QA_CHROMIUM"],
            args=["--no-sandbox", "--enable-unsafe-swiftshader", "--use-gl=angle",
                  "--use-angle=swiftshader", "--disable-gpu-compositing", "--disable-accelerated-2d-canvas"],
        )
        try:
            for reduced in (False, True):
                exercise(browser, origin, reduced)
        finally:
            browser.close()
