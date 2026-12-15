-- REVIEW ONLY. Keep outside supabase/migrations. No changes to the existing
-- order or quote RPCs, prior catalog rows, vendor mappings, or payment flags.
-- Compare the existing catalog/order schema and RPCs before staging this file.
-- See MERCH_VARIANTS.md for prerequisites and a disposable regression test.

begin;

-- A variant SKU identifies color or design. The existing order.size field
-- identifies clothing size, including the one-size hat and beanie.
create or replace function public.nova_merch_variant_specs()
returns table (
  sku text, base_sku text, title text, price_cents integer,
  color text, design text, sizes text[]
)
language sql immutable security invoker
set search_path = pg_catalog, pg_temp
as $$
  with garments(base, name, cents, options) as (
    values
      ('hoodie_nova', 'Nova Hoodie', 12000, array['S','M','L','XL','2XL','3XL','4XL','5XL']),
      ('tee_nova_glow', 'Nova Glow Tee', 8000, array['XS','S','M','L','XL','2XL','3XL','4XL','5XL']),
      ('sweat_bottoms', 'Sweat Bottoms', 7000, array['S','M','L','XL','2XL','3XL']),
      ('hat', 'Hat', 6000, array['One size']),
      ('beanie_nova', 'Nova Beanie', 4500, array['One size'])
  )
  select g.base || '_' || c.suffix, g.base, g.name || ' — ' || c.label,
         g.cents, c.label, null::text, g.options
    from garments g
    cross join (values ('navy','Navy'), ('maroon','Maroon'), ('sport_grey','Sport Grey')) c(suffix,label)
   where c.suffix <> 'sport_grey' or g.base in ('hoodie_nova','tee_nova_glow')
  union all
  select k.id, 'keychain_nova', 'Nova Keychain — ' || k.label,
         3000, null::text, k.label, array[]::text[]
    from (values ('keychain_logo','Logo'), ('keychain_lunis','Lunis'),
                 ('keychain_nova_charm','Nova')) k(id,label);
$$;

revoke all on function public.nova_merch_variant_specs() from public, anon, authenticated;
grant execute on function public.nova_merch_variant_specs() to service_role;

-- Abort rather than creating a partial family or shadowing an unrelated SKU.
do $$
begin
  if exists (
    select 1 from public.nova_merch_variant_specs() s
    left join public.merch_catalog b on b.sku = s.base_sku
    where b.sku is null or b.unit_price_cents is distinct from s.price_cents
       or b.currency is distinct from 'usd'
  ) then
    raise exception 'Review missing merchandise bases or USD price differences first';
  end if;
  if exists (
    select 1 from public.nova_merch_variant_specs() s
    join public.merch_catalog c on lower(regexp_replace(c.sku, '[[:space:]]+', '', 'g')) in (s.sku, s.base_sku)
    where c.sku <> s.base_sku and (
      c.sku <> s.sku or c.metadata->>'nova_variant_base' is distinct from s.base_sku
    )
  ) then
    raise exception 'Review pre-existing merchandise SKU collisions first';
  end if;
end $$;

-- Copy each base's actual reward policy. Do not inherit an existing Stripe
-- price, Black Printful variant, design URL or inventory flag via metadata.
insert into public.merch_catalog (
  sku, title, category, unit_price_cents, currency, active, reward_eligible,
  reward_points_per_cent, max_reward_discount_bps, min_cash_cents, requires_size, metadata
)
select s.sku, s.title, b.category, b.unit_price_cents, b.currency, false, b.reward_eligible,
       b.reward_points_per_cent, b.max_reward_discount_bps, b.min_cash_cents, s.color is not null,
       jsonb_strip_nulls(jsonb_build_object(
         'nova_variant_base', s.base_sku, 'nova_color', s.color, 'nova_design', s.design,
         'nova_manual_ready', case when s.design is not null then false end
       ))
from public.nova_merch_variant_specs() s
join public.merch_catalog b on b.sku = s.base_sku
on conflict (sku) do nothing;

-- Shared check for preflight and reservation. The latter rechecks the exact
-- mapping inside the same transaction that creates the merch order.
create or replace function public.nova_merch_variant_snapshot(p_sku text, p_size text)
returns jsonb language plpgsql stable security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  spec record;
  mapping record;
  entry jsonb;
begin
  select s.*, c.metadata into spec
  from public.nova_merch_variant_specs() s
  join public.merch_catalog c on c.sku = s.sku
  join public.merch_catalog b on b.sku = s.base_sku
  where s.sku = p_sku and b.active and c.active
    and c.title = s.title and c.category = b.category
    and c.requires_size = (s.color is not null)
    and c.metadata->>'nova_variant_base' = s.base_sku
    and c.metadata->>'nova_color' is not distinct from s.color
    and c.metadata->>'nova_design' is not distinct from s.design
    and c.unit_price_cents = s.price_cents and b.unit_price_cents = s.price_cents
    and c.currency = 'usd' and b.currency = 'usd'
    and (c.reward_eligible, c.reward_points_per_cent, c.max_reward_discount_bps, c.min_cash_cents)
        is not distinct from
        (b.reward_eligible, b.reward_points_per_cent, b.max_reward_discount_bps, b.min_cash_cents);
  if not found then return null; end if;

  if spec.design is not null then
    -- Manual inventory must be reviewed separately for each design.
    if p_size is not null or spec.metadata->'nova_manual_ready' is distinct from 'true'::jsonb then
      return null;
    end if;
    return jsonb_build_object('nova_sku', p_sku, 'nova_design', spec.design);
  end if;

  if p_size is null or not (p_size = any(spec.sizes)) then return null; end if;
  -- Match the fulfillment resolver's case/whitespace comparison. Reject
  -- ambiguous options instead of falling back to a different color or size.
  begin
    select v.printful_variant_id, v.printful_files into strict mapping
      from public.merch_printful_variants v
     where v.sku = p_sku and v.active
       and lower(btrim(regexp_replace(v.option, '[[:space:]]+', ' ', 'g'))) = lower(p_size);
  exception when no_data_found or too_many_rows then
    return null;
  end;
  if not coalesce(mapping.printful_variant_id > 0, false)
     or jsonb_typeof(mapping.printful_files) is distinct from 'array'
     or jsonb_array_length(mapping.printful_files) not between 1 and 8 then
    return null;
  end if;

  -- Distinct colors and sizes in this product family require distinct blanks.
  if exists (
    select 1 from public.merch_printful_variants v
     where v.active and v.printful_variant_id = mapping.printful_variant_id
       and (v.sku = spec.base_sku or v.sku in (
         select s.sku from public.nova_merch_variant_specs() s where s.base_sku = spec.base_sku
       ))
       and (v.sku <> p_sku or lower(v.option) <> lower(p_size))
  ) then return null; end if;

  for entry in select value from jsonb_array_elements(mapping.printful_files) loop
    if jsonb_typeof(entry) <> 'object' then return null; end if;
    if entry ? 'product_template_id' then
      if coalesce(entry->>'product_template_id','') !~ '^[1-9][0-9]*$' then return null; end if;
    elsif entry ? 'url' then
      if coalesce(entry->>'url','') !~ '^https://[^/[:space:]]+/[^[:space:]]+$'
         or char_length(entry->>'url') > 500
         or entry->>'url' ~* '(REPLACE_WITH|placeholder|://(www\.)?example\.(com|org|net)/|\.invalid/)' then
        return null;
      end if;
    elsif coalesce(entry->>'id','') !~ '^[1-9][0-9]*$' then
      return null;
    end if;
  end loop;

  return jsonb_build_object('nova_sku', p_sku, 'nova_color', spec.color,
                            'nova_size', p_size, 'nova_printful_variant_id', mapping.printful_variant_id);
end;
$$;

revoke all on function public.nova_merch_variant_snapshot(text,text) from public, anon, authenticated;
grant execute on function public.nova_merch_variant_snapshot(text,text) to service_role;

create or replace function public.nova_merch_variant_available(p_sku text, p_size text)
returns boolean language sql stable security invoker
set search_path = pg_catalog, pg_temp
as $$
  select public.nova_merch_variant_snapshot(p_sku, p_size) is not null;
$$;

revoke all on function public.nova_merch_variant_available(text,text) from public, anon, authenticated;
grant execute on function public.nova_merch_variant_available(text,text) to service_role;

create or replace function public.nova_guard_merch_variant_order()
returns trigger language plpgsql security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  snapshot jsonb;
begin
  snapshot := public.nova_merch_variant_snapshot(new.sku, new.size);
  if snapshot is null or not exists (
    select 1 from public.nova_merch_variant_specs() s
    where s.sku = new.sku and s.title = new.title_snapshot
      and new.unit_price_cents = s.price_cents and new.currency = 'usd'
      and new.quantity = 1 and new.merchandise_subtotal_cents = s.price_cents
  ) then
    raise exception 'Merchandise variant unavailable or order does not match catalog';
  end if;
  if jsonb_typeof(coalesce(new.metadata, '{}'::jsonb)) <> 'object' then
    raise exception 'Invalid order metadata';
  end if;
  new.metadata := (coalesce(new.metadata, '{}'::jsonb)
    - array['nova_sku','nova_color','nova_design','nova_size','nova_printful_variant_id']) || snapshot;
  return new;
end;
$$;

revoke all on function public.nova_guard_merch_variant_order() from public, anon, authenticated;
grant execute on function public.nova_guard_merch_variant_order() to service_role;

-- Limit the trigger to these exact new SKUs. Never gate existing products or
-- later webhook updates, including paid orders whose stock has since changed.
drop trigger if exists nova_guard_merch_variant_order on public.merch_orders;
do $$
declare
  variant_skus text[];
begin
  select array_agg(s.sku order by s.sku) into variant_skus from public.nova_merch_variant_specs() s;
  execute format(
    'create trigger nova_guard_merch_variant_order before insert on public.merch_orders
     for each row when (new.sku = any (%L::text[]))
     execute function public.nova_guard_merch_variant_order()', variant_skus
  );
end $$;

commit;
