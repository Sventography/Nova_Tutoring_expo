"""The eligibility grant merges one flag and does not write during a dry run."""
import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "grant_ask_eligibility", Path(__file__).with_name("grant-ask-eligibility.py"))
grant = importlib.util.module_from_spec(spec)
spec.loader.exec_module(grant)

USER = "11111111-1111-4111-8111-111111111111"


def test_merge_keeps_existing_auth_metadata():
    merged = grant.merged_app_metadata({"provider": "email", "providers": ["email"]}, True)
    assert merged["provider"] == "email"
    assert merged["providers"] == ["email"]
    assert merged["nova_ai_eligible"] is True
    revoked = grant.merged_app_metadata(merged, False)
    assert revoked["nova_ai_eligible"] is False
    assert revoked["provider"] == "email"
    try:
        grant.merged_app_metadata("nope", True)
    except ValueError:
        pass
    else:
        raise AssertionError("non-object metadata must be refused")


def test_dry_run_does_not_require_credentials_or_claim_success():
    script = Path(__file__).with_name("grant-ask-eligibility.py")
    clean = {key: value for key, value in os.environ.items()
             if key not in {"SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"}}
    result = subprocess.run(
        [sys.executable, str(script), "--user-id", USER],
        check=False, capture_output=True, text=True, env=clean,
    )
    assert result.returncode == 0, result.stderr
    body = json.loads(result.stdout)
    assert body == {
        "dry_run": True,
        "user_id": USER,
        "nova_ai_eligible": True,
        "wrote": False,
        "note": "Pass --apply with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to write this one account.",
    }
    refused = subprocess.run(
        [sys.executable, str(script), "--user-id", USER, "--apply"],
        check=False, capture_output=True, text=True,
        env=clean,
    )
    assert refused.returncode == 2
    assert "required" in refused.stderr
    assert refused.stdout == ""


if __name__ == "__main__":
    test_merge_keeps_existing_auth_metadata()
    test_dry_run_does_not_require_credentials_or_claim_success()
    print("PASS one-account eligibility grant stays a dry run without credentials")
