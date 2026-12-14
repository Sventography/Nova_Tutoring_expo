-- Production wallet: verified wallet RPCs, coin lockdown, purchases dedupe,
-- and the profile-helper grant hotfix applied by hand on 2026-12-09.
--
-- Built for production's existing wallet shape (profiles.coins bigint,
-- legacy public.transactions / public.purchases with uuid ids). It uses the
-- reviewed existing-wallet adapter (scripts/daily-quest-existing-wallet.sql)
-- and never replays staging phase 1/2 table creation over live tables.
-- Sources, in release-chain order (scripts/test-release106-postgres.py):
--   daily-quest-existing-wallet.sql, staging-wallet-hardening-phase3.sql,
--   staging-daily-quests.sql, verified-coin-redemption.sql,
--   verified-coin-redemption-catalog.sql, verified-night-studio.sql,
--   verified-quiz-island-xp.sql, plus nova_claim_daily_login from phase 1/2.
-- Idempotent: every statement can run again on an already-migrated database.
-- The verified quiz question bank ships separately in
-- 20261209120100_verified_quiz_bank.sql (data only, ~4,060 rows).
-- Down script: supabase/rollback/20261209120000_production_wallet_down.sql
begin;
-- Fail fast instead of queueing behind live traffic; everything rolls back.
set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- ---------------------------------------------------------------------------
-- 0. Hotfix (was applied by hand, untracked): protect_profile_identity() is
--    SECURITY INVOKER and calls these pure helpers. 20261129130000 revoked
--    EXECUTE from authenticated, which broke every signed-in profile UPDATE.
-- ---------------------------------------------------------------------------
do $$ begin
  if to_regprocedure('public.profile_username_is_placeholder(text)') is not null then
    grant execute on function public.profile_username_is_placeholder(text) to authenticated;
  end if;
  if to_regprocedure('public.profile_avatar_url_is_durable(text)') is not null then
    grant execute on function public.profile_avatar_url_is_durable(text) to authenticated;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Purchases dedupe: one ownership row per (user_id, item_id).
--    Legacy clients "replaced" rows with delete+insert, but there is no
--    DELETE policy, so each sync only appended copies. Keep one row per pair
--    (a Stripe-sourced row wins, then the earliest), back up every removed
--    row first, verify the backup, then enforce uniqueness.
-- ---------------------------------------------------------------------------
lock table public.purchases in share row exclusive mode;
create schema if not exists backup_20261209;
revoke all on schema backup_20261209 from public, anon, authenticated;
create table if not exists backup_20261209.purchases_dedupe_removed
  (like public.purchases including defaults);
alter table backup_20261209.purchases_dedupe_removed
  add column if not exists removed_at timestamptz not null default now();
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'purchases_dedupe_removed_pkey'
                 and conrelid = 'backup_20261209.purchases_dedupe_removed'::regclass) then
    alter table backup_20261209.purchases_dedupe_removed
      add constraint purchases_dedupe_removed_pkey primary key (id);
  end if;
end $$;
alter table backup_20261209.purchases_dedupe_removed enable row level security;
revoke all on backup_20261209.purchases_dedupe_removed from public, anon, authenticated;

create temporary table nova_purchase_dupes on commit drop as
select id from (
  select id, row_number() over (partition by user_id, item_id
                              order by (source = 'stripe') desc, created_at, id) as n
  from public.purchases
) ranked where n > 1;

insert into backup_20261209.purchases_dedupe_removed (id, user_id, item_id, source, stripe_session_id, created_at)
select p.id, p.user_id, p.item_id, p.source, p.stripe_session_id, p.created_at
from public.purchases p join nova_purchase_dupes d on d.id = p.id
on conflict (id) do nothing;

do $$ begin
  if exists (select 1 from nova_purchase_dupes d
             where not exists (select 1 from backup_20261209.purchases_dedupe_removed b where b.id = d.id)) then
    raise exception 'Purchases dedupe aborted: a duplicate row is missing from the backup';
  end if;
end $$;

delete from public.purchases p using nova_purchase_dupes d where p.id = d.id;

do $$ begin
  if (select count(*) from public.purchases)
     <> (select count(*) from (select distinct user_id, item_id from public.purchases) pairs) then
    raise exception 'Purchases dedupe aborted: duplicate (user_id, item_id) rows remain';
  end if;
end $$;

create unique index if not exists purchases_user_item_uidx on public.purchases (user_id, item_id);

-- Leftover client write policies (INSERT/UPDATE/DELETE/ALL) on the ledgers.
-- Grants are revoked below too; dropping the policies removes the second key.
-- Names are recorded first so the down script can recreate them.
create table if not exists backup_20261209.wallet_dropped_policies (
  tablename text not null, policyname text not null, definition jsonb not null,
  dropped_at timestamptz not null default now(), primary key (tablename, policyname));
revoke all on backup_20261209.wallet_dropped_policies from public, anon, authenticated;
do $$ declare r record; begin
  for r in select * from pg_policies
           where schemaname = 'public' and tablename in ('purchases', 'transactions') and cmd <> 'SELECT' loop
    insert into backup_20261209.wallet_dropped_policies (tablename, policyname, definition)
    values (r.tablename, r.policyname, to_jsonb(r)) on conflict do nothing;
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
    -- A FOR ALL policy also granted reads; keep exactly that part as SELECT.
    if r.cmd = 'ALL' and r.qual is not null and not exists (select 1 from pg_policies
         where schemaname = 'public' and tablename = r.tablename and policyname = left(r.policyname, 58) || '_read') then
      execute format('create policy %I on public.%I as %s for select to %s using (%s)',
        left(r.policyname, 58) || '_read', r.tablename, r.permissive,
        (select string_agg(case when x = 'public' then 'public' else quote_ident(x) end, ', ') from unnest(r.roles) x),
        r.qual);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Existing-wallet adapter + coin lockdown (scripts/daily-quest-existing-wallet.sql).
--    * transactions gains an idempotency event_key (legacy rows stay NULL).
--    * anon/authenticated lose INSERT/UPDATE/DELETE/TRUNCATE on transactions
--      and purchases (table and column grants); SELECT stays for the app.
--    * Trigger: anon/authenticated cannot change profiles.coins or
--      profiles.purchases, or insert a profile with a non-zero balance.
--      Username, photo, personality and other profile edits keep working.
--      Service role and SECURITY DEFINER functions are unaffected.
-- ---------------------------------------------------------------------------
alter table public.transactions add column if not exists event_key text;
-- NULL historical keys stay NULL, so legacy rows require no invented receipt.
create unique index if not exists nova_wallet_transaction_event_key
 on public.transactions(event_key) where event_key is not null;
-- Close the observed direct financial writers, including historical column
-- grants; table-only REVOKE does not remove column-level permissions.
revoke insert,update,delete,truncate on public.transactions,public.purchases from public,anon,authenticated;
revoke trigger,truncate on public.profiles from public,anon,authenticated;
do $$
declare t text; columns text;
begin
 foreach t in array array['transactions','purchases'] loop
  select string_agg(quote_ident(attname),',') into columns from pg_attribute
   where attrelid=('public.'||t)::regclass and attnum>0 and not attisdropped;
  execute format('revoke insert (%s), update (%s) on public.%I from public,anon,authenticated',columns,columns,t);
 end loop;
end; $$;

-- Preserve existing grants on username, Island XP and other profile fields.
-- Invoker trigger inspects effective database role, so service-role writes
-- and existing trusted SECURITY DEFINER writers continue to work. JWT claims
-- or request body flags cannot make an authenticated direct write trusted.
create or replace function public.nova_protect_financial_profile()
returns trigger language plpgsql security invoker set search_path='' as $$
declare n jsonb := to_jsonb(new); o jsonb;
begin
 if current_user in ('anon','authenticated') then
  if tg_op='UPDATE' then
   o := to_jsonb(old);
   if n->'coins' is distinct from o->'coins' or n->'purchases' is distinct from o->'purchases' then
    raise exception 'Server financial operation required' using errcode='42501';
   end if;
  else
   if coalesce(n->>'coins','0')::numeric <> 0 or
      coalesce(n->'purchases','null'::jsonb) not in ('null'::jsonb,'{}'::jsonb,'[]'::jsonb,'{"owned":{}}'::jsonb) then
    raise exception 'Server financial operation required' using errcode='42501';
   end if;
  end if;
 end if;
 return new;
end; $$;
revoke all on function public.nova_protect_financial_profile() from public,anon,authenticated;
drop trigger if exists nova_protect_financial_profile on public.profiles;
create trigger nova_protect_financial_profile before insert or update on public.profiles
 for each row execute function public.nova_protect_financial_profile();

-- Older clients must use authenticated server wallet operations; their direct
-- writes now fail rather than minting unverified balances or entitlements.
grant select,insert on public.transactions to service_role;
grant select on public.profiles,public.purchases to service_role;
grant update(coins,updated_at) on public.profiles to service_role;

create or replace function public.nova_wallet_record(p_user_id uuid,p_event_key text,p_kind text,p_amount bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_balance bigint; v_old public.transactions%rowtype; v_tx uuid;
begin
 if p_user_id is null or p_event_key is null or length(p_event_key) not between 1 and 240 or
 p_kind is null or p_kind not in ('daily_login','archive_first_twenty','coin_shop','verified_quiz','verified_iap','verified_reward') or
 p_amount is null or p_amount=0 or p_amount not between -2147483647 and 2147483647 then raise exception 'Invalid wallet event'; end if;
 select coalesce(coins,0) into v_balance from public.profiles where id=p_user_id for update;
 if not found then raise exception 'Profile required'; end if;
 select * into v_old from public.transactions where event_key=p_event_key;
 if found then
  if v_old.user_id<>p_user_id or v_old.kind<>p_kind or v_old.amount<>p_amount then raise exception 'Wallet event mismatch'; end if;
  return jsonb_build_object('status','duplicate','balance',v_balance,'transaction_id',v_old.id);
 end if;
 if v_balance+p_amount<0 then return jsonb_build_object('status','insufficient','balance',v_balance); end if;
 if v_balance+p_amount>2147483647 then raise exception 'Wallet balance limit'; end if;
 insert into public.transactions(user_id,event_key,kind,amount,balance_after)
 values(p_user_id,p_event_key,p_kind,p_amount,v_balance+p_amount) returning id into v_tx;
 update public.profiles set coins=v_balance+p_amount,updated_at=now() where id=p_user_id;
 return jsonb_build_object('status','applied','balance',v_balance+p_amount,'transaction_id',v_tx);
end; $$;
revoke all on function public.nova_wallet_record(uuid,text,text,bigint) from public,anon,authenticated;
grant execute on function public.nova_wallet_record(uuid,text,text,bigint) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Verified quiz (scripts/staging-wallet-hardening-phase3.sql).
--    Base implementations are stored under *_before_island names; the public
--    nova_quiz_current / nova_claim_quiz_reward(uuid,...) are the Island XP
--    wrappers from section 6, exactly as the staged release chain ends up.
-- ---------------------------------------------------------------------------
create table if not exists public.nova_verified_quiz_bank (
 id uuid primary key default gen_random_uuid(),
 topic_id text not null check(topic_id ~ '^[a-z0-9_-]{1,100}$'),
 prompt text not null check(length(prompt) between 1 and 2000),
 choices text[] not null check(cardinality(choices)=4 and array_lower(choices,1)=1),
 correct_index integer not null check(correct_index between 1 and 4),
 enabled boolean not null default false,
 check(array_position(choices,null) is null),
 check(choices[1]<>choices[2] and choices[1]<>choices[3] and choices[1]<>choices[4] and choices[2]<>choices[3] and choices[2]<>choices[4] and choices[3]<>choices[4])
);
create table if not exists public.nova_verified_quiz_attempts (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null,
 topic_id text not null,
 day_key date not null,
 expires_at timestamptz not null,
 status text not null default 'active' check(status in ('active','complete','expired')),
 next_step integer not null default 1 check(next_step between 1 and 21),
 correct_count integer not null default 0 check(correct_count between 0 and 20),
 credited_count integer not null default 0 check(credited_count between 0 and 20),
 unique(user_id,request_id)
);
create unique index if not exists nova_verified_quiz_one_active on public.nova_verified_quiz_attempts(user_id) where status='active';
create index if not exists nova_verified_quiz_attempt_day on public.nova_verified_quiz_attempts(user_id,day_key);
create table if not exists public.nova_verified_quiz_questions (
 id uuid primary key default gen_random_uuid(),
 attempt_id uuid not null references public.nova_verified_quiz_attempts(id) on delete cascade,
 step integer not null check(step between 1 and 20),
 bank_id uuid not null references public.nova_verified_quiz_bank(id),
 prompt text not null,
 choices text[] not null,
 correct_index integer not null check(correct_index between 1 and 4),
 chosen_index integer check(chosen_index between 1 and 4),
 coins_awarded integer not null default 0 check(coins_awarded in (0,5)),
 unique(attempt_id,step), unique(attempt_id,bank_id)
);
create table if not exists public.nova_verified_quiz_credits (
 user_id uuid not null references auth.users(id) on delete cascade,
 day_key date not null,
 topic_id text not null,
 bank_id uuid not null references public.nova_verified_quiz_bank(id),
 primary key(user_id,day_key,bank_id)
);
create index if not exists nova_verified_quiz_credits_topic on public.nova_verified_quiz_credits(user_id,day_key,topic_id);
create table if not exists public.nova_verified_quiz_perfect (
 user_id uuid not null references auth.users(id) on delete cascade,
 day_key date not null,
 topic_id text not null,
 attempt_id uuid not null unique references public.nova_verified_quiz_attempts(id) on delete cascade,
 primary key(user_id,day_key,topic_id)
);
alter table public.nova_verified_quiz_bank enable row level security;
alter table public.nova_verified_quiz_attempts enable row level security;
alter table public.nova_verified_quiz_questions enable row level security;
alter table public.nova_verified_quiz_credits enable row level security;
alter table public.nova_verified_quiz_perfect enable row level security;
revoke all on public.nova_verified_quiz_bank,public.nova_verified_quiz_attempts,public.nova_verified_quiz_questions,public.nova_verified_quiz_credits,public.nova_verified_quiz_perfect from public,anon,authenticated,service_role;
grant select on public.nova_verified_quiz_bank to service_role;
grant select,insert,update on public.nova_verified_quiz_attempts,public.nova_verified_quiz_questions to service_role;
grant select,insert on public.nova_verified_quiz_credits,public.nova_verified_quiz_perfect to service_role;

create or replace function public.nova_quiz_current_before_island(p_user_id uuid,p_attempt_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.nova_verified_quiz_attempts%rowtype; q public.nova_verified_quiz_questions%rowtype;
begin
 select * into a from public.nova_verified_quiz_attempts where id=p_attempt_id and user_id=p_user_id;
 if not found then return jsonb_build_object('status','unavailable'); end if;
 if a.status='complete' then return jsonb_build_object('status','complete','attempt_id',a.id,'correct_count',a.correct_count,'total',20); end if;
 if a.status<>'active' or a.expires_at<=now() or a.day_key<>timezone('America/New_York',now())::date then return jsonb_build_object('status','expired'); end if;
 select * into strict q from public.nova_verified_quiz_questions where attempt_id=a.id and step=a.next_step;
 return jsonb_build_object('status','question','attempt_id',a.id,'topic_id',a.topic_id,'question_id',q.id,'step',a.next_step,'total',20,'prompt',q.prompt,'choices',q.choices,'correct_count',a.correct_count);
end; $$;
revoke all on function public.nova_quiz_current_before_island(uuid,uuid) from public,anon,authenticated;
grant execute on function public.nova_quiz_current_before_island(uuid,uuid) to service_role;

create or replace function public.nova_quiz_answer_before_island(p_user_id uuid,p_attempt_id uuid,p_question_id uuid,p_choice integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.nova_verified_quiz_attempts%rowtype; q public.nova_verified_quiz_questions%rowtype;
 v_correct boolean; v_coins integer:=0; v_perfect integer:=0; v_count bigint; v_topic_count bigint; v_receipt jsonb; v_balance bigint;
begin
 if p_user_id is null or p_attempt_id is null or p_question_id is null or p_choice is null or p_choice not between 1 and 4 then return jsonb_build_object('status','invalid'); end if;
 select coalesce(coins,0) into v_balance from public.profiles where id=p_user_id for update;
 if not found then return jsonb_build_object('status','unavailable'); end if;
 select * into a from public.nova_verified_quiz_attempts where id=p_attempt_id and user_id=p_user_id for update;
 if not found then return jsonb_build_object('status','unavailable'); end if;
 if a.status='expired' or a.expires_at<=now() or a.day_key<>timezone('America/New_York',now())::date then return jsonb_build_object('status','expired'); end if;
 select * into q from public.nova_verified_quiz_questions where attempt_id=a.id and id=p_question_id;
 if not found then return jsonb_build_object('status','stale'); end if;
 if q.chosen_index is not null then
  if q.chosen_index<>p_choice then return jsonb_build_object('status','stale'); end if;
  return jsonb_build_object('status','duplicate','correct',q.chosen_index=q.correct_index,'coins_awarded',0,'balance',v_balance,'next',public.nova_quiz_current(p_user_id,a.id));
 end if;
 if a.status<>'active' or q.step<>a.next_step then return jsonb_build_object('status','stale'); end if;
 v_correct:=p_choice=q.correct_index;
 if v_correct then
  select count(*) into v_count from public.nova_verified_quiz_credits where user_id=p_user_id and day_key=a.day_key;
  select count(*) into v_topic_count from public.nova_verified_quiz_credits where user_id=p_user_id and day_key=a.day_key and topic_id=a.topic_id;
  if v_count<100 and v_topic_count<20 then
   insert into public.nova_verified_quiz_credits(user_id,day_key,topic_id,bank_id) values(p_user_id,a.day_key,a.topic_id,q.bank_id) on conflict do nothing;
   if found then
    v_receipt:=public.nova_wallet_record(p_user_id,'verified_quiz:'||q.id::text,'verified_quiz',5);
    if v_receipt->>'status'<>'applied' then raise exception 'Quiz ledger inconsistency'; end if;
    v_coins:=5; v_balance:=(v_receipt->>'balance')::bigint;
   end if;
  end if;
 end if;
 update public.nova_verified_quiz_questions set chosen_index=p_choice,coins_awarded=v_coins where id=q.id;
 update public.nova_verified_quiz_attempts set next_step=next_step+1,correct_count=correct_count+case when v_correct then 1 else 0 end,credited_count=credited_count+case when v_coins>0 then 1 else 0 end,status=case when next_step=20 then 'complete' else 'active' end where id=a.id returning * into a;
 if a.status='complete' and a.correct_count=20 and a.credited_count=20 then
  select count(*) into v_count from public.nova_verified_quiz_perfect where user_id=p_user_id and day_key=a.day_key;
  if v_count<5 then
   insert into public.nova_verified_quiz_perfect(user_id,day_key,topic_id,attempt_id) values(p_user_id,a.day_key,a.topic_id,a.id) on conflict do nothing;
   if found then
    v_receipt:=public.nova_wallet_record(p_user_id,'verified_quiz_perfect:'||a.id::text,'verified_quiz',50);
    if v_receipt->>'status'<>'applied' then raise exception 'Perfect quiz ledger inconsistency'; end if;
    v_perfect:=50; v_balance:=(v_receipt->>'balance')::bigint;
   end if;
  end if;
 end if;
 return jsonb_build_object('status','answered','correct',v_correct,'coins_awarded',v_coins,'perfect_bonus',v_perfect,'balance',v_balance,'next',public.nova_quiz_current(p_user_id,a.id));
end; $$;
revoke all on function public.nova_quiz_answer_before_island(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.nova_quiz_answer_before_island(uuid,uuid,uuid,integer) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Daily Quests (scripts/staging-daily-quests.sql)
-- ---------------------------------------------------------------------------
create table if not exists public.nova_daily_quest_claims (
 user_id uuid not null references auth.users(id) on delete cascade,
 day_key date not null,
 quest_id text not null check(quest_id in ('complete_quiz','quiz_correct_10','quiz_score_80','bonus')),
 coins_awarded integer not null check(coins_awarded > 0),
 primary key(user_id, day_key, quest_id)
);
alter table public.nova_daily_quest_claims enable row level security;
revoke all on public.nova_daily_quest_claims from public,anon,authenticated;
grant select,insert on public.nova_daily_quest_claims to service_role;

create or replace function public.nova_daily_quests(p_user_id uuid, p_claim text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_day date := timezone('America/New_York',now())::date;
 v_number integer := v_day - date '1970-01-01';
 v_targets integer[] := array[1+abs(v_number)%2, 5+5*(abs(v_number)%3), 1+abs(v_number/2)%2];
 v_rewards integer[] := array[15+5*(abs(v_number)%2),20+5*(abs(v_number)%3),20+5*(abs(v_number/2)%2)];
 v_ids text[] := array['complete_quiz','quiz_correct_10','quiz_score_80'];
 v_progress integer[]; v_claimed jsonb := '{}'::jsonb; v_quests jsonb := '[]'::jsonb;
 v_balance bigint; v_amount integer := 0; v_applied integer := 0; v_index integer;
 v_multiplier numeric := 1;
 v_status text := 'status'; v_result jsonb; v_all boolean := true; v_bonus boolean;
begin
 if p_user_id is null or (p_claim is not null and not p_claim=any(v_ids || array['bonus'])) then raise exception 'Invalid quest'; end if;
 -- Every claim and existing wallet operation takes this same profile lock.
 select coalesce(coins,0) into v_balance from public.profiles where id=p_user_id for update;
 if not found then raise exception 'Profile required'; end if;
 -- Only authoritative purchases can activate the existing Aetherwyrm bonus.
 if exists(select 1 from public.purchases where user_id=p_user_id and item_id='companion:aetherwyrm') then v_multiplier := 1.2; end if;
 for v_index in 1..3 loop v_rewards[v_index] := round(v_rewards[v_index]*v_multiplier); end loop;
 -- Only trusted, server-graded attempts count. Legacy quiz_results and local
 -- progress are intentionally not financial authority.
 select array[count(*) filter(where status='complete'),coalesce(sum(correct_count),0),count(*) filter(where status='complete' and correct_count>=16)]::integer[]
 into v_progress from public.nova_verified_quiz_attempts where user_id=p_user_id and day_key=v_day;
 for v_index in 1..3 loop
  v_all := v_all and v_progress[v_index]>=v_targets[v_index];
 end loop;
 if p_claim is not null then
  if exists(select 1 from public.nova_daily_quest_claims where user_id=p_user_id and day_key=v_day and quest_id=p_claim) then v_status := 'duplicate';
  else
   v_index := array_position(v_ids,p_claim);
   if (p_claim='bonus' and v_all) or (v_index is not null and v_progress[v_index]>=v_targets[v_index]) then
    v_amount := case when p_claim='bonus' then round(40*v_multiplier)::integer else v_rewards[v_index] end;
    v_result := public.nova_wallet_record(p_user_id,'daily-quest:'||p_user_id::text||':'||v_day::text||':'||p_claim,'verified_reward',v_amount);
    if v_result->>'status'<>'applied' then raise exception 'Quest wallet conflict'; end if;
    insert into public.nova_daily_quest_claims(user_id,day_key,quest_id,coins_awarded) values(p_user_id,v_day,p_claim,v_amount);
    v_balance := (v_result->>'balance')::bigint; v_applied := v_amount; v_status := 'applied';
   else v_status := 'incomplete'; end if;
  end if;
 end if;
 for v_index in 1..3 loop
  v_quests := v_quests || jsonb_build_array(jsonb_build_object('id',v_ids[v_index],'target',v_targets[v_index], 'rewardCoins',v_rewards[v_index], 'progress',least(v_targets[v_index],v_progress[v_index]), 'claimed',exists(select 1 from public.nova_daily_quest_claims where user_id=p_user_id and day_key=v_day and quest_id=v_ids[v_index])));
 end loop;
 select exists(select 1 from public.nova_daily_quest_claims where user_id=p_user_id and day_key=v_day and quest_id='bonus') into v_bonus;
 return jsonb_build_object('status',v_status,'dateKey',v_day::text,'coins_awarded',v_applied,'balance',v_balance,'quests',v_quests,'bonusClaimed',v_bonus,'bonusRewardCoins',round(40*v_multiplier)::integer);
end; $$;
revoke all on function public.nova_daily_quests(uuid,text) from public,anon,authenticated;
grant execute on function public.nova_daily_quests(uuid,text) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Verified coin shop: catalog, daily offer, buy (verified-coin-redemption*.sql)
-- ---------------------------------------------------------------------------
create table if not exists public.nova_wallet_catalog (
 item_id text primary key, coin_price bigint not null check(coin_price>0), enabled boolean not null default false
);
alter table public.nova_wallet_catalog add column if not exists aliases text[] not null default '{}';
alter table public.nova_wallet_catalog add column if not exists grant_ids text[] not null default '{}';
alter table public.nova_wallet_catalog add column if not exists deal boolean not null default false;
alter table public.nova_wallet_catalog enable row level security;
revoke all on public.nova_wallet_catalog from public,anon,authenticated;
grant select on public.nova_wallet_catalog to service_role;
grant select,insert on public.purchases to service_role;

create or replace function public.nova_wallet_offer(p_user_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select coalesce((
  select jsonb_build_object('status','offer','itemId',c.item_id,'originalCoinPrice',c.coin_price,
    'discountedCoinPrice',round(c.coin_price*.75),'dateKey',timezone('America/New_York',now())::date)
  from public.nova_wallet_catalog c where c.enabled and c.deal
    and not exists(select 1 from public.purchases p where p.user_id=p_user_id and p.item_id=any(c.aliases||array[c.item_id]))
  order by md5(timezone('America/New_York',now())::date::text || ':' || c.item_id),c.item_id limit 1
 ),'{"status":"none"}'::jsonb);
$$;
revoke all on function public.nova_wallet_offer(uuid) from public,anon,authenticated;
grant execute on function public.nova_wallet_offer(uuid) to service_role;

create or replace function public.nova_wallet_buy(p_user_id uuid,p_item_id text,p_max_coins bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.nova_wallet_catalog%rowtype; balance bigint; price bigint; offer jsonb; receipt jsonb; grant_id text;
begin
 if p_user_id is null or p_max_coins is null or p_max_coins not between 1 and 2147483647 then raise exception 'Invalid purchase'; end if;
 select coalesce(coins,0) into balance from public.profiles where id=p_user_id for update;
 if not found then raise exception 'Profile required'; end if;
 select * into c from public.nova_wallet_catalog where item_id=p_item_id and enabled;
 if not found then return jsonb_build_object('status','unavailable','balance',balance); end if;
 if exists(select 1 from public.purchases where user_id=p_user_id and item_id=any(c.aliases||array[c.item_id])) then
  return jsonb_build_object('status','owned','balance',balance);
 end if;
 offer:=public.nova_wallet_offer(p_user_id);
 price:=case when offer->>'itemId'=p_item_id then (offer->>'discountedCoinPrice')::bigint else c.coin_price end;
 if price>p_max_coins then return jsonb_build_object('status','price_changed','balance',balance); end if;
 receipt:=public.nova_wallet_record(p_user_id,'coin_shop:'||p_user_id::text||':'||p_item_id,'coin_shop',-price);
 if receipt->>'status'='insufficient' then return receipt; end if;
 if receipt->>'status'<>'applied' then raise exception 'Coin shop ledger conflict'; end if;
 for grant_id in select distinct unnest(c.grant_ids||array[c.item_id]) loop
  insert into public.purchases(user_id,item_id,source) values(p_user_id,grant_id,'coins') on conflict do nothing;
 end loop;
 return receipt||jsonb_build_object('item_id',p_item_id);
end; $$;
revoke all on function public.nova_wallet_buy(uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.nova_wallet_buy(uuid,text,bigint) to service_role;
do $$ begin
 if to_regprocedure('public.nova_wallet_buy(uuid,text)') is not null then
  execute 'revoke execute on function public.nova_wallet_buy(uuid,text) from public,anon,authenticated,service_role';
 end if;
end $$;

insert into public.nova_wallet_catalog(item_id,coin_price,enabled,aliases,grant_ids,deal) values
('cursor:glow',3000,true,array['cursor_glow','cursor:glow']::text[],array['cursor:glow']::text[],true),
('cursor:orb',3000,true,array['cursor_orb','cursor:orb']::text[],array['cursor:orb']::text[],true),
('cursor:star-trail',3000,true,array['cursor_star_trail','cursor:star-trail','cursor:star_trail']::text[],array['cursor:star-trail']::text[],true),
('theme:neon',6000,true,array['theme_neon','theme:neon']::text[],array['theme:neon']::text[],true),
('theme:starry',6000,true,array['theme_starry','theme:starry']::text[],array['theme:starry']::text[],true),
('theme:pink',6000,true,array['theme_pink','theme:pink']::text[],array['theme:pink']::text[],true),
('theme:dark',6000,true,array['theme_dark','theme:dark']::text[],array['theme:dark']::text[],true),
('theme:mint',6000,true,array['theme_mint','theme:mint']::text[],array['theme:mint']::text[],true),
('theme:glitter',6000,true,array['theme_glitter','theme:glitter']::text[],array['theme:glitter']::text[],true),
('theme:blackgold',6000,true,array['theme_black_gold','theme:blackgold','theme_blackgold']::text[],array['theme:blackgold']::text[],true),
('theme:crimson',6000,true,array['theme_crimson','theme:crimson','theme_crimson_dream']::text[],array['theme:crimson']::text[],true),
('theme:emerald',6000,true,array['theme_emerald','theme:emerald','theme_emerald_wave']::text[],array['theme:emerald']::text[],true),
('theme:neonpurple',6000,true,array['theme_neon_purple','theme:neonpurple','theme_neonpurple']::text[],array['theme:neonpurple']::text[],true),
('theme:silver',6000,true,array['theme_silver','theme:silver','theme_silver_frost']::text[],array['theme:silver']::text[],true),
('companion:nova-bunny',1000,true,array['companion:nova_bunny','companion_nova_bunny_1','companion_nova_bunny']::text[],array[]::text[],false),
('companion:balloons',1000,true,array['companion:balloons','companion_balloons']::text[],array[]::text[],false),
('companion:hearts',1000,true,array['companion:hearts','companion_hearts']::text[],array[]::text[],false),
('companion:sleepy-moon',1000,true,array['companion:sleepy_moon','companion_sleepy_moon']::text[],array[]::text[],false),
('companion:star-blow',1000,true,array['companion:star_blow','companion_star_blow']::text[],array[]::text[],false),
('companion:star-explode',1000,true,array['companion:star_explode','companion_star_explode']::text[],array[]::text[],false),
('companion:star-throw',1000,true,array['companion:star_throw','companion_star_throw']::text[],array[]::text[],false),
('companion:party-3d',1000,true,array['companion:party_3d','companion_party_3d']::text[],array[]::text[],false),
('companion:party-3d-2',1000,true,array['companion:party_3d_2','companion_party_3d_2']::text[],array[]::text[],false),
('companion:coins-rain',1000,true,array['companion:coins_rain','companion_coins_rain']::text[],array[]::text[],false),
('companion:reading-buddy',1000,true,array['companion:reading_buddy','companion_reading_buddy']::text[],array[]::text[],false)
on conflict(item_id) do update set coin_price=excluded.coin_price,enabled=excluded.enabled,aliases=excluded.aliases,grant_ids=excluded.grant_ids,deal=excluded.deal;

-- ---------------------------------------------------------------------------
-- 6. Island XP from verified quizzes (scripts/verified-quiz-island-xp.sql)
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists island_xp bigint default 0;
alter table public.profiles add column if not exists island_level integer default 1;
grant update(island_xp,island_level,updated_at) on public.profiles to service_role;
revoke trigger on public.profiles from public,anon,authenticated;
create or replace function public.nova_protect_quiz_island_xp()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if current_user in ('anon','authenticated') then
  if TG_OP='UPDATE' then
   if new.island_xp is distinct from old.island_xp or new.island_level is distinct from old.island_level then
    raise exception 'Island progress requires a verified operation' using errcode='42501';
   end if;
  elsif coalesce(new.island_xp,0)<>0 or coalesce(new.island_level,1)<>1 then
   raise exception 'Island progress requires a verified operation' using errcode='42501';
  end if;
 end if;
 return new;
end; $$;
revoke all on function public.nova_protect_quiz_island_xp() from public,anon,authenticated;
-- NOT attached in production yet: builds 105, 106 and 107 decide Island
-- authority with usesAuthoritativeIslandProgress(), which is true only for the
-- staging project, so against production they still write island_xp/level
-- directly and this trigger would make every Island save fail with 42501.
-- Attach it after a client that treats production as authoritative ships:
--   create trigger nova_protect_quiz_island_xp before insert or update on public.profiles
--     for each row execute function public.nova_protect_quiz_island_xp();
-- No "drop trigger if exists" here on purpose: once the trigger is attached by
-- that later migration, re-running this file must not detach it.

create table if not exists public.nova_quiz_island_xp (
 attempt_id uuid primary key references public.nova_verified_quiz_attempts(id) on delete cascade,
 xp integer not null check(xp between 0 and 90)
);
alter table public.nova_quiz_island_xp enable row level security;
revoke all on public.nova_quiz_island_xp from public,anon,authenticated;
grant select, insert, update on public.nova_quiz_island_xp to service_role;

create or replace function public.nova_quiz_current(p_user_id uuid,p_attempt_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare reply jsonb;
begin
 reply:=public.nova_quiz_current_before_island(p_user_id,p_attempt_id);
 if reply->>'status' in ('question','complete') then
  return reply||jsonb_build_object('island_quiz_xp',coalesce((select x.xp from public.nova_quiz_island_xp x where x.attempt_id=p_attempt_id),0));
 end if;
 return reply;
end; $$;

create or replace function public.nova_claim_quiz_reward(p_user_id uuid,p_attempt_id uuid,p_question_id uuid,p_choice integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare reply jsonb; xp numeric; island_level_value integer; earned integer:=0; correct integer; total integer; b numeric; k numeric;
begin
 -- Legacy clients wrote Island progress directly; repair out-of-range values
 -- instead of failing the learner's quiz answer.
 update public.profiles
    set island_level=greatest(coalesce(island_level,1),1), island_xp=greatest(coalesce(island_xp,0),0)
  where id=p_user_id
    and (island_level is null or island_level<1 or island_xp is null or island_xp<0);
 select island_xp,island_level into xp,island_level_value
 from public.profiles where id=p_user_id for update;
 if not found then return jsonb_build_object('status','unavailable'); end if;
 reply:=public.nova_quiz_answer_before_island(p_user_id,p_attempt_id,p_question_id,p_choice);
 if reply->>'status' not in ('answered','duplicate') then return reply; end if;
 if reply->>'status'='answered' then
  if (reply->>'correct')::boolean then earned:=2; end if;
  if reply->'next'->>'status'='complete' then
   correct:=(reply->'next'->>'correct_count')::integer;
   earned:=earned+2*correct+case when correct=20 then 10 when correct>=18 then 6 when correct>=16 then 4 else 0 end;
  end if;
  if earned>0 then
   -- Level L needs 150+(L-1)*50 = 50L+100 XP, so k level-ups from level L cost
   -- sum(50(L+i)+100, i<k) = 25k^2 + (50L+75)k. Solve for the largest k that
   -- the XP covers: closed form, then integer fix-ups for rounding. numeric
   -- throughout, so a saved XP near the bigint maximum cannot overflow.
   xp:=xp+earned;
   b:=50*island_level_value::numeric+75;
   k:=greatest(floor((-b+sqrt(b*b+100*xp))/50),0);
   while 25*(k+1)*(k+1)+b*(k+1)<=xp loop k:=k+1; end loop;
   while k>0 and 25*k*k+b*k>xp loop k:=k-1; end loop;
   xp:=xp-(25*k*k+b*k);
   island_level_value:=least(island_level_value::numeric+k,2147483647)::integer;
   update public.profiles set island_xp=xp::bigint,island_level=island_level_value,updated_at=now() where id=p_user_id;
   insert into public.nova_quiz_island_xp(attempt_id,xp) values(p_attempt_id,earned)
    on conflict(attempt_id) do update set xp=nova_quiz_island_xp.xp+excluded.xp;
  end if;
 end if;
 select coalesce((select x.xp from public.nova_quiz_island_xp x where x.attempt_id=p_attempt_id),0) into total;
 return jsonb_set(reply,'{next}',(reply->'next')||jsonb_build_object('island_quiz_xp',total));
end; $$;
revoke all on function public.nova_quiz_current(uuid,uuid), public.nova_claim_quiz_reward(uuid,uuid,uuid,integer)
 from public,anon,authenticated;
grant execute on function public.nova_quiz_current(uuid,uuid), public.nova_claim_quiz_reward(uuid,uuid,uuid,integer) to service_role;

-- nova_begin_verified_quiz returns through the public nova_quiz_current wrapper.
create or replace function public.nova_begin_verified_quiz(p_user_id uuid,p_topic_id text,p_request_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.nova_verified_quiz_attempts%rowtype; v_day date:=timezone('America/New_York',now())::date; v_count bigint;
begin
 if p_user_id is null or p_request_id is null or p_topic_id is null or p_topic_id !~ '^[a-z0-9_-]{1,100}$' then return jsonb_build_object('status','invalid'); end if;
 perform 1 from public.profiles where id=p_user_id for update;
 if not found then return jsonb_build_object('status','unavailable'); end if;
 select * into a from public.nova_verified_quiz_attempts where user_id=p_user_id and request_id=p_request_id;
 if found then
  if a.topic_id<>p_topic_id then return jsonb_build_object('status','invalid'); end if;
  return public.nova_quiz_current(p_user_id,a.id);
 end if;
 update public.nova_verified_quiz_attempts set status='expired' where user_id=p_user_id and status='active' and (expires_at<=now() or day_key<>v_day);
 select * into a from public.nova_verified_quiz_attempts where user_id=p_user_id and status='active';
 if found then return jsonb_build_object('status','active_attempt','attempt_id',a.id,'topic_id',a.topic_id); end if;
 select count(*) into v_count from public.nova_verified_quiz_attempts where user_id=p_user_id and day_key=v_day;
 if v_count>=20 then return jsonb_build_object('status','attempt_limit'); end if;
 select count(*) into v_count from public.nova_verified_quiz_bank where topic_id=p_topic_id and enabled;
 if v_count<20 then return jsonb_build_object('status','unavailable'); end if;
 insert into public.nova_verified_quiz_attempts(user_id,request_id,topic_id,day_key,expires_at)
 values(p_user_id,p_request_id,p_topic_id,v_day,now()+interval '45 minutes') returning * into a;
 insert into public.nova_verified_quiz_questions(attempt_id,step,bank_id,prompt,choices,correct_index)
 select a.id,row_number() over(order by s.sort_order)::integer,s.id,s.prompt,c.shuffled,array_position(c.shuffled,s.choices[s.correct_index])
 from (select b.*,random() as sort_order from public.nova_verified_quiz_bank b where b.topic_id=p_topic_id and b.enabled order by sort_order limit 20) s
 cross join lateral (select array_agg(opt order by random()) as shuffled from unnest(s.choices) opt) c;
 return public.nova_quiz_current(p_user_id,a.id);
end; $$;
revoke all on function public.nova_begin_verified_quiz(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.nova_begin_verified_quiz(uuid,text,uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Night Studio recall reward (scripts/verified-night-studio.sql)
-- ---------------------------------------------------------------------------
create or replace function public.nova_night_studio_reward(p_user_id uuid,p_lesson_id text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare receipt jsonb; event text;
begin
 if p_user_id is null or p_lesson_id is null or p_lesson_id !~ '^[a-z0-9-]{1,60}$' then raise exception 'Invalid lesson'; end if;
 event := 'night_studio:' || p_user_id::text || ':' || p_lesson_id;
 -- A retry after the first transaction committed remains valid even if the
 -- learner subsequently deleted the original note.
 if not exists(select 1 from public.transactions where event_key=event and user_id=p_user_id) and
    not exists(select 1 from public.journal_notes where user_id=p_user_id and id='night-studio-'||p_lesson_id) then
   return jsonb_build_object('status','note_pending');
 end if;
 receipt := public.nova_wallet_record(p_user_id,event,'verified_reward',8);
 return receipt || jsonb_build_object('lesson_id',p_lesson_id);
end; $$;
revoke all on function public.nova_night_studio_reward(uuid,text) from public,anon,authenticated;
grant execute on function public.nova_night_studio_reward(uuid,text) to service_role;

-- ---------------------------------------------------------------------------
-- 8. Daily login reward (called directly by the 2.0 client; missing in prod)
-- ---------------------------------------------------------------------------
create table if not exists public.nova_daily_login_claims (
 user_id uuid not null references auth.users(id) on delete cascade,
 day_key date not null,
 coins_awarded integer not null check(coins_awarded in (5,20)),
 primary key(user_id,day_key)
);
alter table public.nova_daily_login_claims enable row level security;
revoke all on public.nova_daily_login_claims from public,anon,authenticated;
create or replace function public.nova_claim_daily_login()
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_day date:=(pg_catalog.timezone('America/New_York',pg_catalog.now()))::date; v_count bigint; v_amount integer; v_balance bigint; v_receipt jsonb;
begin
 if v_uid is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then raise exception 'Registered account required' using errcode='42501'; end if;
 select coalesce(coins,0) into v_balance from public.profiles where id=v_uid for update;
 if not found then raise exception 'Profile required'; end if;
 if exists(select 1 from public.nova_daily_login_claims where user_id=v_uid and day_key=v_day) then return jsonb_build_object('awarded',false,'coins_awarded',0,'balance',v_balance); end if;
 select count(*) into v_count from public.nova_daily_login_claims where user_id=v_uid;
 v_amount:=case when (v_count+1)%7=0 then 20 else 5 end;
 v_receipt:=public.nova_wallet_record(v_uid,'daily_login:'||v_uid::text||':'||v_day::text,'daily_login',v_amount);
 if v_receipt->>'status'<>'applied' then raise exception 'Daily ledger inconsistency'; end if;
 insert into public.nova_daily_login_claims(user_id,day_key,coins_awarded) values(v_uid,v_day,v_amount);
 return jsonb_build_object('awarded',true,'coins_awarded',v_amount,'balance',v_receipt->'balance');
end; $$;
revoke all on function public.nova_claim_daily_login() from public,anon,authenticated;
grant execute on function public.nova_claim_daily_login() to authenticated;

commit;
