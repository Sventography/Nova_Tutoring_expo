-- Pending review only. Do not apply this file from the app, a deploy, or CI.
-- Night Studio consumer entitlements, 10-minute demo usage, and Stripe webhook
-- idempotency. Apply only with Eric's approval after the matching server routes
-- are ready. This proposal does not enable checkout or write production rows.

begin;

create table if not exists public.night_studio_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null,
  tier text not null default 'none',
  billing_period text,
  status text not null default 'none',
  pro_badge boolean not null default false,
  stripe_customer_id text,
  stripe_subscription_id text,
  apple_original_transaction_id text,
  current_period_end timestamptz,
  updated_at timestamptz not null default now(),
  constraint night_studio_entitlements_source_check
    check (source in ('stripe', 'apple')),
  constraint night_studio_entitlements_tier_check
    check (tier in ('none', 'standard', 'premium', 'pro')),
  constraint night_studio_entitlements_period_check
    check (billing_period is null or billing_period in ('monthly', 'annual')),
  constraint night_studio_entitlements_status_check
    check (status in ('none', 'active', 'trialing', 'past_due', 'canceled', 'expired', 'incomplete')),
  constraint night_studio_entitlements_user_source_key unique (user_id, source)
);

create unique index if not exists night_studio_entitlements_stripe_subscription_uidx
  on public.night_studio_entitlements (stripe_subscription_id)
  where stripe_subscription_id is not null;

create unique index if not exists night_studio_entitlements_apple_txn_uidx
  on public.night_studio_entitlements (apple_original_transaction_id)
  where apple_original_transaction_id is not null;

create table if not exists public.night_studio_demo_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  device_key_hash text,
  demo_seconds_used integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint night_studio_demo_usage_seconds_check
    check (demo_seconds_used between 0 and 600),
  constraint night_studio_demo_usage_identity_check
    check (user_id is not null or device_key_hash is not null),
  constraint night_studio_demo_usage_hash_check
    check (device_key_hash is null or device_key_hash ~ '^[0-9a-f]{64}$'),
  constraint night_studio_demo_usage_user_key unique (user_id),
  constraint night_studio_demo_usage_device_key unique (device_key_hash)
);

create table if not exists public.night_studio_stripe_webhook_events (
  event_id text primary key,
  event_type text not null,
  processed_at timestamptz not null default now(),
  constraint night_studio_stripe_webhook_events_id_check
    check (char_length(event_id) between 8 and 255)
);

alter table public.night_studio_entitlements enable row level security;
alter table public.night_studio_entitlements force row level security;
alter table public.night_studio_demo_usage enable row level security;
alter table public.night_studio_demo_usage force row level security;
alter table public.night_studio_stripe_webhook_events enable row level security;
alter table public.night_studio_stripe_webhook_events force row level security;

revoke all on public.night_studio_entitlements from public, anon, authenticated;
revoke all on public.night_studio_demo_usage from public, anon, authenticated;
revoke all on public.night_studio_stripe_webhook_events from public, anon, authenticated;

grant select on public.night_studio_entitlements to authenticated;
grant select on public.night_studio_demo_usage to authenticated;
grant select, insert, update, delete on public.night_studio_entitlements to service_role;
grant select, insert, update, delete on public.night_studio_demo_usage to service_role;
grant select, insert, update, delete on public.night_studio_stripe_webhook_events to service_role;

drop policy if exists night_studio_entitlements_select_own on public.night_studio_entitlements;
create policy night_studio_entitlements_select_own
  on public.night_studio_entitlements
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists night_studio_demo_usage_select_own on public.night_studio_demo_usage;
create policy night_studio_demo_usage_select_own
  on public.night_studio_demo_usage
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

commit;
