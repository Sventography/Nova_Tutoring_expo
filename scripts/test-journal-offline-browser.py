"""Exercise offline account notes, a rejected session and an intentional deletion on a local Expo export."""
import os
import runpy
import uuid
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from browser_export import exported_site

accounts = runpy.run_path(str(Path(__file__).with_name('test-account-switch-browser.py')))


def exercise(browser, origin):
    context = browser.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
    auth = accounts['LocalAuth'](origin)
    user = {
        'id': str(uuid.uuid4()), 'aud': 'authenticated', 'role': 'authenticated',
        'email': accounts['EMAILS'][0], 'user_metadata': {'username': 'offline-test'},
        'app_metadata': {'provider': 'email', 'providers': ['email']},
    }
    auth.users[user['email']] = user
    offline = False
    interrupted = []
    unauthorized = []

    def intercept(route):
        path = urlsplit(route.request.url).path
        if path in ('/rest/v1/journal_notes', '/rest/v1/rpc/nova_apply_journal_mutation'):
            if route.request.method != 'OPTIONS':
                if offline:
                    interrupted.append(path)
                    return route.abort('internetdisconnected')
                if route.request.headers.get('authorization', '').removeprefix('Bearer ') not in auth.sessions:
                    unauthorized.append(path)
        return auth.route(route)

    context.route('**/*', intercept)
    context.route_web_socket('**/*', lambda socket: socket.close())
    page = context.new_page()
    later = page.get_by_text('Maybe Later', exact=True)
    page.add_locator_handler(later, lambda: later.click())
    fault = page.get_by_text('Saved notes are available on this device. Account sync will retry.', exact=True)

    def button(label):
        return page.get_by_role('button', name=label, exact=True)

    def login():
        page.goto(origin + '/sign-in?mode=login')
        page.get_by_label('Login email').fill(user['email'])
        page.get_by_placeholder('••••••••').last.fill(accounts['PASSWORD'])
        page.get_by_text('Log In', exact=True).last.click()
        page.wait_for_function("location.pathname !== '/sign-in'")

    def pending(amount):
        page.wait_for_function("""([owner, expected]) => {
            const stored = localStorage.getItem('@nova/journal/v1/user/' + owner);
            return stored && JSON.parse(stored).pending.length === expected;
        }""", arg=[user['id'], amount])

    try:
        login()
        page.goto(origin + '/journal')
        button('New note').click()
        offline = True
        page.get_by_label('Note title').fill('Field study')
        page.get_by_label('Note body').fill('First observation.')
        button('Save note').click()
        expect(fault).to_be_visible()
        pending(1)
        expect(page.get_by_text('First observation.', exact=True)).to_be_visible()
        button('Edit').click()
        final_body = 'Second observation, still offline.'
        page.get_by_label('Note body').fill(final_body)
        button('Save note').click()
        expect(page.get_by_label("Note body")).to_have_count(0)
        expect(page.get_by_text(final_body, exact=True)).to_be_visible()
        assert auth.notes == {} and auth.journal_writes == 0 and interrupted
        page.reload()
        expect(fault).to_be_visible()
        expect(page.get_by_text(final_body, exact=True)).to_be_visible()
        pending(1)

        offline = False
        auth.sessions.clear()  # The provider has revoked the device's still-cached access token.
        with page.expect_response(lambda r: 'nova_apply_journal_mutation' in r.url and r.status == 401):
            button('Sync').click()
        expect(page.get_by_text(final_body, exact=True)).to_be_visible()
        pending(1)
        assert unauthorized and auth.journal_writes == 0

        login()
        page.goto(origin + '/journal')
        expect(page.get_by_text(final_body, exact=True)).to_be_visible()
        pending(0)
        assert auth.journal_writes == 1 and len(auth.notes) == 1
        assert next(iter(auth.notes.values()))['body'] == final_body

        page.once('dialog', lambda dialog: dialog.dismiss())
        button('Delete').click()
        expect(page.get_by_text(final_body, exact=True)).to_be_visible()
        assert len(auth.notes) == 1
        offline = True
        page.once('dialog', lambda dialog: dialog.accept())
        button('Delete').click()
        expect(fault).to_be_visible()
        pending(1)
        expect(page.get_by_text(final_body, exact=True)).to_have_count(0)
        page.reload()
        expect(fault).to_be_visible()
        expect(page.get_by_text(final_body, exact=True)).to_have_count(0)
        assert len(auth.notes) == 1
        offline = False
        button('Sync').click()
        pending(0)
        assert auth.notes == {} and auth.journal_writes == 2
        page.reload()
        expect(page.get_by_text('Your notes will appear here.', exact=True)).to_be_visible()
        expect(page.get_by_text(final_body, exact=True)).to_have_count(0)
    finally:
        context.close()


if __name__ == '__main__':
    with exported_site() as origin, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('QA_CHROMIUM'), args=['--no-sandbox'])
        try:
            exercise(browser, origin)
            print('PASS offline create and edit, cold reload, rejected session, owner reauthentication, one confirmed write, cancelled deletion, offline deletion and durable absence after reconnect')
        finally:
            browser.close()
