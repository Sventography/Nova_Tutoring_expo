"""Isolated PostgreSQL regression for 20261209120000_production_wallet.sql.

Builds production's legacy wallet shape (profiles.coins, uuid-keyed purchases
with duplicate rows, legacy transactions, Supabase-style blanket grants) on a
disposable cluster, applies the migration twice, and checks the coin lockdown,
the purchases dedupe and every verified wallet RPC. No hosted database is used.
Run: QA_PG_BIN=/usr/lib/postgresql/17/bin python3 scripts/test-production-wallet-postgres.py
"""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import json
import uuid
import psycopg

ROOT = Path(__file__).resolve().parents[1]
spec = spec_from_file_location("quest_pg", ROOT / "scripts/test-daily-quest-concurrent-postgres.py")
fixture = module_from_spec(spec)
spec.loader.exec_module(fixture)
OWNER, PEER = fixture.OWNER, fixture.PEER
WALLET = ROOT / "supabase/migrations/20261209120000_production_wallet.sql"
BANK = ROOT / "supabase/migrations/20261209120100_verified_quiz_bank.sql"

LEGACY = """
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key, is_anonymous boolean not null default false);
create function auth.jwt() returns jsonb language sql stable as $$
  select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create table public.profiles(id uuid primary key references auth.users on delete cascade, username text,
  avatar_url text, ask_personality text, coins bigint default 0, purchases jsonb not null default '{}'::jsonb,
  island_level integer not null default 1, island_xp bigint not null default 0, updated_at timestamptz default now());
create table public.purchases(id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade, item_id text not null,
  source text not null check (source in ('coins','stripe')), stripe_session_id text,
  created_at timestamptz not null default now());
create table public.transactions(id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(),
  amount integer not null, balance_after integer, kind text not null, source text, meta jsonb, reference text, type text);
create table public.journal_notes(user_id uuid not null references auth.users(id) on delete cascade,
  id text not null, title text not null, primary key(user_id,id));
alter table public.profiles enable row level security;
alter table public.purchases enable row level security;
alter table public.transactions enable row level security;
create policy own_profile on public.profiles for all using (auth.uid()=id) with check (auth.uid()=id);
create policy own_purchases on public.purchases for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy own_tx on public.transactions for all to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
create function public.profile_username_is_placeholder(value text) returns boolean language sql immutable as $$
  select value is null or btrim(value)='' $$;
create function public.profile_avatar_url_is_durable(value text) returns boolean language sql immutable as $$
  select value ~* '^https://' $$;
revoke execute on function public.profile_username_is_placeholder(text), public.profile_avatar_url_is_durable(text) from public, anon, authenticated;
"""


def rpc(db, name, *args):
    return db.execute("select " + name + "(" + ",".join("%s" for _ in args) + ")", args).fetchone()[0]


def as_owner(db, owner):
    db.execute("select set_config('request.jwt.claims',%s,true)", (json.dumps({"sub": owner, "role": "authenticated"}),))
    db.execute("set local role authenticated")


def denied(options, owner, sql):
    with psycopg.connect(**options) as db:
        try:
            with db.transaction():
                as_owner(db, owner)
                db.execute(sql)
        except psycopg.errors.InsufficientPrivilege:
            return True
        return False


def allowed(options, owner, sql):
    with psycopg.connect(**options) as db:
        db.execute("begin")
        as_owner(db, owner)
        count = db.execute(sql).rowcount
        db.execute("rollback")
        return count


def run():
    with fixture.postgres() as options, psycopg.connect(**options, autocommit=True) as db:
        db.execute(LEGACY)
        db.execute("insert into auth.users(id) values (%s),(%s)", (OWNER, PEER))
        db.execute("insert into profiles(id,coins) values (%s,13000),(%s,50)", (OWNER, PEER))
        # Legacy append-only "replace" syncs: 3 copies of theme:neon, 2 of cursor:orb.
        db.execute("""insert into purchases(user_id,item_id,source,created_at) values
          (%s,'theme:neon','coins','2026-07-01'),(%s,'theme:neon','coins','2026-07-02'),(%s,'theme:neon','coins','2026-07-03'),
          (%s,'cursor:orb','coins','2026-07-05'),(%s,'cursor:orb','coins','2026-07-05'),(%s,'theme:pink','coins','2026-08-01'),
          (%s,'theme:pink','stripe','2026-09-01')""",
                   (OWNER, OWNER, OWNER, OWNER, OWNER, PEER, PEER))
        assert allowed(options, OWNER, "update profiles set coins=coins+999999 where id=auth.uid()") == 1  # the hole

        for _ in range(2):
            db.execute(WALLET.read_text())
            db.execute(BANK.read_text())

        assert db.execute("select count(*) from purchases").fetchone()[0] == 3
        assert db.execute("select created_at::date::text from purchases where user_id=%s and item_id='theme:neon'", (OWNER,)).fetchone()[0] == "2026-07-01"
        assert db.execute("select count(*) from backup_20261209.purchases_dedupe_removed").fetchone()[0] == 4
        # Stripe-plus-coins dupe: the (later) Stripe row is the one kept.
        assert db.execute("select source from purchases where user_id=%s and item_id='theme:pink'", (PEER,)).fetchone()[0] == "stripe"
        assert db.execute("select count(*) from pg_policies where tablename in ('purchases','transactions') and cmd<>'SELECT'").fetchone()[0] == 0
        assert db.execute("select count(*) from backup_20261209.wallet_dropped_policies").fetchone()[0] == 2
        assert db.execute("select count(*) from pg_policies where policyname in ('own_purchases_read','own_tx_read') and cmd='SELECT'").fetchone()[0] == 2
        assert db.execute("select indisunique from pg_index where indexrelid='public.purchases_user_item_uidx'::regclass").fetchone()[0]

        assert denied(options, OWNER, "update profiles set coins=coins+999999 where id=auth.uid()")
        assert denied(options, OWNER, "update profiles set purchases='{\"theme:x\":true}' where id=auth.uid()")
        # Island trigger deliberately not attached yet (legacy clients still save island_xp).
        assert allowed(options, OWNER, "update profiles set island_xp=99 where id=auth.uid()") == 1
        assert denied(options, OWNER, "insert into purchases(user_id,item_id,source) values (auth.uid(),'theme:x','coins')")
        assert denied(options, OWNER, "delete from purchases where user_id=auth.uid()")
        assert denied(options, OWNER, "insert into transactions(user_id,amount,kind) values (auth.uid(),5,'add_coins')")
        assert allowed(options, OWNER, "update profiles set username='nova1', avatar_url='https://x.test/a.png', coins=coins where id=auth.uid()") == 1
        assert allowed(options, OWNER, "select * from purchases") == 2

        # Daily login: client-callable, once per day.
        with psycopg.connect(**options, autocommit=True) as login:
            login.execute("select set_config('request.jwt.claims',%s,false)", (json.dumps({"sub": OWNER, "role": "authenticated"}),))
            login.execute("set role authenticated")
            first, second = rpc(login, "nova_claim_daily_login"), rpc(login, "nova_claim_daily_login")
        assert first["awarded"] and first["coins_awarded"] == 5 and not second["awarded"]
        db.execute("update profiles set coins=13000, island_level=0, island_xp=-7 where id=%s", (OWNER,))
        db.execute("set role service_role")
        assert rpc(db, "nova_wallet_buy", OWNER, "theme:neon", 100000)["status"] == "owned"
        assert rpc(db, "nova_wallet_buy", OWNER, "theme:mint", 6000)["status"] == "applied"
        assert rpc(db, "nova_wallet_buy", OWNER, "theme:mint", 6000)["status"] == "owned"
        assert rpc(db, "nova_wallet_buy", PEER, "theme:mint", 6000)["status"] == "insufficient"
        assert rpc(db, "nova_wallet_offer", OWNER)["status"] in ("offer", "none")
        topic = db.execute("select topic_id from nova_verified_quiz_bank group by 1 having count(*)>=20 limit 1").fetchone()[0]
        reply = rpc(db, "nova_begin_verified_quiz", OWNER, topic, uuid.uuid4())
        assert reply["status"] == "question"
        assert rpc(db, "nova_quiz_current", OWNER, reply["attempt_id"])["question_id"] == reply["question_id"]
        choice = db.execute("select correct_index from nova_verified_quiz_questions where id=%s", (reply["question_id"],)).fetchone()[0]
        answer = rpc(db, "nova_claim_quiz_reward", OWNER, reply["attempt_id"], reply["question_id"], choice)
        assert answer["status"] == "answered" and answer["coins_awarded"] == 5 and answer["balance"] == 7005
        # Out-of-range legacy Island values are repaired (level 0 / xp -7 -> 1 / 0, then +2).
        assert db.execute("select island_level,island_xp from profiles where id=%s", (OWNER,)).fetchone() == (1, 2)
        db.execute("update profiles set island_xp=1000, island_level=1 where id=%s", (OWNER,))
        step = answer["next"]
        choice = db.execute("select correct_index from nova_verified_quiz_questions where id=%s", (step["question_id"],)).fetchone()[0]
        assert rpc(db, "nova_claim_quiz_reward", OWNER, step["attempt_id"], step["question_id"], choice)["status"] == "answered"
        # 1002 XP from level 1: 150+200+250+300 = 900 consumed -> level 5, 102 XP.
        assert db.execute("select island_level,island_xp from profiles where id=%s", (OWNER,)).fetchone() == (5, 102)
        assert rpc(db, "nova_daily_quests", OWNER, None)["status"] == "status"
        assert rpc(db, "nova_night_studio_reward", OWNER, "photo-1")["status"] == "note_pending"
        db.execute("reset role")
        db.execute("insert into journal_notes values (%s,'night-studio-photo-1','Portrait')", (OWNER,))
        db.execute("set role service_role")
        assert rpc(db, "nova_night_studio_reward", OWNER, "photo-1")["balance"] == 7018
        assert rpc(db, "nova_night_studio_reward", OWNER, "photo-1")["status"] == "duplicate"
        db.execute("reset role")
        for fn in ("nova_wallet_buy(uuid,text,bigint)", "nova_wallet_offer(uuid)", "nova_daily_quests(uuid,text)",
                   "nova_night_studio_reward(uuid,text)", "nova_begin_verified_quiz(uuid,text,uuid)",
                   "nova_quiz_current(uuid,uuid)", "nova_claim_quiz_reward(uuid,uuid,uuid,integer)",
                   "nova_wallet_record(uuid,text,text,bigint)"):
            assert not db.execute("select has_function_privilege('authenticated',%s,'execute') or has_function_privilege('anon',%s,'execute')", (fn, fn)).fetchone()[0], fn
        assert db.execute("select has_function_privilege('authenticated','profile_username_is_placeholder(text)','execute')").fetchone()[0]
        db.execute(WALLET.read_text())  # third run after activity
        assert db.execute("select coins from profiles where id=%s", (OWNER,)).fetchone()[0] == 7018
        print("PASS production wallet migration: lockdown, policies dropped, dedupe 7->3 (Stripe kept, 4 backed up), daily login, Island repair + multi-level, buy/offer/quiz/quests/night studio, idempotent x3")


if __name__ == "__main__":
    run()
