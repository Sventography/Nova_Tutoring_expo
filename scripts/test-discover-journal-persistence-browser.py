"""Exercise a Discover lesson copy and an Adventure in one account across cold restarts.

Uses the exported app, synthetic authentication and a disposable PostgreSQL database.
Requires the same QA_EXPORT, QA_CHROMIUM and QA_PG_BIN as test-journal-browser-postgres.py.
"""
from pathlib import Path
import runpy
import tempfile
from urllib.parse import urlsplit

import psycopg
from playwright.sync_api import expect, sync_playwright
from browser_export import exported_site

journal = runpy.run_path(str(Path(__file__).with_name('test-journal-browser-postgres.py')))
adventure = runpy.run_path(str(Path(__file__).with_name('test-adventure-save-browser.py')))


def check():
    with (
        journal['postgres']() as params,
        psycopg.connect(**params, autocommit=True) as db,
        exported_site() as origin,
        tempfile.TemporaryDirectory(prefix='nova-lesson-copy-') as profile,
        sync_playwright() as pw,
    ):
        service = journal['JournalAdapter'](origin, params)
        owner = journal['OWNER']
        session = service.session({
            'id': owner, 'email': 'learner@example.invalid', 'role': 'authenticated',
            'aud': 'authenticated', 'user_metadata': {'username': 'StudyFixture'},
            'app_metadata': {'provider': 'email', 'providers': ['email']},
        })
        wallet = """() => Object.fromEntries(Object.entries(localStorage)
            .filter(([key]) => key.startsWith('@nova/coins')))"""
        reward_requests = []

        def observe(request):
            path = urlsplit(request.url).path
            if (path.startswith('/rest/') and
                    ('reward' in path or 'wallet' in path or
                     (request.method in ('POST', 'PATCH', 'PUT') and '"coins"' in (request.post_data or '')))):
                reward_requests.append(path)

        def open_session():
            return journal['open_journal'](pw.chromium, profile, service, session)

        def pending(page, count):
            page.wait_for_function("([k,n]) => JSON.parse(localStorage.getItem(k))?.pending.length === n",
                                   arg=[journal['KEY'], count])

        def rows():
            return db.execute('select id,title from journal_notes where user_id=%s', (owner,)).fetchall()

        with open_session() as page:
            page.context.on('request', observe)
            page.goto(origin + '/discover')
            expect(page.get_by_text('100 discoveries found', exact=True)).to_be_visible()
            before = page.evaluate(wallet)
            page.get_by_text('Surprise me', exact=True).click()
            page.get_by_role('button', name='Save to my discoveries', exact=True).click()
            page.get_by_role('button', name='Save to Journal', exact=True).click()
            expect(page.get_by_text('Saved on this device. Journal sync will retry.', exact=True)).to_be_visible()
            pending(page, 1)
            page.get_by_role('button', name='Close lesson and return to Discover', exact=True).click()
            expect(page.get_by_text('1-day streak', exact=True)).to_be_visible()
            panel = adventure['open_adventure'](page)
            adventure['finish_adventure'](panel)
            expect(panel.get_by_text('Saved to your learning journey.', exact=True)).to_be_visible()
            assert rows() == [] and page.evaluate(wallet) == before

        service.mode = 'visible'
        with open_session() as page:
            page.context.on('request', observe)
            pending(page, 0)
            [(note_id, title)] = rows()
            expect(page.get_by_text(title, exact=True).first).to_be_visible()
            page.goto(origin + '/discover')
            expect(page.get_by_text('1 saved discoveries · 1 adventures explored', exact=True)).to_be_visible()
            expect(page.get_by_text('1-day streak', exact=True)).to_be_visible()
            expect(page.get_by_text('100 discoveries found', exact=True)).to_be_visible()
            page.goto(origin + '/journal')
            page.once('dialog', lambda dialog: dialog.accept())
            page.get_by_role('button', name='Delete', exact=True).click()
            expect(page.get_by_text('Your notes will appear here.', exact=True)).to_be_visible()
            pending(page, 0)
            assert rows() == [] and page.evaluate(wallet) == before

        with open_session() as page:
            page.context.on('request', observe)
            expect(page.get_by_text('Your notes will appear here.', exact=True)).to_be_visible()
            page.goto(origin + '/discover')
            expect(page.get_by_text('1 saved discoveries · 1 adventures explored', exact=True)).to_be_visible()
            assert page.evaluate(wallet) == before
        writes = db.execute('select operation from fixture.writes where owner=%s and note_id=%s order by operation',
                            (owner, note_id)).fetchall()
        assert writes == [('DELETE',), ('INSERT',)], writes
        assert reward_requests == [], reward_requests
        print('PASS offline lesson copy and Adventure across three browser processes, one Journal insert, '
              'one intentional delete, retained saved lesson and streak, unchanged wallet and zero reward requests')


if __name__ == '__main__':
    check()
