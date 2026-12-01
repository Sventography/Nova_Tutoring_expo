"""Run against a locally served web export. Usage: python scripts/check-rendered-home.py DIST_DIRECTORY"""
import os
from functools import partial
from threading import Thread
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

handler = partial(SimpleHTTPRequestHandler, directory=sys.argv[1])
with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as automation:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    browser = automation.chromium.launch(executable_path=os.getenv("QA_CHROMIUM"), args=["--no-sandbox"])
    for width in (1280, 390):
        context = browser.new_context(viewport={"width": width, "height": 844}, service_workers="block")
        context.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin + "/") and r.request.method == "GET" else r.abort())
        context.route_web_socket("**/*", lambda ws: ws.close())
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        for label, route in [("Let’s Learn", "/ask"), ("Login", "/account")]:
            response = page.goto(origin)
            assert response.status == 200
            button = page.get_by_text(label, exact=True)
            try:
                expect(button).to_be_visible(timeout=12000)
                button.click(force=True)
                page.wait_for_url("**" + route, timeout=12000)
                field = "Ask me anything…" if route == "/ask" else "Your name"
                expect(page.get_by_placeholder(field)).to_be_visible()
            finally:
                if errors:
                    raise AssertionError(errors)
            print(f"PASS {width}px {label} -> {urlsplit(page.url).path}", flush=True)
        context.close()
    browser.close()
