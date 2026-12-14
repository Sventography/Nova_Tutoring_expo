#!/usr/bin/env python3
"""List saved public names that the username filter would reject.

Read-only. This script never updates, deletes, or writes a name.

Do not run it against production. The remote mode refuses every database
URL that is not loopback (localhost, 127.0.0.1, or ::1). A hosted project,
including any *.supabase.co URL, is rejected before a request is sent.

Examples:
  python server/scripts/audit_existing_usernames.py --file names.txt
  python server/scripts/audit_existing_usernames.py --supabase
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from username_filter import inspect_username

LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
PAGE = 1000


def assert_local_database(url: str) -> str:
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme not in {"http", "https"} or host not in LOCAL_HOSTS:
        raise SystemExit(
            "Refusing to read a non-local database. "
            "This audit must not be run against production."
        )
    return url.rstrip("/")


def iter_file(path: Path):
    text = path.read_text(encoding="utf-8")
    sample = text.splitlines()[:1]
    if sample and ("," in sample[0] or "\t" in sample[0]):
        dialect = csv.Sniffer().sniff(sample[0])
        reader = csv.DictReader(text.splitlines(), dialect=dialect)
        fields = [name.lower() for name in (reader.fieldnames or [])]
        name_field = next(
            (name for name in fields if name in {"username", "display_name", "name"}),
            None,
        )
        id_field = next((name for name in fields if name in {"id", "user_id"}), None)
        if name_field is None:
            raise SystemExit("The CSV needs a username, display_name, or name column.")
        for row in reader:
            lowered = {key.lower(): value for key, value in row.items()}
            yield "file", lowered.get(id_field or "", ""), lowered.get(name_field, "")
        return
    for index, line in enumerate(text.splitlines(), start=1):
        name = line.strip()
        if name and not name.startswith("#"):
            yield "file", str(index), name


def iter_supabase(base: str, key: str):
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Accept": "application/json",
    }
    sources = (
        ("profiles", "id,username", "id", "username"),
        ("coins_leaderboard", "user_id,display_name", "user_id", "display_name"),
    )
    for table, select, id_field, name_field in sources:
        start = 0
        while True:
            request = urllib.request.Request(
                f"{base}/rest/v1/{table}?select={urllib.parse.quote(select)}",
                headers={**headers, "Range": f"{start}-{start + PAGE - 1}"},
                method="GET",
            )
            try:
                with urllib.request.urlopen(request, timeout=20) as response:
                    rows = json.loads(response.read().decode("utf-8"))
            except urllib.error.HTTPError as exc:
                print(f"# skipped {table}: HTTP {exc.code}", file=sys.stderr)
                break
            if not isinstance(rows, list) or not rows:
                break
            for row in rows:
                yield table, str(row.get(id_field) or ""), str(row.get(name_field) or "")
            if len(rows) < PAGE:
                break
            start += PAGE


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--file", type=Path, help="Text file (one name per line) or CSV")
    source.add_argument(
        "--supabase",
        action="store_true",
        help="Read loopback Supabase only. Refuses production hosts.",
    )
    args = parser.parse_args()

    if args.file:
        rows = iter_file(args.file)
    else:
        base = assert_local_database(os.environ.get("SUPABASE_URL", ""))
        key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or os.environ.get("SUPABASE_ANON_KEY")
        if not key:
            raise SystemExit("Set SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY for a local read.")
        rows = iter_supabase(base, key)

    found = 0
    print("source\tid\tname\trule\tterm")
    for origin, row_id, name in rows:
        if not str(name or "").strip():
            continue
        info = inspect_username(name)
        if info["allowed"]:
            continue
        found += 1
        print(f"{origin}\t{row_id}\t{name}\t{info['rule']}\t{info['term']}")
    print(f"# {found} name(s) would be rejected", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
