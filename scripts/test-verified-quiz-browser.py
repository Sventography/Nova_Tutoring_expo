"""Actual exported quiz screen with disposable non-anonymous auth/API fixtures.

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


def check(browser, origin, *, lost_response=False, lost_request=False):
    # The isolated preview document allows connections only to its Supabase host.
    # The quiz fixture is a different host, so the test browser must not enforce that policy.
    context = browser.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', bypass_csp=True)
    fixture = auth['LocalAuth'](origin)
    user = fixture.add_user('quest@example.invalid', 'QuestTester')
    session = fixture.session(user)
    balance = 100
    answered = False
    lose_reply = lost_response
    drop_request = lost_request
    calls = []
    forbidden = []
    attempt = '33333333-3333-4333-8333-333333333333'
    question = '44444444-4444-4444-8444-444444444444'
    topic = 'abstract-algebra-intro'
    complete = {'status': 'complete', 'attempt_id': attempt, 'total': 20, 'correct_count': 20, 'island_quiz_xp': 90}

    def route(r):
        nonlocal balance, answered, lose_reply, drop_request
        req = r.request
        url = urlsplit(req.url)
        if req.url.startswith(origin + '/') and req.method in ('GET', 'HEAD'):
            return r.continue_()
        headers = {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': '*',
                   'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'}

        def reply(data):
            return r.fulfill(status=200, content_type='application/json', headers=headers, body=json.dumps(data))

        if url.path.startswith('/api/wallet/quiz/'):
            if req.method == 'OPTIONS':
                return reply({})
            assert fixture.sessions.get(req.headers.get('authorization', '').removeprefix('Bearer ')) == user
            body = req.post_data_json
            calls.append((url.path, body))
            if url.path.endswith('/answer'):
                assert set(body) == {'attempt_id', 'question_id', 'choice'}, body
                assert body == {'attempt_id': attempt, 'question_id': question, 'choice': 2}, body
                if drop_request:
                    # Nothing reached the server. The saved choice must be
                    # acknowledged and celebrated once on the next attempt.
                    drop_request = False
                    return r.abort()
                fresh = not answered
                bonus = 50 if fresh and lost_request else 0
                if fresh:
                    answered = True
                    balance += 5 + bonus
                if lose_reply:
                    lose_reply = False
                    return r.abort()
                return reply({'status': 'answered' if fresh else 'duplicate', 'correct': True,
                              'coins_awarded': 5 if fresh else 0, 'perfect_bonus': bonus,
                              'balance': balance, 'next': complete})
            if answered:
                return reply(complete)
            return reply({'status': 'question', 'attempt_id': attempt, 'topic_id': topic, 'question_id': question,
                          'step': 20, 'total': 20, 'correct_count': 19, 'prompt': 'Group definition',
                          'choices': ['A different relationship', 'Set with associative *, identity, inverses', 'None', 'The opposite']})
        if url.path == '/api/wallet/offer':
            return reply({'status': 'none'})
        if url.path == '/api/wallet/daily-quests':
            return reply({'status': 'status', 'dateKey': '2026-12-02', 'coins_awarded': 0, 'balance': balance,
                          'quests': [{'id': 'complete_quiz', 'target': 1, 'rewardCoins': 20, 'progress': int(answered), 'claimed': False},
                                     {'id': 'quiz_correct_10', 'target': 10, 'rewardCoins': 25, 'progress': 10, 'claimed': False},
                                     {'id': 'quiz_score_80', 'target': 1, 'rewardCoins': 20, 'progress': int(answered), 'claimed': False}],
                          'bonusClaimed': False, 'bonusRewardCoins': 40})
        if url.hostname == auth['STAGING_HOST']:
            if url.path == '/rest/v1/profiles':
                profile = {'id': user['id'], 'username': 'QuestTester', 'coins': balance, 'island_xp': 50 if answered else 148, 'island_level': 2 if answered else 1}
                return reply(profile if 'object+' in req.headers.get('accept', '') else [profile])
            return fixture.route(r)
        forbidden.append(req.url)
        return r.abort()

    try:
        context.route('**/*', route)
        context.route_web_socket('**/*', lambda ws: ws.close())
        context.add_init_script('localStorage.setItem("nova.supabase.auth.v3", ' + json.dumps(json.dumps(session)) + ');')
        context.add_init_script('localStorage.setItem(' + json.dumps('@nova/islandGuide.v2:' + user['id']) + ', "seen");')
        context.add_init_script('localStorage.setItem(' + json.dumps('@nova/dailyGreeting.v1:' + user['id']) + ', new Date().toLocaleDateString("sv-SE"));')
        page = context.new_page()
        page.set_default_timeout(15000)
        later = page.get_by_text('Maybe Later', exact=True)
        page.add_locator_handler(later, lambda: later.click())
        page.goto(origin + '/quiz/abstract-algebra-intro?id=abstract-algebra-intro&title=Abstract%20Algebra')
        expect(page.get_by_text('Group definition', exact=True)).to_be_visible()
        page.get_by_text('Set with associative *, identity, inverses', exact=True).click()
        amount = page.get_by_text('+5', exact=True)
        if lost_request:
            expect(page.get_by_text('Retry saved quiz', exact=True)).to_be_visible()
            assert not answered and balance == 100
            page.get_by_text('Retry saved quiz', exact=True).click()
            recovered = page.get_by_text('+55', exact=True)
            expect(recovered).to_be_visible()
            expect(page.get_by_text('155', exact=True).last).to_be_visible()
            page.get_by_text('Continue', exact=True).last.click()
            expect(recovered).to_have_count(0)
            page.reload()
            expect(page.get_by_text('Island XP gained: +90', exact=True)).to_be_visible()
            expect(recovered).to_have_count(0)
            replies = [body for path, body in calls if path.endswith('/answer')]
            assert len(replies) == 2 and replies[0] == replies[1], replies
            assert answered and balance == 155
            print('PASS lost request, retry first accepted +5 and +50 perfect bonus, no replay')
            return
        if not lost_response:
            expect(amount).to_be_visible()
            expect(page.get_by_text('105', exact=True).last).to_be_visible()
            page.get_by_text('Continue', exact=True).last.click()
            expect(amount).to_have_count(0)
            assert balance == 105 and answered
            assert len([p for p, _ in calls if p.endswith('/answer')]) == 1
            print('PASS fresh verified answer +5, balance 105, dismissed once')
            return
        expect(page.get_by_text('Retry saved quiz', exact=True)).to_be_visible()
        expect(amount).to_have_count(0)
        assert balance == 105 and answered
        page.reload()
        expect(page.get_by_text('Quiz complete!', exact=False).first).to_be_visible()
        expect(page.get_by_text('Island XP gained: +90', exact=True)).to_be_visible()
        expect(amount).to_have_count(0)
        assert balance == 105
        page.goto(origin + '/island')
        expect(page.get_by_text('50 / 200 XP', exact=True)).to_be_visible()
        page.reload()
        expect(page.get_by_text('50 / 200 XP', exact=True)).to_be_visible()
        replies = [body for path, body in calls if path.endswith('/answer')]
        assert len(replies) == 2 and replies[0] == replies[1], replies
        print('PASS actual signed-in quiz screen: 100 -> 105, lost response, checkpoint replay after reopening, completed score and no duplicate credit')
    finally:
        context.close()


if __name__ == '__main__':
    with exported_site() as origin, sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ['QA_CHROMIUM'], args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'])
        try:
            check(browser, origin)
            check(browser, origin, lost_request=True)
            check(browser, origin, lost_response=True)
        finally:
            browser.close()
