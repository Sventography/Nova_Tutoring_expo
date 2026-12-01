"""Run the account screen through successful deletion against loopback fixtures only."""
import os
import runpy
from pathlib import Path
from urllib.parse import urlsplit
from browser_export import exported_site
from playwright.sync_api import expect, sync_playwright
accounts = runpy.run_path(str(Path(__file__).with_name('test-account-switch-browser.py')))
with exported_site() as site, sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ['QA_CHROMIUM'])
    try:
        ctx = browser.new_context(viewport={'width': 390, 'height':844},service_workers='block')
        fixture = accounts['LocalAuth'](site)
        reauth, erased = [], []
        def request(route):
            req = route.request
            url = urlsplit(req.url)
            if req.method == 'POST' and url.hostname == accounts['STAGING_HOST'] and url.path == '/auth/v1/token':
                reauth.append(req.post_data_json['email'])
            if url.hostname == 'nova-fixture.invalid' and url.path == '/api/account/delete':
                cors = {'Access-Control-Allow-Origin':site,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'POST,OPTIONS'}
                if req.method == 'OPTIONS':
                    return route.fulfill(status=200,headers=cors,json={})
                assert req.method == 'POST' and req.post_data_json == {'confirmation':'DELETE_MY_ACCOUNT'}
                token = req.headers['authorization'].removeprefix('Bearer ')
                owner = fixture.sessions[token]
                assert reauth == [owner['email']]
                erased.append(owner['id'])
                fixture.users.pop(owner['email'])
                for t in [t for t,u in fixture.sessions.items() if u['id'] == owner['id']]:
                    fixture.sessions.pop(t)
                return route.fulfill(status=200,headers=cors,json={'ok':True,'deleted':True})
            return fixture.route(route)
        ctx.route('**/*', request)
        ctx.route_web_socket('**/*',lambda ws:ws.close())
        ctx.add_init_script("localStorage.setItem('@nova/dailyGreeting.v1:guest', new Date().toLocaleDateString('sv-SE'))")
        page=ctx.new_page()
        page.set_default_timeout(22000)
        label=lambda n:page.get_by_text(n,exact=True).last
        page.goto(site+'/register',wait_until='domcontentloaded')
        nickname = page.get_by_label('Username', exact=True)
        expect(nickname).to_have_attribute('placeholder', 'Username or nickname')
        page.get_by_placeholder('Email', exact=True).fill(accounts['EMAILS'][0])
        page.get_by_placeholder('Password', exact=True).fill(accounts['PASSWORD'])
        label('Create Account').click()
        expect(label('Use a nickname for your Nova profile.')).to_be_visible()
        assert fixture.users == {}
        page.get_by_role('button', name='OK', exact=True).click()
        nickname.fill('qadelete')
        with page.expect_response(lambda r: '/auth/v1/signup' in r.url and r.ok):
            label('Create Account').click()
        expect(label('Your Nova Tutoring account is ready.')).to_be_visible()
        user=fixture.users[accounts['EMAILS'][0]]
        assert user['user_metadata'] == {'username': 'qadelete'}
        # Keep the unrelated daily greeting from competing with the deletion modal.
        page.evaluate("(owner) => localStorage.setItem('@nova/dailyGreeting.v1:' + owner, new Date().toLocaleDateString('sv-SE'))", user['id'])
        page.goto(site+'/account',wait_until='domcontentloaded')
        expect(label('Sign Out')).to_be_visible()
        prefixes = ['@nova/quizHistory.v1:', '@nova/merchStartUntil.v1:',
                    '@nova/ask/pending-withdrawal/', '@nova/companion.active/',
                    '@nova/active-companion/', '@nova/companion.friendship.v1/',
                    '@nova/companion.friendship.daily.v1/']
        page.evaluate("""([prefixes, owner]) => {
            for (const prefix of prefixes) {
                localStorage.setItem(prefix + owner, 'deleted-owner-bytes');
                localStorage.setItem(prefix + 'other-fixture-account', 'other-owner-bytes');
                localStorage.setItem(prefix + 'guest', 'guest-bytes');
            }
        }""", [prefixes, user['id']])
        peer = ctx.new_page()
        later = peer.get_by_text('Maybe Later', exact=True)
        peer.add_locator_handler(later, lambda: later.click())
        peer.goto(site+'/discover', wait_until='domcontentloaded')
        save = peer.get_by_role('button', name='Save to my discoveries', exact=True)
        owner_journey = '@nova/discover/journey.v1/account/' + user['id']
        expect(save).to_be_enabled()
        save.press('Enter')
        peer.wait_for_function("key => JSON.parse(localStorage.getItem(key))?.saved.length === 1", arg=owner_journey)

        label('Delete My Account Permanently').click()
        page.get_by_placeholder('Enter current password').fill(accounts['PASSWORD'])
        label('Delete Forever').click()
        page.wait_for_function("location.pathname !== '/account'")
        page.reload(wait_until='domcontentloaded')
        assert erased == [user['id']] and not fixture.users
        for prefix in prefixes:
            values = page.evaluate("""([prefix, owner]) => [owner, 'other-fixture-account', 'guest']
                .map(id => localStorage.getItem(prefix + id))""", [prefix, user['id']])
            assert values == [None, 'other-owner-bytes', 'guest-bytes'], (prefix, values)
        assert page.evaluate("localStorage.getItem('nova.supabase.auth.v3')") is None
        # Keep the second tab mounted throughout deletion. Its next save must
        # belong to the guest rather than recreating the former owner's record.
        expect(save).to_be_enabled()
        save.press('Enter')
        peer.wait_for_function("() => JSON.parse(localStorage.getItem('@nova/discover/journey.v1/guest'))?.saved.length === 1")
        assert peer.evaluate("key => localStorage.getItem(key)", owner_journey) is None
        print('PASS nickname-only registration, one reauthenticated deletion, guest reload, owner history, commerce, companion and withdrawal data erased, other-owner and guest data preserved, open Discover tab saves only as guest.')
    finally:
        browser.close()
