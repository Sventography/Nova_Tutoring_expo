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
        page.goto(site+'/sign-in',wait_until='domcontentloaded')
        page.get_by_placeholder('NovaUser').fill('qadelete')
        page.get_by_placeholder('you@example.com').fill(accounts['EMAILS'][0])
        for field in page.get_by_placeholder('••••••••').all():
            field.fill(accounts['PASSWORD'])
        label('Create Account').click()
        page.wait_for_function("location.pathname !== '/sign-in'")
        user=fixture.users[accounts['EMAILS'][0]]
        # Keep the unrelated daily greeting from competing with the deletion modal.
        page.evaluate("(owner) => localStorage.setItem('@nova/dailyGreeting.v1:' + owner, new Date().toLocaleDateString('sv-SE'))", user['id'])
        page.goto(site+'/account',wait_until='domcontentloaded')
        expect(label('Sign Out')).to_be_visible()
        data_key='@nova/quizHistory.v1:'+user['id']
        timer='@nova/merchStartUntil.v1:'+user['id']
        page.evaluate("""([history, timer]) => {
            localStorage.setItem(history, '[{"title":"Deleted fixture"}]');
            localStorage.setItem(timer, '9999999999999');
            localStorage.setItem('@nova/quizHistory.v1:other-fixture-account','other-owner-bytes');
            localStorage.setItem('@nova/quizHistory.v1:guest','guest-bytes');
        }""",[data_key,timer])
        label('Delete My Account Permanently').click()
        page.get_by_placeholder('Enter current password').fill(accounts['PASSWORD'])
        label('Delete Forever').click()
        page.wait_for_function("location.pathname !== '/account'")
        page.reload(wait_until='domcontentloaded')
        assert erased == [user['id']] and not fixture.users
        assert page.evaluate('([k,t])=>[localStorage.getItem(k),localStorage.getItem(t)]',[data_key,timer]) == [None,None]
        assert page.evaluate("localStorage.getItem('@nova/quizHistory.v1:other-fixture-account')")=='other-owner-bytes'
        assert page.evaluate("localStorage.getItem('@nova/quizHistory.v1:guest')")=='guest-bytes'
        assert page.evaluate("localStorage.getItem('nova.supabase.auth.v3')") is None
        print('PASS actual Account screen: create synthetic account, reauthenticate, perform one confirmed deletion, return/reload as guest, remove owner history/merch timer/session, preserve guest and second-owner bytes.')
    finally:
        browser.close()
