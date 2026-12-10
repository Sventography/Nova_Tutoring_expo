-- Printful variant map and fulfillment columns for physical merchandise.
-- File only: do not apply this from the app, and do not run it against a
-- live database as part of shipping the code. Apply it once, in the SQL
-- editor, before PRINTFUL_FULFILLMENT_ENABLED is turned on.
--
-- public.merch_orders must already exist (the merchandise checkout schema).
-- Plushies and keychains are intentionally absent. Leave them unmapped so
-- the server flags those orders for manual handling.

begin;

do $$
begin
  if to_regclass('public.merch_orders') is null then
    raise exception
      'public.merch_orders must exist before printful fulfillment columns can be added';
  end if;
end $$;

create table if not exists public.merch_printful_variants (
  id bigint generated always as identity primary key,
  sku text not null,
  option text not null default '',
  printful_variant_id bigint not null,
  printful_files jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint merch_printful_variants_sku_check check (
    sku = btrim(sku)
    and char_length(sku) between 1 and 80
  ),
  constraint merch_printful_variants_option_check check (
    option = btrim(option)
    and char_length(option) <= 120
  ),
  constraint merch_printful_variants_variant_check check (
    printful_variant_id > 0
  ),
  constraint merch_printful_variants_files_check check (
    jsonb_typeof(printful_files) = 'array'
    and jsonb_array_length(printful_files) <= 8
  )
);

comment on table public.merch_printful_variants is
  'Service-role map from a Nova SKU plus size/phone option to a Printful catalog variant and design files.';

comment on column public.merch_printful_variants.option is
  'Clothing size or phone model. Empty string means the SKU has no option. Match is case-insensitive.';

comment on column public.merch_printful_variants.printful_variant_id is
  'Printful catalog variant id. Not a sync-variant id and not a Stripe price.';

comment on column public.merch_printful_variants.printful_files is
  'Design files sent with the order, e.g. [{"type":"default","url":"https://..."}].';

create unique index if not exists merch_printful_variants_sku_option_key
  on public.merch_printful_variants (sku, lower(option));

alter table public.merch_printful_variants enable row level security;
alter table public.merch_printful_variants force row level security;

revoke all on table public.merch_printful_variants from public, anon, authenticated;
grant select, insert, update, delete on table public.merch_printful_variants to service_role;

grant usage, select on sequence public.merch_printful_variants_id_seq to service_role;

-- No policies. anon and authenticated stay denied. service_role bypasses RLS.

alter table public.merch_orders
  add column if not exists printful_order_id text,
  add column if not exists fulfillment_status text,
  add column if not exists tracking_number text,
  add column if not exists tracking_url text,
  add column if not exists carrier text,
  add column if not exists fulfillment_error text;

comment on column public.merch_orders.printful_order_id is
  'Printful order id. The Printful external_id is this row''s UUID without dashes.';

comment on column public.merch_orders.fulfillment_status is
  'draft, submitted, submitting, manual, failed, shipped, delivered, returned, canceled, refunded, or printful_failed.';

comment on column public.merch_orders.fulfillment_error is
  'Short operational error for the shop owner. Must not contain API tokens.';

alter table public.merch_orders
  drop constraint if exists merch_orders_fulfillment_status_check;

alter table public.merch_orders
  add constraint merch_orders_fulfillment_status_check
  check (
    fulfillment_status is null
    or fulfillment_status in (
      'submitting',
      'draft',
      'submitted',
      'manual',
      'failed',
      'shipped',
      'delivered',
      'returned',
      'canceled',
      'refunded',
      'printful_failed'
    )
  );

-- One Printful order id belongs to one Nova order. Rows with no
-- Printful id stay out of the index, so nulls are not unique.
drop index if exists public.merch_orders_printful_order_id_idx;
create unique index merch_orders_printful_order_id_idx
  on public.merch_orders (printful_order_id)
  where printful_order_id is not null;

commit;
