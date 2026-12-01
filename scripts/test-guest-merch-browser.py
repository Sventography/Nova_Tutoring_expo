"""Tap a real physical catalog item on an isolated preview. All external traffic is blocked."""
import os
from urllib.parse import urlsplit
from browser_export import exported_site

from playwright.sync_api import expect, sync_playwright
with exported_site() as site, sync_playwright() as automation:
    browser = automation.chromium.launch(executable_path=os.environ['QA_CHROMIUM'], args=['--no-sandbox'])
    try:
        ctx = browser.new_context(viewport={'width':390,'height':844},service_workers='block')
        ctx.add_init_script("localStorage.setItem('@nova/dailyGreeting.v1:guest', new Date().toLocaleDateString('sv-SE'))")
        external_routes = []
        def allow_local(route):
            if route.request.url.startswith(site + '/') and route.request.method in ('GET', 'HEAD'):
                return route.continue_()
            external_routes.append((route.request.method,urlsplit(route.request.url).path))
            return route.abort()
        ctx.route('**/*', allow_local)
        ctx.route_web_socket('**/*', lambda ws: ws.close())
        page = ctx.new_page()
        page.set_default_timeout(25000)
        label = lambda name: page.get_by_text(name,exact=True).first
        page.add_locator_handler(label('Maybe Later'),lambda: label('Maybe Later').click())
        page.goto(site + '/shop', wait_until='domcontentloaded')
        expect(label('Nova Plushie (Pajamas)')).to_be_visible()
        label('$60').click()
        expect(page.get_by_role('alert')).to_contain_text('Purchases unavailable in this preview')
        assert not page.get_by_text('Shipping details',exact=True).count()
        assert not any('/checkout' in path or '/api/merch' in path or 'coin-order' in path or path=='/api/order' for _,path in external_routes)
        page.get_by_role('button',name='OK',exact=True).click()
        expect(label('Nova Plushie (Pajamas)')).to_be_visible()
        print('PASS guest tapped a $60 physical plushie, saw the preview purchase gate, dismissed it and stayed in Shop. No shipping form or order/checkout request.')
    finally:
        browser.close()
