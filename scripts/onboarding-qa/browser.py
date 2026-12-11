"""Render real entry screens with local providers; no app build or live account.
Text scaling multiplies RN Text/TextInput metrics, not native Dynamic Type.
"""
import json, os, re
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright

out = Path(os.environ['QA_ENTRY_EVIDENCE'])
out.mkdir(parents=True, exist_ok=True)
class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=os.environ['QA_ENTRY_RENDER']))
Thread(target=server.serve_forever, daemon=True).start()
results = []

def in_view(locator, height=568, min_height=None):
    box = locator.bounding_box()
    assert box and box['x'] >= -1 and box['x'] + box['width'] <= 321 and box['y'] >= -1 and box['y'] + box['height'] <= height + 1, (locator, box)
    if min_height: assert box['height'] >= min_height, box
    return box

def contrast(locator, background):
    rgb = locator.evaluate('(e)=>getComputedStyle(e).color')
    fg = [int(x)/255 for x in re.findall(r'[\d.]+', rgb)[:3]]
    bg = [int(background[i:i+2], 16)/255 for i in (1, 3, 5)]
    def lum(c):
        return sum(w*(v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4) for w,v in zip([.2126,.7152,.0722],c))
    a,b = sorted([lum(fg),lum(bg)])
    assert (b+.05)/(a+.05) >= 4.5, (rgb,background)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('QA_CHROMIUM','/tmp/chromium'), args=['--no-sandbox','--disable-dev-shm-usage','--single-process','--no-zygote','--disable-gpu'])
        context = browser.new_context(viewport={'width':320,'height':568}, device_scale_factor=1)
        for revision in ['after','before']:
            for scale in [1,2]:
                for screen in ['tutorial','signin']:
                    page = context.new_page()
                    errors, remote = [], []
                    page.on('pageerror', lambda e: errors.append(str(e)))
                    page.on('request', lambda r: remote.append(r.url) if not r.url.startswith(('http://127.0.0.1:','data:')) else None)
                    page.goto(f'http://127.0.0.1:{server.server_port}/{revision}/?screen={screen}&scale={scale}')
                    if screen == 'tutorial':
                        page.get_by_text('Welcome to Nova',exact=True).wait_for()
                        if revision == 'after' or scale == 1:
                            page.wait_for_function('Array.from(document.images).some(i=>i.complete && i.naturalWidth>0)')
                    else: page.get_by_role('tab',name='Log In',exact=True).wait_for()
                    page.wait_for_timeout(200)
                    page.screenshot(path=str(out/f'{revision}-{screen}-{scale}x.png'))
                    assert not errors, errors
                    assert not remote, remote
                    if revision == 'after':
                        assert page.evaluate('document.documentElement.scrollWidth<=320'), 'Horizontal overflow'
                        if screen == 'tutorial':
                            contrast(page.get_by_role('button',name='Skip tour').get_by_text('Skip',exact=True),'#000000')
                            contrast(page.get_by_role('button',name='Next',exact=True).get_by_text('Next',exact=True),'#00e5ff')
                            keys = ['welcome','login','tabs','ask','earn','usecoins','shipping','lunis']
                            for i,key in enumerate(keys):
                                page.get_by_text(f'Step {i+1} of 8',exact=True).wait_for()
                                page.wait_for_function('(id)=>{const e=document.querySelector(`[data-testid="${id}"]`);return e && Math.abs(e.getBoundingClientRect().x)<1;}',arg='tutorial-page-'+key)
                                primary = page.get_by_role('button',name='Finish tour' if i==7 else 'Next',exact=True)
                                footer = in_view(primary,min_height=48)
                                in_view(page.get_by_role('button',name='Skip tour'),min_height=48)
                                if i: in_view(page.get_by_role('button',name='Previous step'),min_height=48)
                                if scale == 2:
                                    slide = page.get_by_test_id('tutorial-page-'+key)
                                    body = in_view(slide.get_by_test_id('tutorial-copy'))
                                    title = in_view(slide.get_by_role('heading'))
                                    slide_box = slide.bounding_box()
                                    footer_top = page.get_by_test_id('tutorial-actions').bounding_box()['y']
                                    assert body['y']+body['height'] <= min(slide_box['y']+slide_box['height'],footer_top)+1, (key,body,slide_box,footer_top)
                                    assert slide.get_by_test_id('tutorial-copy').evaluate('''(e)=>{const b=e.getBoundingClientRect();for(let p=e.parentElement;p;p=p.parentElement){const s=getComputedStyle(p);if(/hidden|auto|scroll/.test(s.overflowY)){const r=p.getBoundingClientRect();if(b.top<r.top-1||b.bottom>r.bottom+1)return false;}}return true;}'''), 'Copy clipped by scroll ancestor: '+key
                                    assert title['y'] >= slide_box['y']-1, (key,title,slide_box)
                                    page.screenshot(path=str(out/f'after-tutorial-step-{i+1}-large.png'))
                                    illustration = slide.get_by_test_id('tutorial-illustration-'+key)
                                    assert illustration.count() == 1, 'Original tutorial artwork missing: '+key
                                    illustration.scroll_into_view_if_needed()
                                    in_view(illustration)
                                    page.screenshot(path=str(out/f'after-tutorial-step-{i+1}-artwork-large.png'))
                                    slide.evaluate('(e)=>{e.scrollTop=0;}')
                                if scale == 1 and key == 'lunis':
                                    page.screenshot(path=str(out/'after-original-lunis-normal.png'))
                                if i<7: primary.click()
                            page.get_by_role('button',name='Previous step').click()
                            page.get_by_text('Step 7 of 8',exact=True).wait_for()
                            page.get_by_role('button',name='Next',exact=True).click()
                            page.get_by_role('button',name='Finish tour',exact=True).click()
                            page.wait_for_function('window.qaRoutes.length===1')
                            assert page.evaluate('window.qaStorage["onboarding.tutorial.done.v2"]') == '1'
                            assert page.evaluate('window.qaRoutes[0]') == '/'
                            page.reload()
                            page.get_by_role('button',name='Skip tour').click()
                            page.wait_for_function('window.qaRoutes.length===1')
                            assert page.evaluate('window.qaRoutes[0]') == '/'
                            assert page.evaluate('window.qaAuth.length') == 0
                        else:
                            contrast(page.get_by_text('Email',exact=True),'#07121f')
                            actions = page.get_by_test_id('signin-actions').bounding_box()
                            for label in ['Login email','Password']:
                                field = in_view(page.get_by_label(label,exact=True))
                                assert field['y']+field['height'] <= actions['y']+1, (label,field,actions)
                            for h in [568,320]:
                                page.set_viewport_size({'width':320,'height':h})
                                for name in ['Log In','Forgot Password?','Back to Home']:
                                    in_view(page.get_by_role('button',name=name,exact=True),height=h,min_height=48)
                                if h==320: page.screenshot(path=str(out/f'after-signin-reduced-height-{scale}x.png'))
                            page.set_viewport_size({'width':320,'height':568})
                            email = page.get_by_role('textbox',name='Login email')
                            email.fill('fixture@example.test')
                            assert email.evaluate('(e)=>getComputedStyle(e).color') != 'rgba(0, 0, 0, 0)'
                            email.press('Enter')
                            assert page.get_by_label('Password',exact=True).evaluate('(e)=>e===document.activeElement')
                            page.get_by_label('Password',exact=True).fill('fixture-only')
                            page.get_by_role('button',name='Log In',exact=True).click()
                            page.get_by_role('alert').wait_for()
                            assert page.evaluate('window.qaAuth.length') == 1
                            page.get_by_role('button',name='Join the Nova Tutoring Discord').click()
                            page.get_by_role('button',name='Close',exact=True).click()
                            page.get_by_role('button',name='Close',exact=True).wait_for(state='hidden')
                            page.get_by_role('tab',name='Sign Up',exact=True).click()
                            in_view(page.get_by_role('button',name='Explore Discover',exact=True),min_height=48)
                            page.get_by_role('button',name='Explore Discover',exact=True).click()
                            assert page.evaluate('window.qaRoutes[0]') == '/(tabs)/discover'
                            assert page.evaluate('window.qaAuth.length') == 1
                    assert not errors, errors
                    assert not remote, remote
                    results.append({'revision':revision,'screen':screen,'scale':scale,'viewport':'320x568','page_errors':errors,'external_requests':remote})
                    page.close()
        browser.close()
    out.joinpath('results.json').write_text(json.dumps(results,indent=2))
    print('PASS: eight comparisons; full tutorial copy + footer fits at 200%, all original illustrations remain scroll-reachable; sign-in fields/fixed actions, fixture routes/auth pass; zero external requests/page errors. Native keyboard NOT RUN.')
finally: server.shutdown()
