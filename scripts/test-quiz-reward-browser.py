"""Verify the actual question button handles rapid same-answer callbacks once."""
import json
import os
from pathlib import Path
import runpy

from playwright.sync_api import expect, sync_playwright
from browser_export import exported_site

accounts = runpy.run_path(str(Path(__file__).with_name('test-account-switch-browser.py')))
cards = json.loads((Path(__file__).resolve().parents[1] /
                   'app/data/flashcards/abstract_algebra_intro.json').read_text())['cards']
balance = '@nova/coins:guest:v4'
record = balance + ':meta:v2'


def check(browser, origin):
    context = browser.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
    try:
        context.route('**/*', accounts['LocalAuth'](origin).route)
        context.route_web_socket('**/*', lambda ws: ws.close())
        context.add_init_script("localStorage.setItem('@nova/dailyGreeting.v1:guest', new Date().toLocaleDateString('sv-SE'))")
        page = context.new_page()
        page_errors = []
        page.on('pageerror', lambda error: page_errors.append(str(error)))
        later = page.get_by_text('Maybe Later', exact=True)
        page.add_locator_handler(later, lambda: later.click())

        def answer():
            expect(page.get_by_text('Question 1 / 20', exact=True)).to_be_visible()
            visible = set(page.locator('body').inner_text().splitlines())
            return next(card['a'] for card in cards if card['q'] in visible)

        def open_quiz():
            page.goto(origin + '/quiz')
            page.get_by_text('Abstract Algebra (Intro)', exact=True).first.click()

        page.goto(origin + '/quiz')
        page.evaluate("key => localStorage.setItem(key, '37')", balance)
        open_quiz()
        correct = page.get_by_text(answer(), exact=True).first
        correct.evaluate("""node => {
          for (let i = 0; i < 6; i++) node.dispatchEvent(new MouseEvent('click', {bubbles: true}));
        }""")
        page.wait_for_function("key => Number(localStorage.getItem(key)) > 37", arg=balance)
        expect(page.get_by_text('Correct: 1', exact=True)).to_be_visible()
        expect(page.get_by_text('Question 2 / 20', exact=True)).to_be_visible()
        page.get_by_text('Finish', exact=True).first.click()
        page.wait_for_function("JSON.parse(localStorage.getItem('@nova/quizHistory.v1:guest') || '[]').length === 1")
        assert page.evaluate("key => Number(localStorage.getItem(key))", balance) == 42
        wallet = page.evaluate("key => JSON.parse(localStorage.getItem(key))", record)
        assert wallet['value'] == 42
        assert len(json.loads(wallet['quiz'])['answerReceipts']) == 1

        # Returning to the quiz creates a genuine new attempt, which can earn the normal award.
        open_quiz()
        page.get_by_text(answer(), exact=True).first.click()
        page.wait_for_function("key => Number(localStorage.getItem(key)) >= 47", arg=balance)
        assert page.evaluate("key => Number(localStorage.getItem(key))", balance) == 47
        wallet = page.evaluate("key => JSON.parse(localStorage.getItem(key))", record)
        assert len(json.loads(wallet['quiz'])['answerReceipts']) == 2
        assert not page_errors, page_errors
        print('PASS six rapid clicks credited one answer and five Nova Coins. A new attempt earned five more.')
    finally:
        context.close()


if __name__ == '__main__':
    with exported_site() as origin, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ['QA_CHROMIUM'])
        try:
            check(browser, origin)
        finally:
            browser.close()
