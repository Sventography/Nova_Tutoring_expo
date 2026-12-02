"""Serve static Expo routes on an ephemeral loopback port for browser QA."""
import json
import os
import re
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread


# Mirror the narrow Vercel topic rewrite against the actual exported file.
# Static destinations (including /topics/customize) keep their normal priority.
config = json.loads((Path(__file__).resolve().parents[1] / "vercel.json").read_text())
topic_rules = [r for r in config["rewrites"] if r["source"].startswith(("/topics/:topic(", "/quiz/:topic("))]


class ExportHandler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        base = Path(super().translate_path(path))
        html = Path(str(base) + '.html')
        if html.is_file():
            return str(html)
        for topic_rule in topic_rules:
            name = base.relative_to(self.directory).as_posix()
            expression = topic_rule["source"].replace(":topic(", "(")
            if re.fullmatch(expression, "/" + name):
                target = topic_rule["destination"].lstrip("/") + ".html"
                return str(Path(self.directory) / target)
        return str(base)

    def log_message(self, *args):
        pass


@contextmanager
def exported_site():
    handler = partial(ExportHandler, directory=os.environ['QA_EXPORT'])
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}'
        finally:
            server.shutdown()
            thread.join()
