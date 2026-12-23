-- Companion interactions: bond, hint tokens, Axolotl shield charges, and cosmetics.
-- Apply only through the normal migration path. Do not run this against production from a client.
-- Authenticated clients can read their own rows. They cannot insert, update, or call these functions.
-- The backend calls them as service_role with the user id taken from a verified access token.

begin;

-- Production already stores these as integers (shield default 1, hint default 0).
-- IF NOT EXISTS leaves an existing column, its default, and current values alone.
-- companion_hint_day is the only one of these that production does not have yet.
alter table public.profiles add column if not exists companion_shield_charges integer not null default 1;
alter table public.profiles add column if not exists companion_hint_tokens integer not null default 0;
alter table public.profiles add column if not exists companion_hint_day date;
alter table public.profiles add column if not exists companion_shield_last_used_at timestamptz;
alter table public.profiles add column if not exists companion_hint_last_grant_at timestamptz;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'coins'
  ) then
    alter table public.profiles add column coins bigint not null default 0;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'purchases'
  ) then
    alter table public.profiles add column purchases jsonb not null default '{}'::jsonb;
  end if;
end $$;

alter table public.profiles drop constraint if exists profiles_companion_shield_charges_check;
alter table public.profiles add constraint profiles_companion_shield_charges_check
  check (companion_shield_charges between 0 and 1);
alter table public.profiles drop constraint if exists profiles_companion_hint_tokens_check;
alter table public.profiles add constraint profiles_companion_hint_tokens_check
  check (companion_hint_tokens between 0 and 1);

comment on column public.profiles.companion_shield_charges is
  'Server-owned Axolotl shield. 1 is charged, 0 is spent. Clients cannot update it.';
comment on column public.profiles.companion_hint_tokens is
  'Server-owned daily hint. At most one. Clients cannot update it or choose the hint text.';

revoke update (
  companion_shield_charges, companion_hint_tokens, companion_hint_day,
  companion_shield_last_used_at, companion_hint_last_grant_at
) on public.profiles from public, anon, authenticated;
grant select (
  companion_shield_charges, companion_hint_tokens, companion_hint_day,
  companion_shield_last_used_at, companion_hint_last_grant_at
) on public.profiles to authenticated;
grant select, update on public.profiles to service_role;

-- Security invoker so current_user is the role that issued the UPDATE.
-- A security definer function would see its owner here and the check would never fire.
-- Server functions that are security definer still run as their owner, so they can
-- change these columns. Direct authenticated and anon updates cannot.
create or replace function public.protect_companion_authority()
returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.companion_hint_tokens is distinct from old.companion_hint_tokens
       or new.companion_shield_charges is distinct from old.companion_shield_charges
       or new.companion_hint_day is distinct from old.companion_hint_day
       or new.companion_shield_last_used_at is distinct from old.companion_shield_last_used_at
       or new.companion_hint_last_grant_at is distinct from old.companion_hint_last_grant_at then
      raise exception 'Companion rewards are server-owned';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.protect_companion_authority() from public, anon, authenticated;

drop trigger if exists protect_companion_authority on public.profiles;
create trigger protect_companion_authority
  before update on public.profiles
  for each row execute function public.protect_companion_authority();

create table if not exists public.companion_friendship (
  user_id uuid not null references public.profiles(id) on delete cascade,
  companion_id text not null,
  points integer not null default 0 check (points between 0 and 120),
  updated_at timestamptz not null default now(),
  primary key (user_id, companion_id)
);

create table if not exists public.companion_friendship_daily (
  user_id uuid not null references public.profiles(id) on delete cascade,
  companion_id text not null,
  day date not null,
  taps integer not null default 0 check (taps >= 0 and taps <= 8),
  pets integer not null default 0 check (pets >= 0 and pets <= 2),
  activities integer not null default 0 check (activities >= 0 and activities <= 5),
  primary key (user_id, companion_id, day)
);

alter table public.companion_friendship enable row level security;
alter table public.companion_friendship force row level security;
alter table public.companion_friendship_daily enable row level security;
alter table public.companion_friendship_daily force row level security;

revoke all on public.companion_friendship, public.companion_friendship_daily from public, anon, authenticated;
grant select on public.companion_friendship, public.companion_friendship_daily to authenticated;
grant select, insert, update, delete on public.companion_friendship, public.companion_friendship_daily to service_role;

drop policy if exists companion_friendship_owner_read on public.companion_friendship;
create policy companion_friendship_owner_read on public.companion_friendship
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists companion_friendship_daily_owner_read on public.companion_friendship_daily;
create policy companion_friendship_daily_owner_read on public.companion_friendship_daily
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- Final account erasure. Archive finish numbers stay occupied. Every delete is
-- skipped when that table is absent, and runs once the chain has created it.
create or replace function public.nova_erase_account_data(p_owner uuid) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if p_owner is null then raise exception 'Account owner required'; end if;
  if pg_catalog.to_regclass('public.nova_ask_write_receipts') is not null then
    delete from public.nova_ask_write_receipts where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.nova_ai_consents') is not null then
    delete from public.nova_ai_consents where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.ai_memory_summaries') is not null then
    delete from public.ai_memory_summaries where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.ask_messages') is not null then
    delete from public.ask_messages where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.transactions') is not null then
    delete from public.transactions where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.companion_friendship_daily') is not null then
    delete from public.companion_friendship_daily where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.companion_friendship') is not null then
    delete from public.companion_friendship where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.journal_notes') is not null then
    delete from public.journal_notes where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.journal_mutation_cursors') is not null then
    delete from public.journal_mutation_cursors where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.nova_archive_verification') is not null then
    delete from public.nova_archive_verification where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.username_change_history') is not null then
    delete from public.username_change_history where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.parent_corner_pins') is not null then
    delete from public.parent_corner_pins where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.economy_streak_state') is not null then
    delete from public.economy_streak_state where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.profiles') is not null then
    delete from public.profiles where id = p_owner;
  end if;
  return true;
end;
$$;

revoke all on function public.nova_erase_account_data(uuid) from public, anon, authenticated;
grant execute on function public.nova_erase_account_data(uuid) to service_role;

create or replace function public.nova_record_companion_bond(
  p_user_id uuid, p_companion_id text, p_kind text
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_canon text;
  v_purchases jsonb;
  v_owned boolean := false;
  v_points integer := 0;
  v_day date := (timezone('America/New_York', now()))::date;
  v_taps integer := 0;
  v_pets integer := 0;
  v_activities integer := 0;
  v_earned integer := 0;
  v_weight integer := 0;
  v_cap integer := 0;
  v_add integer := 0;
  v_level integer := 1;
begin
  if p_user_id is null then raise exception 'Account owner required'; end if;
  v_canon := case replace(lower(coalesce(p_companion_id, '')), '-', '_')
    when 'companion:nova_bunny' then 'companion:nova_bunny'
    when 'companion:balloons' then 'companion:balloons'
    when 'companion:hearts' then 'companion:hearts'
    when 'companion:sleepy_moon' then 'companion:sleepy_moon'
    when 'companion:star_blow' then 'companion:star_blow'
    when 'companion:star_explode' then 'companion:star_explode'
    when 'companion:star_throw' then 'companion:star_throw'
    when 'companion:party_3d' then 'companion:party_3d'
    when 'companion:party_3d_2' then 'companion:party_3d_2'
    when 'companion:coins_rain' then 'companion:coins_rain'
    when 'companion:reading_buddy' then 'companion:reading_buddy'
    else null end;
  if v_canon is null or p_kind not in ('tap', 'pet', 'activity') then
    return jsonb_build_object('status', 'invalid', 'points', 0, 'level', 1, 'awarded', 0);
  end if;

  select coalesce(purchases, '{}'::jsonb) into v_purchases
  from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Profile required'; end if;

  v_owned := v_purchases ? v_canon or v_purchases ? replace(v_canon, '_', '-');
  if pg_catalog.to_regclass('public.purchases') is not null then
    begin
      execute 'select exists(select 1 from public.purchases where user_id = $1 and replace(item_id, ''-'', ''_'') = $2)'
        into v_owned using p_user_id, v_canon;
    exception
      when undefined_column then
        v_owned := false;
    end;
    v_owned := v_owned or v_purchases ? v_canon or v_purchases ? replace(v_canon, '_', '-');
  end if;
  if not v_owned then
    return jsonb_build_object('status', 'not_owned', 'points', 0, 'level', 1, 'awarded', 0);
  end if;

  insert into public.companion_friendship(user_id, companion_id, points)
  values (p_user_id, v_canon, 0)
  on conflict (user_id, companion_id) do nothing;
  select points into v_points from public.companion_friendship
  where user_id = p_user_id and companion_id = v_canon for update;

  insert into public.companion_friendship_daily(user_id, companion_id, day)
  values (p_user_id, v_canon, v_day)
  on conflict (user_id, companion_id, day) do nothing;
  select taps, pets, activities into v_taps, v_pets, v_activities
  from public.companion_friendship_daily
  where user_id = p_user_id and companion_id = v_canon and day = v_day
  for update;

  v_earned := least(10, v_taps + v_pets * 3 + v_activities * 2);
  v_weight := case p_kind when 'tap' then 1 when 'pet' then 3 else 2 end;
  v_cap := case p_kind when 'tap' then 8 when 'pet' then 2 else 5 end;
  if v_points >= 120 or v_earned >= 10 or
     (p_kind = 'tap' and v_taps >= v_cap) or
     (p_kind = 'pet' and v_pets >= v_cap) or
     (p_kind = 'activity' and v_activities >= v_cap) then
    v_level := case when v_points >= 120 then 6 when v_points >= 75 then 5 when v_points >= 40 then 4
      when v_points >= 20 then 3 when v_points >= 8 then 2 else 1 end;
    return jsonb_build_object('status', 'capped', 'points', v_points, 'level', v_level, 'awarded', 0);
  end if;

  v_add := least(v_weight, 10 - v_earned, 120 - v_points);
  update public.companion_friendship
  set points = v_points + v_add, updated_at = now()
  where user_id = p_user_id and companion_id = v_canon;
  update public.companion_friendship_daily
  set taps = taps + case when p_kind = 'tap' then 1 else 0 end,
      pets = pets + case when p_kind = 'pet' then 1 else 0 end,
      activities = activities + case when p_kind = 'activity' then 1 else 0 end
  where user_id = p_user_id and companion_id = v_canon and day = v_day;
  v_points := v_points + v_add;
  v_level := case when v_points >= 120 then 6 when v_points >= 75 then 5 when v_points >= 40 then 4
    when v_points >= 20 then 3 when v_points >= 8 then 2 else 1 end;
  return jsonb_build_object('status', 'applied', 'points', v_points, 'level', v_level, 'awarded', v_add);
end;
$$;

revoke all on function public.nova_record_companion_bond(uuid, text, text) from public, anon, authenticated;
grant execute on function public.nova_record_companion_bond(uuid, text, text) to service_role;

create or replace function public.nova_companion_claim_hint(p_user_id uuid, p_source text)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_day date := (timezone('America/New_York', now()))::date;
  v_tokens smallint := 0;
  v_hint_day date;
  v_points integer := 0;
  v_purchases jsonb;
  v_legendary boolean := false;
  v_eligible boolean := false;
begin
  if p_user_id is null or p_source not in ('best_friend', 'legendary_quest') then
    raise exception 'Invalid hint claim';
  end if;
  select companion_hint_tokens, companion_hint_day, coalesce(purchases, '{}'::jsonb)
    into v_tokens, v_hint_day, v_purchases
  from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Profile required'; end if;

  select coalesce(max(points), 0) into v_points
  from public.companion_friendship where user_id = p_user_id;
  v_legendary := position('mecha_owl' in lower(v_purchases::text)) > 0
    or position('chrono_fox' in lower(v_purchases::text)) > 0
    or position('celestra' in lower(v_purchases::text)) > 0
    or position('axolotl' in lower(v_purchases::text)) > 0
    or position('astral_nova' in lower(v_purchases::text)) > 0
    or position('aetherwyrm' in lower(v_purchases::text)) > 0;
  v_eligible := (p_source = 'best_friend' and v_points >= 75)
    or (p_source = 'legendary_quest' and v_legendary);
  if not v_eligible then
    return jsonb_build_object('status', 'ineligible', 'tokens', v_tokens);
  end if;
  if v_tokens >= 1 then
    return jsonb_build_object('status', 'ready', 'tokens', 1);
  end if;
  -- One grant per Eastern day, whether it came from Best Friend or a legendary quest bonus.
  if v_hint_day = v_day then
    return jsonb_build_object('status', 'spent', 'tokens', 0);
  end if;
  update public.profiles
  set companion_hint_tokens = 1, companion_hint_day = v_day
  where id = p_user_id;
  return jsonb_build_object('status', 'granted', 'tokens', 1);
end;
$$;

revoke all on function public.nova_companion_claim_hint(uuid, text) from public, anon, authenticated;
grant execute on function public.nova_companion_claim_hint(uuid, text) to service_role;

create or replace function public.nova_companion_spend_hint(p_user_id uuid, p_kind text)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_tokens smallint := 0;
  v_day date := (timezone('America/New_York', now()))::date;
  v_hint text;
begin
  if p_user_id is null or p_kind not in ('riddle', 'quest', 'quiz') then
    raise exception 'Invalid hint';
  end if;
  select companion_hint_tokens into v_tokens
  from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Profile required'; end if;
  if v_tokens < 1 then
    return jsonb_build_object('status', 'insufficient', 'tokens', 0, 'hint', '');
  end if;

  if p_kind = 'riddle' then
    v_hint := 'Read the riddle for a double meaning. This hint does not contain the answer.';
  elsif p_kind = 'quiz' then
    v_hint := 'Reread the question before the choices. This hint does not remove or reveal a choice.';
  else
    -- Quest claims live in the staging daily-quest script, not in production.
    -- The hint stays generic so this migration does not require that table.
    v_hint := 'Finish the Daily Quest that is closest to done. This hint does not reveal an answer.';
  end if;

  update public.profiles
  set companion_hint_tokens = 0, companion_hint_day = v_day
  where id = p_user_id;
  return jsonb_build_object('status', 'spent', 'tokens', 0, 'hint', v_hint);
end;
$$;

revoke all on function public.nova_companion_spend_hint(uuid, text) from public, anon, authenticated;
grant execute on function public.nova_companion_spend_hint(uuid, text) to service_role;

-- Add the cosmetic uniqueness guard only when production has no duplicate pairs.
-- The purchase write below does not require the index.
do $$
begin
  if pg_catalog.to_regclass('public.purchases') is null then
    return;
  end if;
  if exists (
    select 1
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'purchases_user_item_uidx'
  ) then
    return;
  end if;
  if exists (
    select 1 from public.purchases
    group by user_id, item_id
    having count(*) > 1
  ) then
    raise notice 'purchases_user_item_uidx skipped: duplicate (user_id, item_id) rows exist';
    return;
  end if;
  execute 'create unique index purchases_user_item_uidx on public.purchases (user_id, item_id)';
exception
  when undefined_column then
    raise notice 'purchases_user_item_uidx skipped: purchases has no user_id and item_id';
end $$;

create or replace function public.nova_buy_companion_cosmetic(p_user_id uuid, p_item_id text)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_price bigint;
  v_balance bigint;
  v_purchases jsonb;
begin
  if p_user_id is null then raise exception 'Account owner required'; end if;
  v_price := case p_item_id
    when 'cosmetic:aurora-burst' then 250
    when 'cosmetic:night-keepsake' then 250
    when 'cosmetic:satellite-banner' then 400
    else null end;
  if v_price is null then
    return jsonb_build_object('status', 'unavailable', 'balance', 0, 'item_id', coalesce(p_item_id, ''));
  end if;

  select coalesce(coins, 0), coalesce(purchases, '{}'::jsonb)
    into v_balance, v_purchases
  from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Profile required'; end if;
  if v_purchases ? p_item_id then
    return jsonb_build_object('status', 'owned', 'balance', v_balance, 'item_id', p_item_id);
  end if;
  if v_balance < v_price then
    return jsonb_build_object('status', 'insufficient', 'balance', v_balance, 'item_id', p_item_id);
  end if;

  update public.profiles
  set coins = v_balance - v_price,
      purchases = v_purchases || jsonb_build_object(p_item_id, true)
  where id = p_user_id;
  if pg_catalog.to_regclass('public.purchases') is not null then
    execute $q$
      insert into public.purchases(user_id, item_id, source)
      select $1, $2, 'coins'
      where not exists (
        select 1 from public.purchases existing
        where existing.user_id = $1 and existing.item_id = $2
      )
    $q$ using p_user_id, p_item_id;
  end if;
  return jsonb_build_object('status', 'applied', 'balance', v_balance - v_price, 'item_id', p_item_id);
exception
  when unique_violation then
    return jsonb_build_object('status', 'owned', 'balance', v_balance, 'item_id', p_item_id);
end;
$$;

revoke all on function public.nova_buy_companion_cosmetic(uuid, text) from public, anon, authenticated;
grant execute on function public.nova_buy_companion_cosmetic(uuid, text) to service_role;

create or replace function public.sync_companion_shield_from_streak()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_owned boolean := false;
begin
  select position('axolotl' in lower(coalesce(purchases::text, ''))) > 0
    into v_owned from public.profiles where id = new.user_id;
  update public.profiles
  set companion_shield_charges = case
    when coalesce(v_owned, false) and new.axolotl_last_used is null then 1
    else 0 end
  where id = new.user_id;
  return new;
end;
$$;

revoke all on function public.sync_companion_shield_from_streak() from public, anon, authenticated, service_role;

-- Create the trigger only. Do not update existing streak rows: that would
-- rewrite every account's shield through sync_companion_shield_from_streak.
do $$
begin
  if pg_catalog.to_regclass('public.economy_streak_state') is not null
     and exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'economy_streak_state' and column_name = 'axolotl_last_used'
     ) then
    execute 'drop trigger if exists companion_shield_sync on public.economy_streak_state';
    execute 'create trigger companion_shield_sync after insert or update of axolotl_last_used on public.economy_streak_state for each row execute function public.sync_companion_shield_from_streak()';
  end if;
end $$;

commit;
