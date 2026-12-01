"""Registration, local persistence and account switching on an isolated Expo export.

Set QA_EXPORT to a local isolated-preview export and optionally set QA_CHROMIUM.
The synthetic auth service exists only in the browser's request interceptor. It
does not contact Supabase, confirm real email or verify hosted row-level policies.
"""
import base64
import hashlib
import hmac
import json
import os
import time
import uuid
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import Error, sync_playwright
from browser_export import exported_site


STAGING_HOST = 'gouhhltupxaycuysdtrw.supabase.co'
EMAILS = ['qa1@example.invalid', 'qa2@example.invalid']
PASSWORD = 'local-fixture-password'


def encoded(data):
    return base64.urlsafe_b64encode(data).decode().rstrip('=')


class LocalAuth:
    def __init__(self, origin):
        self.origin = origin
        self.users = {}
        self.sessions = {}
        self.notes = {}
        self.journal_requests = 0
        self.journal_writes = 0
        self.held_confirmation = False
        self.journal_reads = 'visible'

    def session(self, user):
        now = int(time.time())
        claims = {'iat': now, 'exp': now + 3600, 'sub': user['id'], 'role': 'authenticated',
                  'aud': 'authenticated', 'session_id': str(uuid.uuid4())}
        body = '.'.join(encoded(json.dumps(part).encode())
                        for part in ({'alg': 'HS256', 'typ': 'JWT'}, claims))
        signature = hmac.new(b'test-fixture-only', body.encode(), hashlib.sha256).digest()
        token = body + '.' + encoded(signature)
        self.sessions[token] = user
        return {'access_token': token, 'token_type': 'bearer', 'expires_in': 3600,
                'expires_at': now + 3600, 'refresh_token': str(uuid.uuid4()), 'user': user}

    def route(self, route):
        req = route.request
        if req.url.startswith(self.origin + '/') and req.method in ('GET', 'HEAD'):
            return route.continue_()
        url = urlsplit(req.url)
        if url.hostname != STAGING_HOST:
            return route.abort()

        def respond(result, code=200):
            headers = {'Access-Control-Allow-Origin': self.origin, 'Access-Control-Allow-Headers': '*',
                       'Access-Control-Allow-Methods': 'GET,POST,OPTIONS,PATCH,DELETE'}
            return route.fulfill(status=code, content_type='application/json',
                                 headers=headers, body=json.dumps(result))

        token = req.headers.get('authorization', '').removeprefix('Bearer ')
        user = self.sessions.get(token)
        if req.method == 'OPTIONS':
            return respond({})
        if url.path == '/rest/v1/rpc/check_username':
            return respond('ok')
        if url.path == '/auth/v1/signup':
            data = req.post_data_json
            email = data['email']
            if email not in EMAILS or email in self.users or data['password'] != PASSWORD:
                return respond({}, 400)
            user = {'id': str(uuid.uuid4()), 'aud': 'authenticated', 'role': 'authenticated',
                    'email': email, 'user_metadata': data['data'],
                    'app_metadata': {'provider': 'email', 'providers': ['email']},
                    'identities': [{'id': str(uuid.uuid4()), 'provider': 'email'}]}
            self.users[email] = user
            return respond(self.session(user))
        if url.path == '/auth/v1/token':
            data = req.post_data_json
            user = self.users.get(data.get('email'))
            if not user or data.get('password') != PASSWORD:
                return respond({'error': 'invalid_grant'}, 400)
            return respond(self.session(user))
        if url.path == '/auth/v1/user':
            return respond(user or {}, 200 if user else 401)
        if url.path == '/auth/v1/logout':
            self.sessions.pop(token, None)
            return respond({})
        if url.path == '/rest/v1/profiles' and user:
            name = user['user_metadata']['username']
            profile = {'id': user['id'], 'username': name, 'display_name': name, 'coins': 0}
            return respond(profile if 'object+' in req.headers.get('accept', '') else [profile])
        if url.path == '/rest/v1/journal_notes':
            self.journal_requests += 1
            if not user:
                return respond({'message': 'Sign in'}, 401)
            uid = user['id']
            if req.method == 'POST':
                row = req.post_data_json
                assert row['user_id'] == uid
                self.notes[uid, row['id']] = row
                self.journal_writes += 1
                return respond(None, 201)
            query = parse_qs(url.query)
            assert query.get('user_id') == ['eq.' + uid]
            if req.method == 'GET':
                if self.journal_reads == 'hold' and self.journal_writes and not self.held_confirmation:
                    # Reload will terminate this in-flight confirmation read.
                    self.held_confirmation = True
                    return
                rows = [row for (owner, _), row in self.notes.items() if owner == uid]
                return respond(rows if self.journal_reads == 'visible' else [])
            if req.method == 'DELETE':
                note_id = query['id'][0].removeprefix('eq.')
                self.notes.pop((uid, note_id), None)
                return respond(None)
        if req.method == 'GET' and url.path.startswith('/rest/v1/'):
            return respond([])
        return respond({'message': 'fixture operation unavailable'}, 403)


def verify():
    with exported_site() as origin, sync_playwright() as playwright:
        if os.environ.get('QA_BROWSER') == 'webkit':
            br = playwright.webkit.launch(executable_path=playwright.webkit.executable_path)
        else:
            br = playwright.chromium.launch(executable_path=os.environ.get('QA_CHROMIUM'),
                                           args=['--no-sandbox'])
        context = br.new_context(service_workers='block')
        fixture = LocalAuth(origin)
        context.route('**/*', fixture.route)
        context.route_web_socket('**/*', lambda ws: ws.close())
        context.add_init_script("localStorage.setItem('@nova/dailyGreeting.v1:guest', "
                                "new Date().toLocaleDateString('sv-SE'));")
        # A previous build could have left an unscoped mirror. On every boot,
        # observe access to it and an unrelated, account-scoped coin cache.
        context.add_init_script("""
          if (!sessionStorage.getItem('seededFixture')) {
            localStorage.setItem('@nova/coins:user:former-owner', '194');
            localStorage.setItem('@nova/coins.v1', '73');
            localStorage.setItem('@nova/coins:guest:v4', '37');
            sessionStorage.setItem('seededFixture', '1');
          }
          window.retiredWalletAccess = [];
          const observedKeys = ['@nova/coins.v1', '@nova/coins:user:former-owner'];
          for (const method of ['getItem', 'setItem', 'removeItem']) {
            const original = Storage.prototype[method];
            Storage.prototype[method] = function(key, ...args) {
              if (this === localStorage && observedKeys.includes(key)) {
                window.retiredWalletAccess.push([method, key]);
              }
              return original.call(this, key, ...args);
            };
          }
        """)
        page = context.new_page()
        page.set_default_timeout(10000)
        dismiss_welcome = page.get_by_text('Maybe Later', exact=True)
        page.add_locator_handler(dismiss_welcome, lambda: dismiss_welcome.click())

        def text(label):
            return page.get_by_text(label, exact=True).first

        def visit(path):
            # Signing out can still be replacing the landing route with the tutorial.
            try:
                page.goto(origin + path, wait_until='domcontentloaded')
            except Error as error:
                if 'ERR_ABORTED' not in str(error):
                    raise
                page.goto(origin + path, wait_until='domcontentloaded')

        def authenticate(index, signup):
            visit('/sign-in')
            if signup:
                page.get_by_placeholder('NovaUser').fill('qa' + str(index))
                field = page.get_by_placeholder('you@example.com')
            else:
                text('Log In').click()
                field = page.get_by_label('Login email')
            field.fill(EMAILS[index])
            for password_field in page.get_by_placeholder('••••••••').all():
                password_field.fill(PASSWORD)
            page.get_by_text('Create Account' if signup else 'Log In', exact=True).last.click()
            page.wait_for_function("location.pathname !== '/sign-in'")
            visit('/account')
            text('Sign Out').wait_for()

        def logout():
            visit('/account')
            text('Sign Out').click()
            page.wait_for_function("location.pathname !== '/account'")

        def save_note(title, interrupt=False):
            visit('/journal')
            page.get_by_role('button', name='New note', exact=True).click()
            page.get_by_label('Note title').fill(title)
            page.get_by_label('Note body').fill('Synthetic private note.')
            save = page.get_by_role('button', name='Save note', exact=True)
            if interrupt:
                fixture.journal_reads = 'hold'
                with page.expect_request(lambda r: '/rest/v1/journal_notes?' in r.url and
                                         r.method == 'GET' and fixture.journal_writes == 1):
                    save.click()
                page.reload(wait_until='domcontentloaded')
                text('Saved notes are available on this device. Account sync will retry.').wait_for()
                assert fixture.held_confirmation
                text(title).wait_for()
                fixture.journal_reads = 'visible'
                with page.expect_response(lambda r: '/rest/v1/journal_notes?' in r.url and
                                          r.request.method == 'GET' and r.ok):
                    page.get_by_role('button', name='Sync', exact=True).click()
                text('Saved notes are available on this device. Account sync will retry.').wait_for(state='hidden')
                assert fixture.journal_writes == 1, 'confirmed upload was replayed after reload'
            else:
                save.click()
                text(title).wait_for()
            page.reload()
            text(title).wait_for()

        def check_notes(expected, hidden):
            visit('/journal')
            page.get_by_role('button', name='New note', exact=True).wait_for()
            if expected:
                text(expected).wait_for()
            assert not text(hidden).count()

        a, b, card = 'Isolated note A', 'Isolated note B', 'Isolated flashcard A'
        visit('/sign-in')
        page.get_by_placeholder('NovaUser').wait_for()
        assert page.evaluate('window.retiredWalletAccess') == [], 'Startup accessed a legacy or foreign wallet'
        assert page.evaluate("localStorage.getItem('@nova/coins:guest:v4')") == '37'
        guest_note = 'Guest-only study note'
        save_note(guest_note)
        assert fixture.journal_requests == 0, 'guest Journal contacted the server fixture'
        authenticate(0, True)
        check_notes(None, guest_note)
        save_note(a, interrupt=True)
        visit('/collections')
        page.get_by_placeholder('Front (question/prompt)').fill(card)
        page.get_by_placeholder('Back (answer)').fill('Synthetic answer.')
        text('Add Card').click()
        text(card).wait_for()
        logout()
        check_notes(None, a)
        assert page.evaluate('window.retiredWalletAccess') == [], 'Guest restored a retired wallet'
        # Existing explicit sign-out starts a fresh guest wallet; a stale mirror
        # must not resurrect 73 or transfer the former account's cached 194.
        assert page.evaluate("localStorage.getItem('@nova/coins:guest:v4')") in (None, '0')
        assert page.evaluate("localStorage.getItem('@nova/coins.v1')") == '73'
        assert page.evaluate("localStorage.getItem('@nova/coins:user:former-owner')") == '194'
        authenticate(1, True)
        check_notes(None, a)
        save_note(b)
        logout()
        authenticate(0, False)
        check_notes(a, b)
        visit('/collections')
        text(card).wait_for()
        logout()
        for signed_in in (False, True):
            if signed_in:
                authenticate(1, False)
            visit('/collections')
            text('0 sets • 0 cards').wait_for()
            assert not text(card).count()
        br.close()


if __name__ == '__main__':
    verify()
    print('PASS two fixture registrations, sign-in, guest/account isolation, interrupted Journal read, reload without duplicate upload, and study cards')
