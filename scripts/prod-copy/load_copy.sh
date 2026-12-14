#!/bin/bash
# Recreate local database "novacopy" from $NOVA_COPY_DIR (see fetch.py, build_copy.py).
# Needs a local server: PGHOST/PGPORT (default /tmp:55439), user postgres, trust auth.
set -e
D="${NOVA_COPY_DIR:?set NOVA_COPY_DIR}"
export PGHOST="${PGHOST:-/tmp}" PGPORT="${PGPORT:-55439}" PGUSER=postgres
PSQL="psql -v ON_ERROR_STOP=1 -q"
python3 "$(dirname "$0")/build_copy.py" >/dev/null
$PSQL -d postgres -c "drop database if exists novacopy" -c "create database novacopy" 2>/dev/null
PGOPTIONS="-c check_function_bodies=off" $PSQL -d novacopy -f "$D/copy_schema.sql"
python3 - "$D" <<'PY'
import json,sys
d=sys.argv[1]
for t in ['profiles','purchases','transactions']:
    open(f'{d}/load_{t}.json','w').write(json.dumps(json.load(open(f'{d}/data_{t}.json'))[0]['r']))
PY
$PSQL -d novacopy <<SQL
set session_replication_role=replica;
\set p \`cat $D/load_profiles.json\`
\set u \`cat $D/load_purchases.json\`
\set x \`cat $D/load_transactions.json\`
insert into auth.users(id,raw_app_meta_data) select (e->>'id')::uuid,'{"nova_registration_eligible":true}' from jsonb_array_elements(:'p'::jsonb) e;
insert into public.profiles select * from jsonb_populate_recordset(null::public.profiles, :'p'::jsonb);
insert into public.purchases select * from jsonb_populate_recordset(null::public.purchases, :'u'::jsonb);
insert into public.transactions select * from jsonb_populate_recordset(null::public.transactions, :'x'::jsonb);
create table if not exists public.username_change_history(user_id uuid, old_username text, new_username text, changed_at timestamptz);
SQL
rm -f "$D"/load_*.json
