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
        self.journal_cursors = {}
        self.journal_replays = 0
        self.journal_conflicts = 0
        self.sibling_note = None
        self.lose_next_write_reply = False
        self.held_save = None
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
        if url.path == '/rest/v1/rpc/nova_apply_journal_mutation':
            self.journal_requests += 1
            if not user:
                return respond({'message': 'Sign in'}, 401)
            change = req.post_data_json
            uid = user['id']
            assert req.method == 'POST' and change['p_owner'] == uid
            device = (uid, change['p_client'])
            sequence = change['p_sequence']
            mutation = change['p_mutation']
            assert uuid.UUID(mutation).version == 4
            key = (uid, change['p_id'])
            op = change['p_op']
            if self.sibling_note is not None and op == 'save':
                # A copy of the same installation already occupied this sequence.
                self.journal_cursors[device] = (sequence, str(uuid.uuid4()))
                self.notes[key] = {**change['p_note'], **self.sibling_note, 'id': key[1], 'user_id': uid}
                self.sibling_note = None
            last, nonce = self.journal_cursors.get(device, (0, None))
            if op == 'confirm':
                assert change['p_note'] is None and sequence <= last
                return respond({'status': 'replayed', 'present': key in self.notes})
            if sequence <= last:
                if sequence != last or mutation != nonce:
                    self.journal_conflicts += 1
                    return respond({'status': 'conflict', 'present': key in self.notes})
                self.journal_replays += 1
                return respond({'status': 'replayed', 'present': key in self.notes})
            if op == 'save':
                self.notes[key] = {**change['p_note'], 'id': key[1], 'user_id': uid}
            else:
                assert op == 'delete' and change['p_note'] is None
                self.notes.pop(key, None)
            self.journal_cursors[device] = (sequence, mutation)
            self.journal_writes += 1
            if self.lose_next_write_reply:
                self.lose_next_write_reply = False
                self.held_save = key
                return  # Server committed. The browser will close before receiving its reply.
            return respond({'status': 'applied', 'present': key in self.notes})
        if url.path == '/rest/v1/journal_notes':
            self.journal_requests += 1
            if not user:
                return respond({'message': 'Sign in'}, 401)
            uid = user['id']
            query = parse_qs(url.query)
            assert query.get('user_id') == ['eq.' + uid]
            if req.method == 'GET':
                if self.journal_reads == 'hold' and self.journal_writes and not self.held_confirmation:
                    # Reload will terminate this in-flight confirmation read.
                    self.held_confirmation = True
                    return
                rows = [row for (owner, _), row in self.notes.items() if owner == uid]
                if 'id' in query:
                    target = query['id'][0].removeprefix('eq.')
                    rows = [row for row in rows if row['id'] == target]
                    if 'object+' in req.headers.get('accept', ''):
                        return respond(rows[0] if rows else None)
                return respond(rows if self.journal_reads == 'visible' else [])
            return respond({'message': 'Journal writes must carry replay receipts'}, 405)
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

        def check_discover(index, open_lesson):
            uid = fixture.users[EMAILS[index]]['id']
            key = '@nova/discover/streak.v1/account/' + uid
            visit('/discover')
            text('100 discoveries found').wait_for()
            if open_lesson:
                text('Start a streak').wait_for()
                observed = []
                def observe(req):
                    url = urlsplit(req.url)
                    if url.hostname != urlsplit(origin).hostname:
                        observed.append((req.method, url.path, req.post_data or ''))
                page.on('request', observe)
                try:
                    # Snapshot only after auth/profile startup. These two lesson opens are local.
                    wallet = '''() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('@nova/coins')))'''
                    original = page.evaluate(wallet)
                    for _ in range(2):
                        text('Surprise me').click()
                        text('1-day streak').wait_for()
                    page.wait_for_function('(key) => JSON.parse(localStorage.getItem(key) || "null")?.length === 2',
                                           arg='@nova/discover/opened.v1/account/' + uid)
                    assert page.evaluate(wallet) == original
                    assert not [path for method, path, body in observed if
                                any(word in path for word in ('discovery', 'lesson', 'reward', 'wallet')) or
                                (method in ('POST', 'PATCH', 'PUT') and '"coins"' in body)], observed
                finally:
                    page.remove_listener('request', observe)
            else:
                text('1-day streak').wait_for()
            assert page.evaluate('(key) => JSON.parse(localStorage.getItem(key)).count', arg=key) == 1

        def logout():
            visit('/account')
            text('Sign Out').click()
            page.wait_for_function("location.pathname !== '/account'")

        def save_note(title, interrupt=False, peer_action=None):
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
            elif peer_action:
                before = fixture.journal_writes
                before_replays = fixture.journal_replays
                fixture.held_save = None
                fixture.lose_next_write_reply = True
                save.click()
                deadline = time.monotonic() + 10
                while fixture.held_save is None:
                    assert time.monotonic() < deadline, 'server did not receive the Journal mutation'
                    page.wait_for_timeout(20)  # Process network events until the fixture has committed.
                assert fixture.journal_writes == before + 1
                # The other device writes to the same account after the lost response.
                updated_body = 'Replacement from the second device'
                if peer_action == 'edit':
                    fixture.notes[fixture.held_save]['body'] = updated_body
                else:
                    assert peer_action == 'delete'
                    del fixture.notes[fixture.held_save]
                page.reload(wait_until='domcontentloaded')
                page.wait_for_function("""owner => {
                  const data = localStorage.getItem('@nova/journal/v1/user/' + owner);
                  return data && JSON.parse(data).pending.length === 0;
                }""", arg=fixture.held_save[0])
                assert fixture.journal_writes == before + 1
                assert fixture.journal_replays == before_replays + 1
                if peer_action == 'delete':
                    assert fixture.held_save not in fixture.notes
                    text(title).wait_for(state='hidden')
                    return
                text(updated_body).wait_for()
            else:
                save.click()
                text(title).wait_for()
            page.reload()
            text(title).wait_for()

        def resolve_restored_copy():
            visit('/journal')
            page.get_by_role('button', name='New note', exact=True).click()
            title, sibling_title = 'Restored private draft', 'Version saved by another installation'
            body, sibling_body = 'Retain my original wording.', 'Keep this separately edited text.'
            page.get_by_label('Note title').fill(title)
            page.get_by_label('Note body').fill(body)
            before = fixture.journal_writes
            fixture.sibling_note = {'title': sibling_title, 'body': sibling_body}
            page.get_by_role('button', name='Save note', exact=True).click()
            review = text('Local changes to review')
            review.wait_for()
            assert fixture.journal_conflicts == 1 and fixture.journal_writes == before
            page.reload(wait_until='domcontentloaded')
            review.wait_for()
            text(sibling_body).wait_for()
            page.get_by_role('button', name='Save as a separate note', exact=True).click()
            review.wait_for(state='hidden')
            text(body).wait_for()
            page.reload(wait_until='domcontentloaded')
            text(sibling_body).wait_for()
            text(body).wait_for()
            assert fixture.journal_writes == before + 1
            account_id = fixture.users[EMAILS[1]]['id']
            matching = [row for (owner, _), row in fixture.notes.items()
                        if owner == account_id and row['body'] in (body, sibling_body)]
            assert len({row['id'] for row in matching}) == 2
            assert sorted(row['body'] for row in matching) == sorted([body, sibling_body])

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
        check_discover(0, True)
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
        check_discover(1, True)
        check_notes(None, a)
        save_note(b, peer_action='edit')
        save_note('Removed on another device', peer_action='delete')
        resolve_restored_copy()
        logout()
        authenticate(0, False)
        check_discover(0, False)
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
    print('PASS two registrations, guest/account isolation, interrupted confirmation, lost replies across peer edits and deletes, restored draft copied separately, and private study cards')
