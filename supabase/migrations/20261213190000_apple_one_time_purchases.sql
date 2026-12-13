-- ============================================================================
-- One-time Apple In-App Purchases
--
-- Idempotent ledger for consumable coin packs and non-consumable digital
-- items (themes, cursors, Ask memory, Ask styles, companions, and the
-- retired neon bundle). The signed Apple payload is not stored.
--
-- Do not apply this file from the app. Apply it in the Supabase SQL editor
-- or the migration pipeline before turning on
-- APPLE_ONE_TIME_PURCHASES_ENABLED. Until that flag is true, the server
-- refuses to call nova_grant_apple_one_time_purchase.
-- Digital goods stay on Apple In-App Purchase. This migration does not
-- create a Stripe path.
-- ============================================================================

begin;

create table if not exists public.apple_one_time_transactions (
  transaction_id text primary key
    check (transaction_id ~ '^[0-9]{1,64}$'),

  original_transaction_id text not null
    check (original_transaction_id ~ '^[0-9]{1,64}$'),

  user_id uuid not null
    references auth.users (id)
    on delete cascade,

  product_id text not null
    check (product_id ~ '^[a-z0-9_]{1,80}$'),

  environment text not null
    check (environment in ('production', 'sandbox')),

  kind text not null
    check (kind in ('consumable', 'non_consumable')),

  coins integer not null default 0
    check (coins >= 0),

  item_ids text[] not null default '{}',

  -- Null while the grant is active. Set when Apple reports REFUND.
  revoked_at timestamptz,

  -- Coins Apple refunded that were already spent. Balance never goes below 0.
  -- Later coin grants pay this down before any coins are added.
  coin_debt integer not null default 0
    check (coin_debt >= 0),

  -- Apple signedDate of the last refund state change applied to this row.
  state_signed_at timestamptz,

  created_at timestamptz not null default now()
);

-- Safe if an earlier draft of this file already created the table.
alter table public.apple_one_time_transactions
  add column if not exists revoked_at timestamptz;

alter table public.apple_one_time_transactions
  add column if not exists coin_debt integer not null default 0
  check (coin_debt >= 0);

alter table public.apple_one_time_transactions
  add column if not exists state_signed_at timestamptz;

-- A non-consumable Apple purchase has one original transaction. A second
-- transaction id for that same purchase must not grant the item again.
create unique index if not exists
  apple_one_time_nonconsumable_origin_uidx
on public.apple_one_time_transactions (
  original_transaction_id,
  product_id
)
where kind = 'non_consumable';

create index if not exists
  apple_one_time_transactions_user_idx
on public.apple_one_time_transactions (
  user_id,
  created_at desc
);

-- The coin trigger looks here on every balance increase. The partial index
-- keeps that check cheap, and accounts with no debt do not use it.
create index if not exists
  apple_one_time_transactions_open_debt_idx
on public.apple_one_time_transactions (user_id, created_at, transaction_id)
where coin_debt > 0;

alter table public.apple_one_time_transactions
  enable row level security;

revoke all
on public.apple_one_time_transactions
from public, anon, authenticated;

grant select, insert, update
on public.apple_one_time_transactions
to service_role;

-- The profile mirror already exists in production. Keep the grant function
-- from failing on a database that has not added the column yet.
alter table public.profiles
  add column if not exists purchases jsonb not null default '{}'::jsonb;

create or replace function public.nova_grant_apple_one_time_purchase(
  p_user_id uuid,
  p_transaction_id text,
  p_original_transaction_id text,
  p_product_id text,
  p_environment text,
  p_kind text,
  p_coins integer,
  p_item_ids text[],
  p_ask_memory_tier text,
  p_ask_memory_limit integer
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balance bigint;
  v_purchases jsonb;
  v_memory_limit integer;
  v_memory_tier text;
  v_memory_changed boolean := false;
  v_item text;
  v_owned jsonb;
  v_existing_user uuid;
  v_existing_product text;
  v_existing_kind text;
  v_existing_tx text;
  v_existing_revoked timestamptz;
  v_credit bigint := 0;
  v_debt_paid bigint := 0;
  v_before bigint;
begin
  if p_user_id is null
     or p_transaction_id is null
     or p_transaction_id !~ '^[0-9]{1,64}$'
     or p_original_transaction_id is null
     or p_original_transaction_id !~ '^[0-9]{1,64}$'
     or p_product_id is null
     or p_product_id !~ '^[a-z0-9_]{1,80}$'
     or p_environment not in ('production', 'sandbox')
     or p_kind not in ('consumable', 'non_consumable')
     or p_coins is null
     or p_coins < 0
     or p_item_ids is null then
    raise exception 'Invalid Apple purchase grant';
  end if;

  if p_ask_memory_tier is not null
     and p_ask_memory_tier not in ('tier1', 'tier2', 'tier3', 'tier4') then
    raise exception 'Invalid Apple purchase grant';
  end if;

  if p_ask_memory_limit is not null
     and (p_ask_memory_limit < 1 or p_ask_memory_limit > 250) then
    raise exception 'Invalid Apple purchase grant';
  end if;

  if p_kind = 'consumable' then
    if p_coins <= 0 or cardinality(p_item_ids) <> 0
       or p_ask_memory_tier is not null
       or p_ask_memory_limit is not null then
      raise exception 'Invalid Apple purchase grant';
    end if;
  else
    if p_coins <> 0 or cardinality(p_item_ids) < 1 then
      raise exception 'Invalid Apple purchase grant';
    end if;
  end if;

  foreach v_item in array p_item_ids loop
    if v_item is null or v_item !~ '^[A-Za-z0-9_:-]{1,160}$' then
      raise exception 'Invalid Apple purchase grant';
    end if;
  end loop;

  select
    coalesce(coins, 0),
    coalesce(purchases, '{}'::jsonb),
    coalesce(ask_memory_limit, 0),
    ask_memory_tier
  into v_balance, v_purchases, v_memory_limit, v_memory_tier
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'Profile required';
  end if;

  begin
    insert into public.apple_one_time_transactions (
      transaction_id,
      original_transaction_id,
      user_id,
      product_id,
      environment,
      kind,
      coins,
      item_ids
    ) values (
      p_transaction_id,
      p_original_transaction_id,
      p_user_id,
      p_product_id,
      p_environment,
      p_kind,
      p_coins,
      p_item_ids
    );
  exception
    when unique_violation then
      select transaction_id, user_id, product_id, kind, revoked_at
      into v_existing_tx, v_existing_user, v_existing_product, v_existing_kind, v_existing_revoked
      from public.apple_one_time_transactions
      where transaction_id = p_transaction_id;

      if not found then
        select transaction_id, user_id, product_id, kind, revoked_at
        into v_existing_tx, v_existing_user, v_existing_product, v_existing_kind, v_existing_revoked
        from public.apple_one_time_transactions
        where kind = 'non_consumable'
          and original_transaction_id = p_original_transaction_id
          and product_id = p_product_id;
      end if;

      if v_existing_user = p_user_id
         and v_existing_product = p_product_id
         and v_existing_kind = p_kind then
        -- Apple's current transaction has no revocation, or this grant
        -- would not have been called. Put the existing refunded row back,
        -- even when StoreKit presents a new transaction id.
        if v_existing_revoked is not null then
          return public.nova_apply_apple_one_time_revocation(
            v_existing_tx, false, null, true
          );
        end if;
        return jsonb_build_object(
          'status', 'replay',
          'balance', v_balance,
          'coins', 0,
          'debt_paid', 0,
          'item_ids', to_jsonb(p_item_ids),
          'product_id', p_product_id
        );
      end if;

      return jsonb_build_object(
        'status', 'conflict',
        'balance', v_balance,
        'coins', 0,
        'item_ids', '[]'::jsonb,
        'product_id', p_product_id
      );
  end;

  v_credit := coalesce(p_coins, 0);
  if v_balance > 9223372036854775807 - v_credit then
    raise exception 'Coin balance overflow';
  end if;

  foreach v_item in array p_item_ids loop
    if jsonb_typeof(v_purchases -> 'owned') = 'object' then
      v_owned := v_purchases -> 'owned';
      v_owned := v_owned || jsonb_build_object(v_item, true);
      v_purchases := jsonb_set(v_purchases, '{owned}', v_owned, true);
    else
      v_purchases := v_purchases || jsonb_build_object(v_item, true);
    end if;

    if pg_catalog.to_regclass('public.purchases') is not null then
      begin
        execute $q$
          insert into public.purchases (user_id, item_id, source)
          select $1, $2, 'verified_iap'
          where not exists (
            select 1
            from public.purchases existing
            where existing.user_id = $1
              and existing.item_id = $2
          )
        $q$ using p_user_id, v_item;
      exception
        when unique_violation then
          null;
        when check_violation then
          begin
            execute $q$
              insert into public.purchases (user_id, item_id, source)
              select $1, $2, 'coins'
              where not exists (
                select 1
                from public.purchases existing
                where existing.user_id = $1
                  and existing.item_id = $2
              )
            $q$ using p_user_id, v_item;
          exception
            when unique_violation then
              null;
          end;
        when undefined_column then
          begin
            execute $q$
              insert into public.purchases (user_id, sku)
              select $1, $2
              where not exists (
                select 1
                from public.purchases existing
                where existing.user_id = $1
                  and existing.sku = $2
              )
            $q$ using p_user_id, v_item;
          exception
            when unique_violation then
              null;
          end;
      end;
    end if;
  end loop;

  if p_ask_memory_tier is not null
     and p_ask_memory_limit is not null
     and p_ask_memory_limit > coalesce(v_memory_limit, 0) then
    v_memory_limit := p_ask_memory_limit;
    v_memory_tier := p_ask_memory_tier;
    v_memory_changed := true;
  end if;

  v_before := v_balance;
  update public.profiles
  set coins = v_balance + v_credit,
      purchases = v_purchases,
      ask_memory_limit = case
        when v_memory_changed then v_memory_limit
        else ask_memory_limit
      end,
      ask_memory_tier = case
        when v_memory_changed then v_memory_tier
        else ask_memory_tier
      end,
      updated_at = now()
  where id = p_user_id
  returning coins into v_balance;
  v_debt_paid := (v_before + v_credit) - v_balance;
  v_credit := v_balance - v_before;

  return jsonb_build_object(
    'status', 'granted',
    'balance', v_balance,
    'coins', v_credit,
    'debt_paid', v_debt_paid,
    'item_ids', to_jsonb(p_item_ids),
    'product_id', p_product_id
  );
end;
$$;

revoke all on function public.nova_grant_apple_one_time_purchase(
  uuid, text, text, text, text, text, integer, text[], text, integer
) from public, anon, authenticated;

grant execute on function public.nova_grant_apple_one_time_purchase(
  uuid, text, text, text, text, text, integer, text[], text, integer
) to service_role;

-- REFUND claws back one ledger row. REFUND_REVERSED grants that same row again.
-- A second call with the same revoked flag does not move coins or items.
-- An older signedDate than the last applied state change is ignored.
drop function if exists public.nova_apply_apple_one_time_revocation(text, boolean, timestamptz);
drop function if exists public.nova_apply_apple_one_time_revocation(text, boolean, timestamptz, boolean);

create or replace function public.nova_apply_apple_one_time_revocation(
  p_transaction_id text,
  p_revoked boolean,
  p_signed_at timestamptz,
  p_ignore_order boolean default false,
  p_original_transaction_id text default null,
  p_product_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_ledger_tx text;
  v_product text;
  v_coins integer;
  v_items text[];
  v_debt integer;
  v_revoked_at timestamptz;
  v_state_signed_at timestamptz;
  v_keep boolean;
  v_balance bigint;
  v_purchases jsonb;
  v_memory_limit integer;
  v_memory_tier text;
  v_memory_changed boolean := false;
  v_touch_memory boolean := false;
  v_item text;
  v_map jsonb;
  v_owned jsonb;
  v_taken bigint;
  v_returned bigint;
begin
  if p_transaction_id is null
     or p_transaction_id !~ '^[0-9]{1,64}$'
     or p_revoked is null then
    raise exception 'Invalid Apple revocation';
  end if;

  select transaction_id, user_id
  into v_ledger_tx, v_user
  from public.apple_one_time_transactions
  where transaction_id = p_transaction_id;

  if not found
     and p_original_transaction_id is not null
     and p_original_transaction_id ~ '^[0-9]{1,64}$'
     and p_product_id is not null
     and p_product_id ~ '^[a-z0-9_]{1,80}$' then
    select transaction_id, user_id
    into v_ledger_tx, v_user
    from public.apple_one_time_transactions
    where original_transaction_id = p_original_transaction_id
      and product_id = p_product_id
    order by created_at desc, transaction_id desc
    limit 1;
  end if;

  if v_ledger_tx is null then
    return jsonb_build_object(
      'status', 'missing',
      'balance', 0,
      'coins', 0,
      'coin_debt', 0,
      'item_ids', '[]'::jsonb
    );
  end if;

  -- Lock the profile before the ledger row. Grants take the locks in this order.
  select
    coalesce(coins, 0),
    coalesce(purchases, '{}'::jsonb),
    coalesce(ask_memory_limit, 0),
    ask_memory_tier
  into v_balance, v_purchases, v_memory_limit, v_memory_tier
  from public.profiles
  where id = v_user
  for update;

  if not found then
    raise exception 'Profile required';
  end if;

  select product_id, coins, item_ids, coin_debt, revoked_at, state_signed_at
  into v_product, v_coins, v_items, v_debt, v_revoked_at, v_state_signed_at
  from public.apple_one_time_transactions
  where transaction_id = v_ledger_tx
  for update;

  if not coalesce(p_ignore_order, false)
     and v_state_signed_at is not null
     and (p_signed_at is null or p_signed_at <= v_state_signed_at) then
    return jsonb_build_object(
      'status', 'stale',
      'balance', v_balance,
      'coins', 0,
      'coin_debt', v_debt,
      'item_ids', to_jsonb(v_items),
      'product_id', v_product,
      'user_id', v_user
    );
  end if;

  if (p_revoked and v_revoked_at is not null)
     or (not p_revoked and v_revoked_at is null) then
    if p_signed_at is not null
       and (v_state_signed_at is null or p_signed_at > v_state_signed_at) then
      update public.apple_one_time_transactions
      set state_signed_at = p_signed_at
      where transaction_id = v_ledger_tx;
    end if;
    return jsonb_build_object(
      'status', 'replay',
      'balance', v_balance,
      'coins', 0,
      'coin_debt', v_debt,
      'item_ids', to_jsonb(v_items),
      'product_id', v_product,
      'user_id', v_user
    );
  end if;

  if p_revoked then
    v_taken := least(v_balance, coalesce(v_coins, 0));
    v_debt := (coalesce(v_coins, 0) - v_taken)::integer;
    v_balance := v_balance - v_taken;
  else
    v_returned := greatest(coalesce(v_coins, 0) - coalesce(v_debt, 0), 0);
    if v_balance > 9223372036854775807 - v_returned then
      raise exception 'Coin balance overflow';
    end if;
    v_balance := v_balance + v_returned;
    v_taken := v_returned;
    v_debt := 0;
  end if;

  foreach v_item in array coalesce(v_items, '{}') loop
    if p_revoked then
      select exists (
        select 1
        from public.apple_one_time_transactions other
        where other.user_id = v_user
          and other.transaction_id <> v_ledger_tx
          and other.revoked_at is null
          and v_item = any (other.item_ids)
      )
      into v_keep;
      if v_keep then
        continue;
      end if;
    end if;

    if v_item like 'ask_memory_tier%' then
      v_touch_memory := true;
    end if;

    if p_revoked then
      if jsonb_typeof(v_purchases -> 'owned') = 'object' then
        v_owned := (v_purchases -> 'owned') - v_item;
        v_purchases := jsonb_set(v_purchases, '{owned}', v_owned, true);
      else
        v_purchases := v_purchases - v_item;
      end if;
      v_purchases := v_purchases - v_item;

      if pg_catalog.to_regclass('public.purchases') is not null then
        begin
          execute
            'delete from public.purchases where user_id = $1 and item_id = $2'
            using v_user, v_item;
        exception
          when undefined_column then
            execute
              'delete from public.purchases where user_id = $1 and sku = $2'
              using v_user, v_item;
        end;
      end if;
    else
      if jsonb_typeof(v_purchases -> 'owned') = 'object' then
        v_owned := coalesce(v_purchases -> 'owned', '{}'::jsonb)
          || jsonb_build_object(v_item, true);
        v_purchases := jsonb_set(v_purchases, '{owned}', v_owned, true);
      else
        v_purchases := v_purchases || jsonb_build_object(v_item, true);
      end if;

      if pg_catalog.to_regclass('public.purchases') is not null then
        begin
          execute $q$
            insert into public.purchases (user_id, item_id, source)
            select $1, $2, 'verified_iap'
            where not exists (
              select 1 from public.purchases existing
              where existing.user_id = $1 and existing.item_id = $2
            )
          $q$ using v_user, v_item;
        exception
          when unique_violation then
            null;
          when check_violation then
            begin
              execute $q$
                insert into public.purchases (user_id, item_id, source)
                select $1, $2, 'coins'
                where not exists (
                  select 1 from public.purchases existing
                  where existing.user_id = $1 and existing.item_id = $2
                )
              $q$ using v_user, v_item;
            exception
              when unique_violation then
                null;
            end;
          when undefined_column then
            begin
              execute $q$
                insert into public.purchases (user_id, sku)
                select $1, $2
                where not exists (
                  select 1 from public.purchases existing
                  where existing.user_id = $1 and existing.sku = $2
                )
              $q$ using v_user, v_item;
            exception
              when unique_violation then
                null;
            end;
        end;
      end if;
    end if;
  end loop;

  if v_touch_memory then
    v_map := case
      when jsonb_typeof(v_purchases -> 'owned') = 'object' then v_purchases -> 'owned'
      else v_purchases
    end;
    v_memory_limit := 5;
    v_memory_tier := 'free';
    if v_map ? 'ask_memory_tier4' then
      v_memory_limit := 250;
      v_memory_tier := 'tier4';
    elsif v_map ? 'ask_memory_tier3' then
      v_memory_limit := 100;
      v_memory_tier := 'tier3';
    elsif v_map ? 'ask_memory_tier2' then
      v_memory_limit := 50;
      v_memory_tier := 'tier2';
    elsif v_map ? 'ask_memory_tier1' then
      v_memory_limit := 20;
      v_memory_tier := 'tier1';
    end if;
    v_memory_changed := true;
  end if;

  update public.apple_one_time_transactions
  set revoked_at = case when p_revoked then now() else null end,
      coin_debt = v_debt,
      state_signed_at = coalesce(p_signed_at, state_signed_at)
  where transaction_id = v_ledger_tx;

  update public.profiles
  set coins = v_balance,
      purchases = v_purchases,
      ask_memory_limit = case
        when v_memory_changed then v_memory_limit
        else ask_memory_limit
      end,
      ask_memory_tier = case
        when v_memory_changed then v_memory_tier
        else ask_memory_tier
      end,
      updated_at = now()
  where id = v_user;

  return jsonb_build_object(
    'status', case when p_revoked then 'revoked' else 'restored' end,
    'balance', v_balance,
    'coins', coalesce(v_taken, 0),
    'coin_debt', v_debt,
    'item_ids', to_jsonb(v_items),
    'product_id', v_product,
    'user_id', v_user
  );
end;
$$;

revoke all on function public.nova_apply_apple_one_time_revocation(text, boolean, timestamptz, boolean, text, text)
from public, anon, authenticated;

grant execute on function public.nova_apply_apple_one_time_revocation(text, boolean, timestamptz, boolean, text, text)
to service_role;

-- Keeps a server that still calls the two-argument form working if this
-- migration is applied before that server is restarted.
create or replace function public.nova_apply_apple_one_time_revocation(
  p_transaction_id text,
  p_revoked boolean
) returns jsonb
language sql
security definer
set search_path = ''
as $$
  select public.nova_apply_apple_one_time_revocation(
    p_transaction_id, p_revoked, null, false
  );
$$;

revoke all on function public.nova_apply_apple_one_time_revocation(text, boolean)
from public, anon, authenticated;

grant execute on function public.nova_apply_apple_one_time_revocation(text, boolean)
to service_role;

-- Every coin increase, including earned coins, pays the oldest refund debt
-- before the balance grows. Decreases are spending and are left alone, so a
-- purchase can only spend the positive balance.
create or replace function public.nova_collect_apple_coin_debt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_increase bigint;
  v_paid bigint := 0;
  v_row record;
  v_slice bigint;
begin
  perform set_config('nova.apple_coin_debt_paid', '0', true);
  if new.coins is null or new.coins <= coalesce(old.coins, 0) then
    return new;
  end if;
  if not exists (
    select 1
    from public.apple_one_time_transactions
    where user_id = new.id
      and coin_debt > 0
  ) then
    return new;
  end if;
  v_increase := new.coins - coalesce(old.coins, 0);
  for v_row in
    select transaction_id, coin_debt
    from public.apple_one_time_transactions
    where user_id = new.id
      and coin_debt > 0
    order by created_at, transaction_id
    for update
  loop
    exit when v_increase <= 0;
    v_slice := least(v_row.coin_debt::bigint, v_increase);
    update public.apple_one_time_transactions
    set coin_debt = coin_debt - v_slice::integer
    where transaction_id = v_row.transaction_id;
    v_increase := v_increase - v_slice;
    v_paid := v_paid + v_slice;
  end loop;
  perform set_config('nova.apple_coin_debt_paid', v_paid::text, true);
  new.coins := coalesce(old.coins, 0) + v_increase;
  return new;
end;
$$;

drop trigger if exists nova_collect_apple_coin_debt on public.profiles;

create trigger nova_collect_apple_coin_debt
before update of coins on public.profiles
for each row
execute function public.nova_collect_apple_coin_debt();

revoke all on function public.nova_collect_apple_coin_debt()
from public, anon, authenticated;

-- Earn paths that already go through nova_wallet_record report the coins
-- that actually landed, plus how many paid refund debt. Skipped when that
-- recorder is not installed.
do $$
begin
  if to_regprocedure('public.nova_wallet_record(uuid,text,text,bigint)') is null then
    return;
  end if;
  execute $fn$
    create or replace function public.nova_wallet_record(p_user_id uuid,p_event_key text,p_kind text,p_amount bigint)
    returns jsonb language plpgsql security invoker set search_path='' as $body$
    declare v_balance bigint; v_after bigint; v_paid bigint; v_net bigint; v_old public.transactions%rowtype; v_tx uuid;
    begin
     if p_user_id is null or p_event_key is null or length(p_event_key) not between 1 and 240 or
     p_kind is null or p_kind not in ('daily_login','archive_first_twenty','coin_shop','verified_quiz','verified_iap','verified_reward') or
     p_amount is null or p_amount=0 or p_amount not between -2147483647 and 2147483647 then raise exception 'Invalid wallet event'; end if;
     select coalesce(coins,0) into v_balance from public.profiles where id=p_user_id for update;
     if not found then raise exception 'Profile required'; end if;
     select * into v_old from public.transactions where event_key=p_event_key;
     if found then
      if v_old.user_id<>p_user_id or v_old.kind<>p_kind or v_old.amount<>p_amount then raise exception 'Wallet event mismatch'; end if;
      return jsonb_build_object('status','duplicate','balance',v_balance,'transaction_id',v_old.id,'net_coins',0,'debt_paid',0);
     end if;
     if v_balance+p_amount<0 then return jsonb_build_object('status','insufficient','balance',v_balance,'net_coins',0,'debt_paid',0); end if;
     if v_balance+p_amount>2147483647 then raise exception 'Wallet balance limit'; end if;
     update public.profiles set coins=v_balance+p_amount,updated_at=now() where id=p_user_id returning coins into v_after;
     insert into public.transactions(user_id,event_key,kind,amount,balance_after)
     values(p_user_id,p_event_key,p_kind,p_amount,v_after) returning id into v_tx;
     v_paid := coalesce(nullif(current_setting('nova.apple_coin_debt_paid', true), '')::bigint, 0);
     v_net := case when p_amount > 0 then greatest(p_amount - v_paid, 0) else p_amount end;
     return jsonb_build_object('status','applied','balance',v_after,'transaction_id',v_tx,'net_coins',v_net,'debt_paid',case when p_amount > 0 then least(v_paid, p_amount) else 0 end);
    end;
    $body$;
  $fn$;
  execute 'revoke all on function public.nova_wallet_record(uuid,text,text,bigint) from public, anon, authenticated';
  execute 'grant execute on function public.nova_wallet_record(uuid,text,text,bigint) to service_role';
end $$;

-- Quiz and streak rewards update profiles.coins directly. Wrap the known
-- signatures so the response is the coins that landed, plus any debt paid.
-- The original function stays in place under a new name and is not callable
-- by clients. Skipped when that signature is not installed.
do $quiz$
begin
  if to_regprocedure('public.nova_claim_quiz_reward(text,text,text)') is null
     or to_regprocedure('public.nova_claim_quiz_reward_gross(text,text,text)') is not null then
    return;
  end if;
  execute 'alter function public.nova_claim_quiz_reward(text, text, text) rename to nova_claim_quiz_reward_gross';
  execute $qfn$
    create function public.nova_claim_quiz_reward(p_topic_id text, p_kind text, p_event_key text)
    returns table (
      awarded boolean,
      reason text,
      base_coins integer,
      coins_awarded integer,
      daily_base_coins_earned integer,
      daily_actual_coins_earned integer,
      topic_base_coins_earned integer,
      topic_actual_coins_earned integer,
      perfect_claimed boolean,
      perfect_base_coins_earned integer,
      perfect_actual_coins_earned integer,
      has_aetherwyrm boolean,
      debt_paid integer
    )
    language plpgsql
    security definer
    set search_path = ''
    as $qbody$
    declare
      v_awarded boolean;
      v_reason text;
      v_base integer;
      v_coins integer;
      v_daily_base integer;
      v_daily_actual integer;
      v_topic_base integer;
      v_topic_actual integer;
      v_perfect boolean;
      v_perfect_base integer;
      v_perfect_actual integer;
      v_aether boolean;
      v_paid integer := 0;
      v_net integer;
    begin
      select
        g.awarded, g.reason, g.base_coins, g.coins_awarded,
        g.daily_base_coins_earned, g.daily_actual_coins_earned,
        g.topic_base_coins_earned, g.topic_actual_coins_earned,
        g.perfect_claimed, g.perfect_base_coins_earned, g.perfect_actual_coins_earned,
        g.has_aetherwyrm
      into
        v_awarded, v_reason, v_base, v_coins,
        v_daily_base, v_daily_actual,
        v_topic_base, v_topic_actual,
        v_perfect, v_perfect_base, v_perfect_actual,
        v_aether
      from public.nova_claim_quiz_reward_gross(p_topic_id, p_kind, p_event_key) as g;
      if coalesce(v_coins, 0) > 0 then
        v_paid := least(
          v_coins,
          coalesce(nullif(current_setting('nova.apple_coin_debt_paid', true), ''), '0')::integer
        );
      end if;
      v_net := greatest(coalesce(v_coins, 0) - v_paid, 0);
      return query select
        v_awarded,
        v_reason,
        v_base,
        v_net,
        v_daily_base,
        v_daily_actual,
        v_topic_base,
        v_topic_actual,
        v_perfect,
        v_perfect_base,
        v_perfect_actual,
        v_aether,
        v_paid;
    end;
    $qbody$;
  $qfn$;
  execute 'revoke all on function public.nova_claim_quiz_reward_gross(text, text, text) from public, anon, authenticated';
  execute 'revoke all on function public.nova_claim_quiz_reward(text, text, text) from public, anon, authenticated';
  execute 'grant execute on function public.nova_claim_quiz_reward(text, text, text) to authenticated';
end
$quiz$;

do $streak$
begin
  if to_regprocedure('public.nova_mark_daily_streak(text)') is null
     or to_regprocedure('public.nova_mark_daily_streak_gross(text)') is not null then
    return;
  end if;
  execute 'alter function public.nova_mark_daily_streak(text) rename to nova_mark_daily_streak_gross';
  execute $sfn$
    create function public.nova_mark_daily_streak(p_event_key text)
    returns table (
      awarded boolean,
      reason text,
      day_key date,
      streak_days integer,
      best_streak integer,
      last_day date,
      shield_used boolean,
      base_coins integer,
      specialist_bonus integer,
      aetherwyrm_bonus integer,
      coins_awarded integer,
      next_base_coins integer,
      next_coins integer,
      has_axolotl boolean,
      has_celestra boolean,
      has_aetherwyrm boolean,
      debt_paid integer
    )
    language plpgsql
    security definer
    set search_path = ''
    as $sbody$
    declare
      v_row record;
      v_paid integer := 0;
      v_net integer;
    begin
      select * into v_row from public.nova_mark_daily_streak_gross(p_event_key);
      if coalesce(v_row.coins_awarded, 0) > 0 then
        v_paid := least(
          v_row.coins_awarded,
          coalesce(nullif(current_setting('nova.apple_coin_debt_paid', true), ''), '0')::integer
        );
      end if;
      v_net := greatest(coalesce(v_row.coins_awarded, 0) - v_paid, 0);
      return query select
        v_row.awarded,
        v_row.reason,
        v_row.day_key,
        v_row.streak_days,
        v_row.best_streak,
        v_row.last_day,
        v_row.shield_used,
        v_row.base_coins,
        v_row.specialist_bonus,
        v_row.aetherwyrm_bonus,
        v_net,
        v_row.next_base_coins,
        v_row.next_coins,
        v_row.has_axolotl,
        v_row.has_celestra,
        v_row.has_aetherwyrm,
        v_paid;
    end;
    $sbody$;
  $sfn$;
  execute 'revoke all on function public.nova_mark_daily_streak_gross(text) from public, anon, authenticated';
  execute 'revoke all on function public.nova_mark_daily_streak(text) from public, anon, authenticated';
  execute 'grant execute on function public.nova_mark_daily_streak(text) to authenticated';
end
$streak$;

-- Reports the coins that landed for an archive reward without changing the
-- existing text-returning completion function. Skipped when that function
-- is not installed, so an older server can keep calling it.
do $archive$
begin
  if to_regprocedure('public.nova_complete_archive(uuid)') is null
     or to_regprocedure('public.nova_archive_reward_receipt(uuid)') is not null then
    return;
  end if;
  execute $afn$
    create function public.nova_archive_reward_receipt(p_user_id uuid)
    returns jsonb
    language plpgsql
    security invoker
    set search_path = ''
    as $abody$
    declare
      v_before bigint;
      v_after bigint;
      v_status text;
      v_paid bigint := 0;
      v_net bigint := 0;
    begin
      if p_user_id is null then
        raise exception 'Archive completion requires an account';
      end if;
      select coalesce(coins, 0)
      into v_before
      from public.profiles
      where id = p_user_id
      for update;
      v_status := public.nova_complete_archive(p_user_id);
      if v_status is distinct from 'awarded' then
        return jsonb_build_object('status', v_status, 'coins', 0, 'debt_paid', 0);
      end if;
      select coalesce(coins, 0)
      into v_after
      from public.profiles
      where id = p_user_id;
      v_paid := coalesce(nullif(current_setting('nova.apple_coin_debt_paid', true), ''), '0')::bigint;
      v_net := greatest(coalesce(v_after, 0) - coalesce(v_before, 0), 0);
      return jsonb_build_object('status', 'awarded', 'coins', v_net, 'debt_paid', v_paid);
    end;
    $abody$;
  $afn$;
  execute 'revoke all on function public.nova_archive_reward_receipt(uuid) from public, anon, authenticated';
  execute 'grant execute on function public.nova_archive_reward_receipt(uuid) to service_role';
end
$archive$;

commit;
