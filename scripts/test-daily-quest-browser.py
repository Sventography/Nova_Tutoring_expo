"""Actual exported quest screen with disposable non-anonymous auth/API fixtures.

No external requests escape the interceptor. PostgreSQL authority/concurrency is
verified separately by test-daily-quest-concurrent-postgres.py.
"""
import json
import os
import runpy
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from browser_export import exported_site

auth = runpy.run_path(str(Path(__file__).with_name('test-account-switch-browser.py')))


def check(browser, origin):
    # The isolated preview document allows connections only to its Supabase host.
    # The wallet fixture is a different host, so the test browser must not enforce that policy.
    context = browser.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', bypass_csp=True)
    fixture = auth['LocalAuth'](origin)
    user = fixture.add_user('quest@example.invalid', 'QuestTester')
    session = fixture.session(user)
    balance = 37
    claimed = False
    lose_reply = True
    calls = []
    forbidden = []

    def route(r):
        nonlocal balance, claimed, lose_reply
        req = r.request
        url = urlsplit(req.url)
        if req.url.startswith(origin + '/') and req.method in ('GET', 'HEAD'):
            return r.continue_()
        headers = {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': '*',
                   'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'}

        def reply(data):
            return r.fulfill(status=200, content_type='application/json', headers=headers, body=json.dumps(data))

        if url.path == '/api/wallet/offer':
            return reply({'status': 'none'})
        if url.path == '/api/wallet/daily-quests':
            if req.method == 'OPTIONS':
                return reply({})
            assert fixture.sessions.get(req.headers.get('authorization', '').removeprefix('Bearer ')) == user
            body = req.post_data_json
            calls.append(body)
            assert set(body) <= {'claim'}, body
            status, awarded = 'status', 0
            if body.get('claim') == 'complete_quiz':
                if not claimed:
                    claimed, balance, awarded, status = True, balance + 20, 20, 'applied'
                else:
                    status = 'duplicate'
                if lose_reply:
                    lose_reply = False
                    return r.abort()  # The server committed; the client lost its reply.
            day = '2026-12-02'
            return reply({'status': status, 'dateKey': day, 'coins_awarded': awarded, 'balance': balance,
                          'quests': [
                              {'id': 'complete_quiz', 'target': 2, 'rewardCoins': 20, 'progress': 2, 'claimed': claimed},
                              {'id': 'quiz_correct_10', 'target': 15, 'rewardCoins': 30, 'progress': 0, 'claimed': False},
                              {'id': 'quiz_score_80', 'target': 1, 'rewardCoins': 20, 'progress': 0, 'claimed': False}],
                          'bonusClaimed': False, 'bonusRewardCoins': 40})
        if url.hostname == auth['STAGING_HOST']:
            if url.path == '/rest/v1/profiles':
                profile = {'id': user['id'], 'username': 'QuestTester', 'coins': balance}
                return reply(profile if 'object+' in req.headers.get('accept', '') else [profile])
            return fixture.route(r)
        forbidden.append(req.url)
        return r.abort()

    try:
        context.route('**/*', route)
        context.route_web_socket('**/*', lambda ws: ws.close())
        context.add_init_script('localStorage.setItem("nova.supabase.auth.v3", ' + json.dumps(json.dumps(session)) + ');')
        page = context.new_page()
        page.set_default_timeout(15000)
        later = page.get_by_text('Maybe Later', exact=True)
        page.add_locator_handler(later, lambda: later.click())
        page.goto(origin + '/daily-quests')
        claim = page.get_by_text('Claim', exact=True).first
        expect(claim).to_be_visible()
        claim.click()
        page.wait_for_function('document.body.innerText.includes("could not") || document.body.innerText.includes("Could not")')
        assert balance == 57 and claimed
        # Reopening reads the authoritative receipt; no local mutation pays again.
        page.reload()
        expect(page.get_by_text('CLAIMED', exact=True).first).to_be_visible()
        assert balance == 57
        assert len([c for c in calls if c.get('claim')]) == 1, calls
        assert not forbidden, forbidden
        print('PASS actual 390px quest screen: signed-in 37 -> 57, lost response, reopen shows Claimed; no duplicate credit or external traffic')
    finally:
        context.close()


if __name__ == '__main__':
    with exported_site() as origin, sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ['QA_CHROMIUM'], args=['--no-sandbox'])
        try:
            check(browser, origin)
        finally:
            browser.close()
