"""Read-only pull of production's wallet-relevant schema + rows for a local copy.

Usage: SUPABASE_ACCESS_TOKEN=... NOVA_COPY_DIR=/secure/dir python3 fetch.py [project_ref]
Writes ddl.json and data_{profiles,purchases,transactions}.json (contain personal
data: keep NOVA_COPY_DIR outside the repo, chmod 700). The token is never printed.
"""
import json, os, sys, urllib.request
from pathlib import Path
ref = sys.argv[1] if len(sys.argv) > 1 else "owlbqyiqsyfcrpqqfacp"
out = Path(os.environ["NOVA_COPY_DIR"]); out.mkdir(parents=True, exist_ok=True); os.chmod(out, 0o700)
def query(sql):
    req = urllib.request.Request(f"https://api.supabase.com/v1/projects/{ref}/database/query", method="POST",
        data=json.dumps({"query": sql, "read_only": True}).encode(),
        headers={"Authorization": "Bearer " + os.environ["SUPABASE_ACCESS_TOKEN"], "Content-Type": "application/json", "User-Agent": "nova-prod-copy"})
    return urllib.request.urlopen(req, timeout=300).read()
(out / "ddl.json").write_bytes(query((Path(__file__).parent / "schema-query.sql").read_text()))
for t in ("profiles", "purchases", "transactions"):
    p = out / f"data_{t}.json"; p.write_bytes(query(f"select coalesce(json_agg(x),'[]') r from public.{t} x")); os.chmod(p, 0o600)
print("fetched into", out)
