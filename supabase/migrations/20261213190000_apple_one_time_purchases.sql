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

  created_at timestamptz not null default now()
);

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

alter table public.apple_one_time_transactions
  enable row level security;

revoke all
on public.apple_one_time_transactions
from public, anon, authenticated;

grant select, insert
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
      select user_id, product_id, kind
      into v_existing_user, v_existing_product, v_existing_kind
      from public.apple_one_time_transactions
      where transaction_id = p_transaction_id;

      if not found then
        select user_id, product_id, kind
        into v_existing_user, v_existing_product, v_existing_kind
        from public.apple_one_time_transactions
        where kind = 'non_consumable'
          and original_transaction_id = p_original_transaction_id
          and product_id = p_product_id;
      end if;

      if v_existing_user = p_user_id
         and v_existing_product = p_product_id
         and v_existing_kind = p_kind then
        return jsonb_build_object(
          'status', 'replay',
          'balance', v_balance,
          'coins', 0,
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

  if p_coins > 0 then
    if v_balance > 9223372036854775807 - p_coins then
      raise exception 'Coin balance overflow';
    end if;
    v_balance := v_balance + p_coins;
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
  where id = p_user_id;

  return jsonb_build_object(
    'status', 'granted',
    'balance', v_balance,
    'coins', p_coins,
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

commit;
