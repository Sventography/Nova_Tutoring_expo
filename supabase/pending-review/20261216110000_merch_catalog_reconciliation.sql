-- REVIEW ONLY. Supersedes the older pillow proposal. No changes to checkout
-- or quote functions, grants, reward balances, vendor maps or service flags.
-- Preserves previously reviewed rows. Never enables a product.
begin;

do $review$
declare
  plushies constant text[] := array[
    'plushie_bunny_book', 'plushie_bunny_classic', 'plushie_bunny_white',
    'plushie_devil', 'plushie_nova_pajamas', 'plushie_purple', 'plushie_star'
  ];
  item record;
begin
  if to_regprocedure('public.nova_merch_quote_for_user(uuid,text,bigint,integer)') is null
     or to_regprocedure('public.nova_create_merch_checkout_order(uuid,text,bigint,text,jsonb,jsonb)') is null then
    raise exception 'Review merchandise order and quote signatures first';
  end if;

  -- Keep the current 25% cap and 2 points per cent. In particular the
  -- 3999-cent lantern requires 3000 cents in cash after rounding the cap down.
  if not exists (
    select from public.merch_catalog where sku = 'keychain_nova' and category = 'tangibles'
      and currency = 'usd' and unit_price_cents = 3000 and not requires_size
      and reward_eligible and reward_points_per_cent = 2
      and max_reward_discount_bps = 2500 and min_cash_cents = 2250
  ) then
    raise exception 'Review current USD prices and reward policy first';
  end if;

  -- The two old names are app aliases of the 16-inch items, never extra SKUs.
  if exists (
    select from public.merch_catalog
    where lower(regexp_replace(sku, '[[:space:]]+', '', 'g')) in ('pillow_nova','pillow_lunis')
       or (lower(regexp_replace(sku, '[[:space:]]+', '', 'g')) = any(plushies)
           and (not (sku = any(plushies)) or category is distinct from 'plushies'))
  ) then
    raise exception 'Review existing pillow aliases or conflicting plushie records first';
  end if;

  for item in select * from (values
    ('pillow_nova_10',  'Nova Pillow (10 inch)', 5500, 19122),
    ('pillow_lunis_10', 'Lunis Pillow (10 inch)',5500, 19122),
    ('pillow_nova_16',  'Nova Pillow (16 inch)', 5900, 19123),
    ('pillow_lunis_16', 'Lunis Pillow (16 inch)',5900, 19123),
    ('pillow_nova_22',  'Nova Pillow (22 inch)', 6900, 19124),
    ('pillow_lunis_22', 'Lunis Pillow (22 inch)',6900, 19124),
    ('lantern_keychain','Glowing Nova Lantern Keychain',3999,null::integer)
  ) as spec(sku,title,cents,blank)
  loop
    if exists (
      select from public.merch_catalog c
      where lower(regexp_replace(c.sku, '[[:space:]]+', '', 'g')) = item.sku
        and (c.sku, c.title, c.category, c.currency, c.unit_price_cents, c.requires_size,
             c.reward_eligible, c.reward_points_per_cent, c.max_reward_discount_bps, c.min_cash_cents,
             c.metadata ->> 'printful_variant_id') is distinct from
            (item.sku, item.title, 'tangibles', 'usd', item.cents, false,
             true, 2, 2500, item.cents - item.cents / 4, item.blank::text)
    ) then
      raise exception 'Review existing catalog row for %', item.sku;
    end if;
    insert into public.merch_catalog (
      sku, title, category, unit_price_cents, currency, active, reward_eligible,
      reward_points_per_cent, max_reward_discount_bps, min_cash_cents, requires_size, metadata
    ) values (
      item.sku, item.title, 'tangibles', item.cents, 'usd', false, true,
      2, 2500, item.cents - item.cents / 4, false,
      case when item.blank is null then '{"nova_manual_ready":false}'::jsonb
           else jsonb_build_object('printful_variant_id', item.blank) end
    ) on conflict (sku) do nothing;
  end loop;

  -- Preserve history, other plushies and all unrelated catalog entries.
  update public.merch_catalog set active = false, updated_at = now()
  where sku = any(plushies) and category = 'plushies' and active;
end $review$;
commit;
