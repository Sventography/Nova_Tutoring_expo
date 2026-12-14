-- Down script for 20261209120000_production_wallet.sql (+ 20261209120100 bank).
-- NOT a migration: run by hand only, with Eric's approval.
--
-- Restores the pre-wallet behaviour: client write grants and policies on
-- purchases/transactions, no financial trigger on profiles, no verified wallet
-- RPCs, and the 50,600 duplicate purchases rows from the dedupe backup.
-- Deliberately kept: the profile-helper EXECUTE grant (removing it breaks every
-- signed-in profile update), transactions.event_key (inert; PR #43 needs it),
-- and the new ledger/quiz tables with their rows (inert once the functions are
-- gone; drop them by hand if wanted, see the end). Coins already earned or
-- spent through the verified RPCs stay in profiles.coins.
-- If PR #43's 20261209180000 is applied, its campfire/capsule/boss functions
-- call nova_wallet_record and will fail until it is restored.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '120s';

drop trigger if exists nova_protect_financial_profile on public.profiles;
drop trigger if exists nova_protect_quiz_island_xp on public.profiles;

drop function if exists public.nova_claim_quiz_reward(uuid,uuid,uuid,integer);
drop function if exists public.nova_quiz_answer_before_island(uuid,uuid,uuid,integer);
drop function if exists public.nova_begin_verified_quiz(uuid,text,uuid);
drop function if exists public.nova_quiz_current(uuid,uuid);
drop function if exists public.nova_quiz_current_before_island(uuid,uuid);
drop function if exists public.nova_daily_quests(uuid,text);
drop function if exists public.nova_wallet_buy(uuid,text,bigint);
drop function if exists public.nova_wallet_offer(uuid);
drop function if exists public.nova_night_studio_reward(uuid,text);
drop function if exists public.nova_claim_daily_login();
drop function if exists public.nova_wallet_record(uuid,text,text,bigint);
drop function if exists public.nova_protect_financial_profile();
drop function if exists public.nova_protect_quiz_island_xp();

-- Pre-migration ACLs (production, 2026-12-09, from pg_class.relacl / pg_attribute.attacl):
--   purchases, transactions, profiles: arwdDxtm for anon, authenticated, service_role
--   (table level). Column-level entries on purchases/transactions: none. The only
--   column-level entries were on profiles (avatar_key aw; companion_* r for
--   authenticated), which the migration never touches.
-- PUBLIC had nothing. The migration revoked column-level insert/update on
-- purchases and transactions; with table-level ALL granted back, the columns
-- inherit it again, so no per-column grants are needed here.
revoke all on public.purchases, public.transactions, public.profiles from public;
grant all on public.purchases, public.transactions, public.profiles to anon, authenticated, service_role;
-- The migration also added column-level UPDATE for service_role on profiles
-- (coins, updated_at, island_xp, island_level); production had none there.
revoke update (coins, updated_at, island_xp, island_level) on public.profiles from service_role;
do $$ declare col record; begin
  -- Drop any stray column-level grants on the two ledgers so the ACL is exactly
  -- the table-level one (no-op in production).
  for col in select cl.relname, a.attname from pg_attribute a join pg_class cl on cl.oid = a.attrelid
           where cl.relnamespace = 'public'::regnamespace and cl.relname in ('purchases','transactions')
             and a.attnum > 0 and not a.attisdropped and a.attacl is not null loop
    execute format('revoke all (%I) on public.%I from public, anon, authenticated, service_role', col.attname, col.relname);
  end loop;
end $$;

-- Drop the "<name>_read" SELECT policies the migration generated from FOR ALL
-- policies, then recreate the originals (which also cover reads).
do $$ declare r record; roles text; begin
  if to_regclass('backup_20261209.wallet_dropped_policies') is null then return; end if;
  for r in select * from backup_20261209.wallet_dropped_policies where definition->>'cmd' = 'ALL' loop
    execute format('drop policy if exists %I on public.%I', left(r.policyname, 58) || '_read', r.tablename);
  end loop;
  for r in select * from backup_20261209.wallet_dropped_policies loop
    if exists (select 1 from pg_policies where schemaname='public' and tablename=r.tablename and policyname=r.policyname) then
      continue;
    end if;
    select string_agg(case when x = 'public' then 'public' else quote_ident(x) end, ', ')
      into roles from jsonb_array_elements_text(r.definition->'roles') x;
    execute format('create policy %I on public.%I as %s for %s to %s%s%s',
      r.policyname, r.tablename, r.definition->>'permissive', r.definition->>'cmd', roles,
      case when r.definition->>'qual' is not null then ' using (' || (r.definition->>'qual') || ')' else '' end,
      case when r.definition->>'with_check' is not null then ' with check (' || (r.definition->>'with_check') || ')' else '' end);
  end loop;
end $$;

-- Put the removed duplicate rows back (the unique index must go first).
drop index if exists public.purchases_user_item_uidx;
insert into public.purchases (id, user_id, item_id, source, stripe_session_id, created_at)
select b.id, b.user_id, b.item_id, b.source, b.stripe_session_id, b.created_at
from backup_20261209.purchases_dedupe_removed b
where exists (select 1 from public.profiles p where p.id = b.user_id)
on conflict (id) do nothing;

delete from supabase_migrations.schema_migrations where version in ('20261209120000', '20261209120100');
commit;

-- Optional, destroys the verified-wallet history:
-- drop table if exists public.nova_quiz_island_xp, public.nova_verified_quiz_questions,
--   public.nova_verified_quiz_credits, public.nova_verified_quiz_perfect, public.nova_verified_quiz_attempts,
--   public.nova_verified_quiz_bank, public.nova_daily_quest_claims, public.nova_daily_login_claims,
--   public.nova_wallet_catalog;
