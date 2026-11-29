"""Exercise Chapter 1 and its return to Ask using a fresh guest on a local export.

Run from the repository root with QA_EXPORT and QA_CHROMIUM set.
"""
import os
import re
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from browser_export import exported_site


def verify():
    with exported_site() as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ['QA_CHROMIUM'],
                                             args=['--no-sandbox'])
        context = browser.new_context(service_workers='block', reduced_motion='reduce')
        blocked = []
        errors = []

        def local_only(route):
            request = route.request
            if request.url.startswith(origin + '/') and request.method in ('GET', 'HEAD'):
                return route.continue_()
            blocked.append((request.method, urlsplit(request.url).path))
            return route.abort()

        context.route('**/*', local_only)
        context.route_web_socket('**/*', lambda socket: socket.close())
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        later = page.get_by_text('Maybe Later', exact=True)
        page.add_locator_handler(later, lambda: later.click())
        field = page.locator('textarea,input:not([type=hidden])').filter(visible=True).last
        send = page.get_by_role('button', name='Send message', exact=True)
        back_to_ask = page.get_by_role('button', name='← Back to Ask Nova', exact=True)

        def ask(question, reply):
            field.fill(question)
            send.click()
            expect(field).to_have_value('')
            page.get_by_text(re.compile(re.escape(reply), re.I)).filter(visible=True).last.wait_for()

        try:
            # A direct link has no earlier Ask screen in the web navigation stack.
            page.goto(origin + '/archive-field-notes')
            page.get_by_text('The Lantern copy is sealed.', exact=False).wait_for()
            back_to_ask.click()
            expect(page).to_have_url(origin + '/ask')
            expect(send).to_be_visible()

            ask('She was here first', 'folded note in the Starlight Garden')
            ask('Read the Garden note.', 'printed chart says sixteen')
            ask('Nova, what were you counting?', 'bring a lantern close')
            ask('Read the telescope observation.', 'TWO INITIALS BENEATH IT')
            ask('Who signed the chart?', 'N.V.')
            ask('Who was N.V.?', 'inventory label')

            page.goto(origin + '/shop')
            page.get_by_text('Bunny Plushie (White)', exact=True).first.click()
            page.get_by_role('button', name='Read the old inventory label').click()
            page.get_by_text('i repaired the ear myself', exact=False).first.wait_for()
            page.goto(origin + '/ask')
            ask('Who really mended the rabbit’s ear?', 'Focus Practice')
            ask('Read the Focus Practice margin.', 'what i almost believed')
            page.reload()
            ask('Continue the Nova archive', 'Why would Nora save a wrong answer')
            ask('Why would Nora save a wrong answer?', 'Island Library')
            ask('Read Nora’s notebook.', "Don't erase the first one")
            ask('Where did Nora save her first answer?', 'contact sheet and a relay transcript')

            page.get_by_role('button', name='Read the recovered field notes', exact=False).last.click()
            page.get_by_text('KEPT IN PENCIL', exact=False).first.wait_for()
            page.get_by_text('I labeled it FIRST DRAFT', exact=False).first.wait_for()
            page.get_by_text('fieldOrder', exact=False).first.wait_for()
            back_to_ask.click()
            expect(page).to_have_url(origin + '/ask')
            expect(send).to_be_visible()

            ask('Find the UNERASED FIRST DRAFT', 'First attempt, crossed out: Seventeen')
            ask('Were those really Nora’s memories?', 'Session 017 closed. Chapter 1 complete.')
            page.reload()
            ask('Replay Session 017', 'Session 017 closed. Chapter 1 complete.')
            page.goto(origin + '/journal')
            page.get_by_text('She was here first.', exact=True).first.wait_for()
            assert not errors, errors
            assert all(method in ('GET', 'HEAD') and '/api/ask' not in path and 'reward' not in path
                       for method, path in blocked), blocked
        finally:
            browser.close()


if __name__ == '__main__':
    verify()
    print('PASS direct and in-story returns to Ask, guest Chapter 1 completion, reload, replay and Journal.')
