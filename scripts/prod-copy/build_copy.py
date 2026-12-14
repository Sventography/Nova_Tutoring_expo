# Builds a local Postgres copy of prod's wallet-relevant shape + data (no secrets).
import json,os,subprocess,sys
r=json.load(open(os.path.join(os.environ['NOVA_COPY_DIR'],'ddl.json')))[0]['r']
out=[]
A=out.append
A("""
do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin noinherit; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin noinherit; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;
grant anon, authenticated, service_role to postgres;
create schema auth;
create table auth.users(id uuid primary key, is_anonymous boolean not null default false,
  raw_app_meta_data jsonb not null default '{}'::jsonb, raw_user_meta_data jsonb not null default '{}'::jsonb, email text);
create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub','')::uuid $$;
create function auth.role() returns text language sql stable as $$ select auth.jwt()->>'role' $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
create schema extensions; create extension pgcrypto schema extensions; create extension "uuid-ossp" schema extensions;
create extension moddatetime schema public;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text primary key, statements text[], name text);
""")
order=['profiles','purchases','transactions','journal_notes']
tabs={t['t']:t for t in r['tables']}
fk=[]
for name in order:
    t=tabs[name]
    cols=[]
    for c in t['cols']:
        s=f'"{c["n"]}" {c["ty"]}'
        if c['def']: s+=f" default {c['def']}"
        if c['nn']: s+=" not null"
        cols.append(s)
    A(f"create table public.{name}(\n "+",\n ".join(cols)+"\n);")
    for k in t['cons'] or []:
        stmt=f'alter table public.{name} add constraint "{k["n"]}" {k["d"]};'
        (fk if k['ty']=='f' else out).append(stmt)
    for i in t['idx'] or []: A(i+";")
    if t['rls']: A(f"alter table public.{name} enable row level security;")
    if t['force']: A(f"alter table public.{name} force row level security;")
out+=fk
# functions (before triggers)
for f in r['fns']:
    A(f['def'].rstrip()+";")
for name in order:
    for g in tabs[name]['trg'] or []: A(g+";")
    cmdmap={'r':'select','a':'insert','w':'update','d':'delete','*':'all'}
    for p in tabs[name]['pol'] or []:
        roles=",".join('public' if x=='public' else x for x in p['roles'])
        s=f'create policy "{p["n"]}" on public.{name} as {"permissive" if p["perm"] else "restrictive"} for {cmdmap[p["cmd"]]} to {roles}'
        if p['q']: s+=f" using ({p['q']})"
        if p['w']: s+=f" with check ({p['w']})"
        A(s+";")
# ACLs: reset to exact prod ACL
def acl_items(acl):
    return acl.strip('{}').split(',') if acl else []
P={'a':'insert','r':'select','w':'update','d':'delete','D':'truncate','x':'references','t':'trigger','m':'maintain','X':'execute'}
for name in order:
    t=tabs[name]
    A(f"revoke all on public.{name} from public, anon, authenticated, service_role;")
    for it in acl_items(t['acl']):
        role,rest=it.split('=');privs=rest.split('/')[0]
        if role in ('postgres',''): continue
        A(f"grant {','.join(P[c] for c in privs)} on public.{name} to {role};")
    for ca in t['attacl'] or []:
        for it in acl_items(ca['acl']):
            role,rest=it.split('=');privs=rest.split('/')[0]
            A(f'grant {",".join(P[c] for c in privs)} ("{ca["c"]}") on public.{name} to {role};')
for f in r['fns']:
    A(f"revoke all on function public.{f['f']} from public, anon, authenticated, service_role;")
    for it in acl_items(f['acl']):
        role,rest=it.split('=')
        if role=='postgres': continue
        A(f"grant execute on function public.{f['f']} to {'public' if role=='' else role};")
open(os.path.join(os.environ['NOVA_COPY_DIR'],'copy_schema.sql'),'w').write("\n".join(out)+"\n")
print("schema statements",len(out))
