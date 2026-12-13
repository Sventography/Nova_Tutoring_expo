-- UNAPPLIED. Do not run this file from the app, CI, a deploy, or a
-- migration tool. Compare it with the live nova_create_merch_checkout_order
-- in the Supabase SQL editor before anyone applies it.
--
-- Repo history does not contain this function on release/107. The only
-- copy is the staging-only script added in e0a83ba
-- (scripts/staging-only/20261207063526_staging_merch_checkout.sql), and
-- that commit is not an ancestor of this branch. The body below starts
-- from that staging function and adds pillow pricing. It is not a dump of
-- production. If the live function has drifted, keep the live rewards,
-- shipping, and grant behavior and only take the pillow and plushie guards.
--
-- This file does not enable MERCH_CHECKOUT_ENABLED, PRINTFUL_FULFILLMENT_ENABLED,
-- or PRINTFUL_AUTO_CONFIRM.
--
-- Prices match server/merch_catalog.py:
--   pillow_nova_10 / pillow_lunis_10  5500
--   pillow_nova_16 / pillow_lunis_16  5900
--   pillow_nova_22 / pillow_lunis_22  6900
-- pillow_nova and pillow_lunis are aliases of the 16 inch SKUs.
-- Every plushie_* SKU is rejected.

begin;

do $$
begin
  if to_regclass('public.merch_catalog') is null
     or to_regclass('public.merch_orders') is null
     or to_regprocedure(
       'public.nova_merch_quote_for_user(uuid,text,bigint,integer)'
     ) is null then
    raise exception
      'merch_catalog, merch_orders, and nova_merch_quote_for_user must already exist';
  end if;
end $$;

insert into public.merch_catalog (
  sku,
  title,
  category,
  unit_price_cents,
  currency,
  active,
  reward_eligible,
  reward_points_per_cent,
  max_reward_discount_bps,
  min_cash_cents,
  requires_size,
  metadata
)
values
  ('pillow_nova_10', 'Nova Pillow (10 inch)', 'tangibles', 5500, 'usd', true, true, 2, 2500, 4125, false, '{"printful_variant_id":19122}'::jsonb),
  ('pillow_lunis_10', 'Lunis Pillow (10 inch)', 'tangibles', 5500, 'usd', true, true, 2, 2500, 4125, false, '{"printful_variant_id":19122}'::jsonb),
  ('pillow_nova_16', 'Nova Pillow (16 inch)', 'tangibles', 5900, 'usd', true, true, 2, 2500, 4425, false, '{"printful_variant_id":19123}'::jsonb),
  ('pillow_lunis_16', 'Lunis Pillow (16 inch)', 'tangibles', 5900, 'usd', true, true, 2, 2500, 4425, false, '{"printful_variant_id":19123}'::jsonb),
  ('pillow_nova_22', 'Nova Pillow (22 inch)', 'tangibles', 6900, 'usd', true, true, 2, 2500, 5175, false, '{"printful_variant_id":19124}'::jsonb),
  ('pillow_lunis_22', 'Lunis Pillow (22 inch)', 'tangibles', 6900, 'usd', true, true, 2, 2500, 5175, false, '{"printful_variant_id":19124}'::jsonb)
on conflict (sku) do update set
  title = excluded.title,
  category = excluded.category,
  unit_price_cents = excluded.unit_price_cents,
  currency = excluded.currency,
  active = true,
  reward_eligible = excluded.reward_eligible,
  reward_points_per_cent = excluded.reward_points_per_cent,
  max_reward_discount_bps = excluded.max_reward_discount_bps,
  min_cash_cents = excluded.min_cash_cents,
  requires_size = false,
  metadata = excluded.metadata,
  updated_at = now();

update public.merch_catalog
set active = false,
    updated_at = now()
where lower(sku) like 'plushie_%'
   or category = 'plushies';

create or replace function public.nova_create_merch_checkout_order(
  p_user_id uuid,
  p_sku text,
  p_requested_reward_points bigint default 0,
  p_size text default null,
  p_shipping jsonb default '{}'::jsonb,
  p_metadata jsonb default '{}'::jsonb
)
returns table(
  order_id uuid,
  sku text,
  title text,
  currency text,
  merchandise_subtotal_cents integer,
  reward_points_reserved bigint,
  reward_discount_cents integer,
  merchandise_cash_due_cents integer,
  expires_at timestamp with time zone
)
language plpgsql
security invoker
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_order_id uuid := gen_random_uuid();
  v_item public.merch_catalog%rowtype;
  v_quote record;
  v_requested bigint := greatest(0, coalesce(p_requested_reward_points, 0));
  v_expires_at timestamptz := now() + interval '35 minutes';
  v_size text := nullif(trim(coalesce(p_size, '')), '');
  v_shipping_amount_cents integer := 695;
  v_sku text := lower(regexp_replace(btrim(coalesce(p_sku, '')), '[[:space:]]+', '', 'g'));
  v_expected_cents integer;
begin
  if p_user_id is null then
    raise exception 'p_user_id is required';
  end if;

  if v_sku = '' then
    raise exception 'p_sku is required';
  end if;

  if v_sku like 'plushie_%' then
    raise exception 'This item is not for sale';
  end if;

  if v_sku = 'pillow_nova' then
    v_sku := 'pillow_nova_16';
  elsif v_sku = 'pillow_lunis' then
    v_sku := 'pillow_lunis_16';
  end if;

  if v_sku like 'pillow_%' and v_sku not in (
    'pillow_nova_10',
    'pillow_lunis_10',
    'pillow_nova_16',
    'pillow_lunis_16',
    'pillow_nova_22',
    'pillow_lunis_22'
  ) then
    raise exception 'Unknown or inactive merchandise SKU';
  end if;

  select c.*
  into v_item
  from public.merch_catalog c
  where c.sku = v_sku
    and c.active = true
  for share;

  if not found then
    raise exception 'Unknown or inactive merchandise SKU';
  end if;

  if v_item.category = 'plushies' then
    raise exception 'This item is not for sale';
  end if;

  if v_sku like 'pillow_%' then
    v_expected_cents := case v_sku
      when 'pillow_nova_10' then 5500
      when 'pillow_lunis_10' then 5500
      when 'pillow_nova_16' then 5900
      when 'pillow_lunis_16' then 5900
      when 'pillow_nova_22' then 6900
      when 'pillow_lunis_22' then 6900
      else null
    end;
    if v_item.unit_price_cents is distinct from v_expected_cents then
      raise exception 'Pillow price does not match the server catalog';
    end if;
  end if;

  if v_item.requires_size and v_size is null then
    raise exception 'A size is required for this merchandise item';
  end if;

  insert into public.merch_reward_wallets (
    user_id,
    balance,
    lifetime_earned,
    lifetime_redeemed
  )
  values (p_user_id, 0, 0, 0)
  on conflict on constraint merch_reward_wallets_pkey do nothing;

  perform 1
  from public.merch_reward_wallets w
  where w.user_id = p_user_id
  for update;

  select q.*
  into v_quote
  from public.nova_merch_quote_for_user(
    p_user_id,
    v_item.sku,
    v_requested,
    1
  ) q;

  if v_requested > 0
     and coalesce(v_quote.usable_reward_points, 0) <= 0 then
    raise exception 'No spendable Nova Rewards are available for this item';
  end if;

  insert into public.merch_orders (
    id,
    user_id,
    sku,
    title_snapshot,
    category_snapshot,
    unit_price_cents,
    quantity,
    merchandise_subtotal_cents,
    reward_points_reserved,
    reward_discount_cents,
    merchandise_cash_due_cents,
    shipping_amount_cents,
    tax_amount_cents,
    payment_total_cents,
    currency,
    size,
    shipping,
    status,
    metadata,
    created_at,
    updated_at
  )
  values (
    v_order_id,
    p_user_id,
    v_item.sku,
    v_item.title,
    v_item.category,
    v_item.unit_price_cents,
    1,
    v_quote.merchandise_subtotal_cents,
    v_quote.usable_reward_points,
    v_quote.reward_discount_cents,
    v_quote.merchandise_cash_due_cents,
    v_shipping_amount_cents,
    0,
    null,
    v_item.currency,
    v_size,
    coalesce(p_shipping, '{}'::jsonb),
    'reserved',
    coalesce(p_metadata, '{}'::jsonb)
      || jsonb_build_object(
        'policyVersion', '3B1.5',
        'serverPriced', true,
        'requestedRewardPoints', v_requested,
        'rewardPointsPerCent', v_item.reward_points_per_cent,
        'maxRewardDiscountBps', v_item.max_reward_discount_bps,
        'minCashCents', v_item.min_cash_cents,
        'flatShippingCents', v_shipping_amount_cents,
        'allowedShippingCountries', jsonb_build_array('US'),
        'taxProvider', 'stripe_automatic_tax',
        'shippingAndTaxDiscounted', false
      ),
    now(),
    now()
  );

  if coalesce(v_quote.usable_reward_points, 0) > 0 then
    insert into public.merch_reward_reservations (
      order_id,
      user_id,
      reward_points,
      reward_discount_cents,
      status,
      reserved_at,
      expires_at,
      metadata
    )
    values (
      v_order_id,
      p_user_id,
      v_quote.usable_reward_points,
      v_quote.reward_discount_cents,
      'reserved',
      now(),
      v_expires_at,
      jsonb_build_object(
        'sku', v_item.sku,
        'policyVersion', '3B1.5'
      )
    );
  end if;

  return query
  select
    v_order_id,
    v_item.sku,
    v_item.title,
    v_item.currency,
    v_quote.merchandise_subtotal_cents::integer,
    v_quote.usable_reward_points::bigint,
    v_quote.reward_discount_cents::integer,
    v_quote.merchandise_cash_due_cents::integer,
    v_expires_at;
end;
$function$;

revoke all on function public.nova_create_merch_checkout_order(uuid, text, bigint, text, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.nova_create_merch_checkout_order(uuid, text, bigint, text, jsonb, jsonb)
  to service_role;

commit;
