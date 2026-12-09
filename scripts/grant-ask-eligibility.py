#!/usr/bin/env python3
"""Grant or revoke Ask eligibility for one account. Dry-run unless --apply.

Online tutoring stays off until Auth app_metadata.nova_ai_eligible is boolean
true. This script sets that flag for one user id. It does not decide who is
old enough or verified, and it has no "all accounts" mode.

Nothing is sent to Supabase unless --apply is present and both
SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set. Do not point those at
production unless that one account is supposed to use OpenAI tutoring.
"""
import argparse
import json
import os
import sys
import uuid


def merged_app_metadata(current, eligible):
    if current is None:
        current = {}
    if not isinstance(current, dict):
        raise ValueError("app_metadata must be an object")
    merged = dict(current)
    merged["nova_ai_eligible"] = True if eligible else False
    return merged


def parse_args(argv):
    parser = argparse.ArgumentParser(description="Set nova_ai_eligible for one Auth user.")
    parser.add_argument("--user-id", required=True, help="Auth user UUID. One account only.")
    parser.add_argument("--revoke", action="store_true", help="Set nova_ai_eligible to false.")
    parser.add_argument("--apply", action="store_true", help="Write the flag. Omit for a dry run.")
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(sys.argv[1:] if argv is None else argv)
    try:
        user_id = str(uuid.UUID(args.user_id))
    except ValueError:
        print("user id must be a UUID", file=sys.stderr)
        return 2
    eligible = not args.revoke
    if not args.apply:
        print(json.dumps({
            "dry_run": True,
            "user_id": user_id,
            "nova_ai_eligible": eligible,
            "wrote": False,
            "note": "Pass --apply with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to write this one account.",
        }))
        return 0

    base = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    if not base or not key:
        print("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for --apply", file=sys.stderr)
        return 2
    import requests
    headers = {"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json"}
    current = requests.get(base + "/auth/v1/admin/users/" + user_id, headers=headers, timeout=15)
    if current.status_code != 200:
        print("Could not read that account. Nothing was written.", file=sys.stderr)
        return 1
    body = current.json()
    merged = merged_app_metadata(body.get("app_metadata"), eligible)
    written = requests.put(
        base + "/auth/v1/admin/users/" + user_id,
        headers=headers,
        json={"app_metadata": merged},
        timeout=15,
    )
    if written.status_code != 200:
        print("The eligibility flag was not confirmed. Check the account before trying again.", file=sys.stderr)
        return 1
    saved = written.json().get("app_metadata") or {}
    if saved.get("nova_ai_eligible") is not eligible:
        print("The account response did not show the flag. Nothing else was changed by this script.", file=sys.stderr)
        return 1
    print(json.dumps({"dry_run": False, "user_id": user_id, "nova_ai_eligible": eligible, "wrote": True}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
