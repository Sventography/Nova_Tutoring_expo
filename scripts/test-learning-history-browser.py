"""Verify a guest quiz attempt, History, Focus Practice and scoped deletion on an isolated export."""
import os
import runpy
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from browser_export import exported_site

accounts = runpy.run_path(str(Path(__file__).with_name("test-account-switch-browser.py")))


def exercise(browser, origin):
    context = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    fixture = accounts["LocalAuth"](origin)
    context.route("**/*", fixture.route)
    context.route_web_socket("**/*", lambda ws: ws.close())
    page = context.new_page()
    try:
        page.goto(origin + "/history")
        page.evaluate("""() => {
          localStorage.setItem('@nova/dailyGreeting.v1:guest', new Date().toLocaleDateString('sv-SE'));
          localStorage.setItem('@nova/quizHistory.v1', JSON.stringify([{
            title:'Unattributed fixture', topicId:'legacy', total:1, correct:1, percent:100
          }]));
          localStorage.setItem('@nova/focusPractice.v1', JSON.stringify([{
            question:'Unattributed question?', topicId:'legacy', correctAnswer:'Fixture'
          }]));
        }""")
        page.reload()
        expect(page.get_by_text("No quizzes yet", exact=True)).to_be_visible()
        page.goto(origin + "/focus-practice")
        expect(page.get_by_text("Nothing to focus on yet", exact=True)).to_be_visible()
        page.goto(origin + "/quiz")
        page.get_by_text("Abstract Algebra (Intro)", exact=True).first.click()
        page.get_by_text("Finish", exact=True).click()
        page.wait_for_function("JSON.parse(localStorage.getItem('@nova/quizHistory.v1:guest') || '[]').length > 0")
        page.goto(origin + "/history")
        page.get_by_text("Recent", exact=True).click()
        expect(page.get_by_text("Abstract Algebra (Intro)", exact=True)).to_be_visible()
        assert page.evaluate("JSON.parse(localStorage.getItem('@nova/quizHistory.v1:guest')).length") == 1
        page.get_by_text("Clear", exact=True).click()
        dialog = page.get_by_role("alert")
        dialog.get_by_text("Cancel", exact=True).click()
        expect(page.get_by_text("Abstract Algebra (Intro)", exact=True)).to_be_visible()
        page.get_by_text("Clear", exact=True).click()
        dialog.get_by_text("Clear", exact=True).click()
        expect(page.get_by_text("No quizzes yet", exact=True)).to_be_visible()
        page.reload()
        expect(page.get_by_text("No quizzes yet", exact=True)).to_be_visible()
        assert page.evaluate("JSON.parse(localStorage.getItem('@nova/quizHistory.v1'))[0].title") == "Unattributed fixture"
        assert page.evaluate("JSON.parse(localStorage.getItem('@nova/focusPractice.v1'))[0].topicId") == "legacy"
    finally:
        context.close()


if __name__ == "__main__":
    with exported_site() as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ["QA_CHROMIUM"])
        try:
            exercise(browser, origin)
            print("PASS guest Quiz, single attempt, History and Focus isolation, cancel/clear and reload")
        finally:
            browser.close()
