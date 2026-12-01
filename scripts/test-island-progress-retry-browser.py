"""Preserve guest Island XP when a device read fails during a study expedition."""
import json
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_export import exported_site


STORAGE_FAULT = """
const islandKey = '@island/state.v2:guest';
const read = Storage.prototype.getItem;
const write = Storage.prototype.setItem;
if (!read.call(localStorage, islandKey)) {
  write.call(localStorage, islandKey, JSON.stringify({ level: 4, xp: 35 }));
}
const qa = window.islandQA = {
  failReads: true,
  read: () => JSON.parse(read.call(localStorage, islandKey)),
  writes: 0
};
Storage.prototype.getItem = function(key) {
  if (this === localStorage && key === islandKey && qa.failReads) throw Error('device busy');
  return read.call(this, key);
};
Storage.prototype.setItem = function(key, value) {
  if (this === localStorage && key === islandKey) qa.writes++;
  return write.call(this, key, value);
};
write.call(localStorage, '@nova/dailyGreeting.v1:guest', new Date().toLocaleDateString('sv-SE'));
"""


def check(browser, origin):
    context = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    try:
        context.add_init_script(STORAGE_FAULT)
        context.route("**/*", lambda route: route.continue_() if
                      route.request.method == "GET" and route.request.url.startswith(origin + "/")
                      else route.abort())
        context.route_web_socket("**/*", lambda socket: socket.close())
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(origin + "/expeditions")
        for step in range(3):
            challenge = page.get_by_text(f"CHALLENGE {step + 1} OF 3", exact=True)
            panel = challenge.locator("..")
            expect(challenge).to_be_visible()
            choices = panel.get_by_role("button")
            for i in range(4):
                choices.nth(i).click()
                if panel.get_by_text("That's right!", exact=True).count():
                    break
            panel.get_by_text("See results" if step == 2 else "Continue", exact=True).click()

        finish = page.get_by_text("Complete expedition", exact=True)
        retry = page.get_by_text("Retry Island progress", exact=True)
        # Either complete action must leave the saved snapshot intact until read confirmation.
        (retry if retry.count() else finish).click()
        assert page.evaluate("islandQA.writes") == 0, page.evaluate("islandQA.read()")
        expect(retry).to_be_visible()
        assert page.evaluate("Object.keys(localStorage).some(k => k.startsWith('@nova/study-expedition:completed:'))") is False
        page.evaluate("islandQA.failReads = false")
        retry.click()
        expect(finish).to_be_visible()
        finish.click()
        expect(page.get_by_text("Expedition completed!", exact=True)).to_be_visible()
        saved = page.evaluate("islandQA.read()")
        assert (saved["level"], saved["xp"]) == (4, 40), saved
        page.reload()
        expect(page.get_by_text("Expedition completed!", exact=True)).to_be_visible()
        assert page.evaluate("islandQA.read().xp") == 40
        # Quiz calls the provider independently of the expedition screen. A
        # correct answer must still advance while this guest save is unreadable.
        page.goto(origin + "/quiz")
        page.get_by_text("Abstract Algebra (Intro)", exact=True).first.click()
        expect(page.get_by_text("Question 1 / 20", exact=True)).to_be_visible()
        lines = page.locator("body").inner_text().splitlines()
        card_path = Path(__file__).resolve().parents[1] / "app/data/flashcards/abstract_algebra_intro.json"
        answers = {card["q"]: card["a"] for card in json.loads(card_path.read_text())["cards"]}
        question = next(line for line in lines if line in answers)
        page.get_by_text(answers[question], exact=True).click()
        expect(page.get_by_text("Question 2 / 20", exact=True)).to_be_visible()
        assert page.evaluate("islandQA.writes") == 0
        assert page.evaluate("islandQA.read().xp") == 40
        assert not errors, errors
        print("PASS: failed guest read caused zero writes, retry restored level 4 / 35 XP; completion and reload retained 40 XP; quiz continued without overwriting the unread save.")
    finally:
        context.close()


if __name__ == "__main__":
    with exported_site() as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ["QA_CHROMIUM"], args=["--no-sandbox"])
        try:
            check(browser, origin)
        finally:
            browser.close()
