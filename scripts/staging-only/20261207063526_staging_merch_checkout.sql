-- STAGING ONLY: additive merchandise checkout contracts. Never run against production.
-- No customer rows, earned-reward triggers or existing wallet changes.
DO $$ BEGIN IF to_regclass('public.merch_orders') IS NOT NULL THEN RAISE EXCEPTION 'Fresh staging merchandise schema required'; END IF; END $$;
CREATE TABLE public.merch_reward_wallets (
  user_id uuid NOT NULL,
  balance bigint DEFAULT 0 NOT NULL,
  lifetime_earned bigint DEFAULT 0 NOT NULL,
  lifetime_redeemed bigint DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.merch_reward_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  user_id uuid NOT NULL,
  direction text NOT NULL,
  amount bigint NOT NULL,
  source_type text NOT NULL,
  source_key text NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.merch_catalog (
  sku text NOT NULL,
  title text NOT NULL,
  category text NOT NULL,
  unit_price_cents integer NOT NULL,
  currency text DEFAULT 'usd'::text NOT NULL,
  active boolean DEFAULT true NOT NULL,
  reward_eligible boolean DEFAULT true NOT NULL,
  reward_points_per_cent integer DEFAULT 2 NOT NULL,
  max_reward_discount_bps integer DEFAULT 2500 NOT NULL,
  min_cash_cents integer NOT NULL,
  requires_size boolean DEFAULT false NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.merch_orders (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  sku text NOT NULL,
  title_snapshot text NOT NULL,
  category_snapshot text NOT NULL,
  unit_price_cents integer NOT NULL,
  quantity integer DEFAULT 1 NOT NULL,
  merchandise_subtotal_cents integer NOT NULL,
  reward_points_reserved bigint DEFAULT 0 NOT NULL,
  reward_discount_cents integer DEFAULT 0 NOT NULL,
  merchandise_cash_due_cents integer NOT NULL,
  currency text DEFAULT 'usd'::text NOT NULL,
  size text,
  shipping jsonb DEFAULT '{}'::jsonb NOT NULL,
  status text DEFAULT 'reserved'::text NOT NULL,
  payment_provider text,
  payment_reference text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  paid_at timestamp with time zone,
  cancelled_at timestamp with time zone,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  shipping_amount_cents integer DEFAULT 0 NOT NULL,
  tax_amount_cents integer DEFAULT 0 NOT NULL,
  payment_total_cents integer
);
CREATE TABLE public.merch_reward_reservations (
  order_id uuid NOT NULL,
  user_id uuid NOT NULL,
  reward_points bigint NOT NULL,
  reward_discount_cents integer NOT NULL,
  status text DEFAULT 'reserved'::text NOT NULL,
  reserved_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  captured_at timestamp with time zone,
  released_at timestamp with time zone,
  release_reason text,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL
);
CREATE TABLE public.merch_order_notifications (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  order_id uuid NOT NULL,
  kind text NOT NULL,
  recipient text NOT NULL,
  provider text DEFAULT 'resend'::text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  attempts integer DEFAULT 0 NOT NULL,
  idempotency_key text NOT NULL,
  provider_message_id text,
  lease_until timestamp with time zone,
  first_attempt_at timestamp with time zone,
  last_attempt_at timestamp with time zone,
  sent_at timestamp with time zone,
  last_error text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  payload jsonb
);
ALTER TABLE public.merch_reward_wallets ADD CONSTRAINT merch_reward_wallets_balance_check CHECK ((balance >= 0));
ALTER TABLE public.merch_reward_wallets ADD CONSTRAINT merch_reward_wallets_lifetime_earned_check CHECK ((lifetime_earned >= 0));
ALTER TABLE public.merch_reward_wallets ADD CONSTRAINT merch_reward_wallets_lifetime_redeemed_check CHECK ((lifetime_redeemed >= 0));
ALTER TABLE public.merch_reward_wallets ADD CONSTRAINT merch_reward_wallets_pkey PRIMARY KEY (user_id);
ALTER TABLE public.merch_reward_wallets ADD CONSTRAINT merch_reward_wallets_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.merch_reward_ledger ADD CONSTRAINT merch_reward_ledger_direction_check CHECK ((direction = ANY (ARRAY['earn'::text, 'redeem'::text, 'reversal'::text, 'adjustment'::text])));
ALTER TABLE public.merch_reward_ledger ADD CONSTRAINT merch_reward_ledger_amount_check CHECK ((amount > 0));
ALTER TABLE public.merch_reward_ledger ADD CONSTRAINT merch_reward_ledger_pkey PRIMARY KEY (id);
ALTER TABLE public.merch_reward_ledger ADD CONSTRAINT merch_reward_ledger_user_source_key UNIQUE (user_id, source_key);
ALTER TABLE public.merch_reward_ledger ADD CONSTRAINT merch_reward_ledger_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.merch_catalog ADD CONSTRAINT merch_catalog_category_check CHECK ((category = ANY (ARRAY['plushies'::text, 'clothing'::text, 'tangibles'::text])));
ALTER TABLE public.merch_catalog ADD CONSTRAINT merch_catalog_unit_price_cents_check CHECK ((unit_price_cents > 0));
ALTER TABLE public.merch_catalog ADD CONSTRAINT merch_catalog_currency_check CHECK (((currency = lower(currency)) AND (length(currency) = 3)));
ALTER TABLE public.merch_catalog ADD CONSTRAINT merch_catalog_reward_points_per_cent_check CHECK ((reward_points_per_cent > 0));
ALTER TABLE public.merch_catalog ADD CONSTRAINT merch_catalog_max_reward_discount_bps_check CHECK (((max_reward_discount_bps >= 0) AND (max_reward_discount_bps <= 10000)));
ALTER TABLE public.merch_catalog ADD CONSTRAINT merch_catalog_min_cash_cents_check CHECK ((min_cash_cents >= 0));
ALTER TABLE public.merch_catalog ADD CONSTRAINT merch_catalog_check CHECK ((min_cash_cents <= unit_price_cents));
ALTER TABLE public.merch_catalog ADD CONSTRAINT merch_catalog_pkey PRIMARY KEY (sku);
ALTER TABLE public.merch_orders ADD CONSTRAINT merch_orders_unit_price_cents_check CHECK ((unit_price_cents > 0));
ALTER TABLE public.merch_orders ADD CONSTRAINT merch_orders_quantity_check CHECK ((quantity = 1));
ALTER TABLE public.merch_orders ADD CONSTRAINT merch_orders_merchandise_subtotal_cents_check CHECK ((merchandise_subtotal_cents > 0));
ALTER TABLE public.merch_orders ADD CONSTRAINT merch_orders_reward_points_reserved_check CHECK ((reward_points_reserved >= 0));
ALTER TABLE public.merch_orders ADD CONSTRAINT merch_orders_reward_discount_cents_check CHECK ((reward_discount_cents >= 0));
ALTER TABLE public.merch_orders ADD CONSTRAINT merch_orders_merchandise_cash_due_cents_check CHECK ((merchandise_cash_due_cents >= 0));
ALTER TABLE public.merch_orders ADD CONSTRAINT merch_orders_status_check CHECK ((status = ANY (ARRAY['reserved'::text, 'payment_pending'::text, 'paid'::text, 'cancelled'::text, 'expired'::text, 'fulfilled'::text, 'refunded'::text])));
ALTER TABLE public.merch_orders ADD CONSTRAINT merch_orders_pkey PRIMARY KEY (id);
ALTER TABLE public.merch_orders ADD CONSTRAINT merch_orders_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.merch_reward_reservations ADD CONSTRAINT merch_reward_reservations_reward_points_check CHECK ((reward_points > 0));
ALTER TABLE public.merch_reward_reservations ADD CONSTRAINT merch_reward_reservations_reward_discount_cents_check CHECK ((reward_discount_cents > 0));
ALTER TABLE public.merch_reward_reservations ADD CONSTRAINT merch_reward_reservations_status_check CHECK ((status = ANY (ARRAY['reserved'::text, 'captured'::text, 'released'::text, 'expired'::text])));
ALTER TABLE public.merch_reward_reservations ADD CONSTRAINT merch_reward_reservations_pkey PRIMARY KEY (order_id);
ALTER TABLE public.merch_reward_reservations ADD CONSTRAINT merch_reward_reservations_order_id_fkey FOREIGN KEY (order_id) REFERENCES merch_orders(id) ON DELETE CASCADE;
ALTER TABLE public.merch_reward_reservations ADD CONSTRAINT merch_reward_reservations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.merch_orders ADD CONSTRAINT merch_orders_shipping_amount_cents_check CHECK ((shipping_amount_cents >= 0));
ALTER TABLE public.merch_orders ADD CONSTRAINT merch_orders_tax_amount_cents_check CHECK ((tax_amount_cents >= 0));
ALTER TABLE public.merch_orders ADD CONSTRAINT merch_orders_payment_total_cents_check CHECK (((payment_total_cents IS NULL) OR (payment_total_cents >= 0)));
ALTER TABLE public.merch_order_notifications ADD CONSTRAINT merch_order_notifications_kind_check CHECK ((kind = ANY (ARRAY['customer_confirmation'::text, 'owner_fulfillment'::text])));
ALTER TABLE public.merch_order_notifications ADD CONSTRAINT merch_order_notifications_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'sending'::text, 'sent'::text, 'failed'::text])));
ALTER TABLE public.merch_order_notifications ADD CONSTRAINT merch_order_notifications_attempts_check CHECK ((attempts >= 0));
ALTER TABLE public.merch_order_notifications ADD CONSTRAINT merch_order_notifications_pkey PRIMARY KEY (id);
ALTER TABLE public.merch_order_notifications ADD CONSTRAINT merch_order_notifications_order_kind_key UNIQUE (order_id, kind);
ALTER TABLE public.merch_order_notifications ADD CONSTRAINT merch_order_notifications_idempotency_key_key UNIQUE (idempotency_key);
ALTER TABLE public.merch_order_notifications ADD CONSTRAINT merch_order_notifications_order_id_fkey FOREIGN KEY (order_id) REFERENCES merch_orders(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX merch_orders_payment_reference_unique ON public.merch_orders(payment_provider,payment_reference) WHERE payment_reference IS NOT NULL;
CREATE OR REPLACE FUNCTION public.nova_cancel_merch_checkout_order(p_order_id uuid, p_reason text DEFAULT 'cancelled'::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_order public.merch_orders%rowtype;
  v_reason text := left(trim(coalesce(p_reason, 'cancelled')), 500);
  v_expired boolean := (lower(v_reason) = 'expired');
begin
  select o.*
  into v_order
  from public.merch_orders o
  where o.id = p_order_id
  for update;

  if not found then
    return false;
  end if;

  if v_order.status in ('paid', 'fulfilled', 'refunded') then
    return false;
  end if;

  if v_order.reward_points_reserved > 0 then
    perform public.nova_release_merch_reward_reservation(
      p_order_id,
      case when v_expired then 'expired' else v_reason end
    );
  else
    update public.merch_orders
    set
      status = case when v_expired then 'expired' else 'cancelled' end,
      cancelled_at = now(),
      updated_at = now()
    where id = p_order_id
      and status in ('reserved', 'payment_pending');
  end if;

  return true;
end;
$function$;

REVOKE ALL ON FUNCTION public.nova_cancel_merch_checkout_order(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nova_cancel_merch_checkout_order(uuid,text) TO service_role;
CREATE OR REPLACE FUNCTION public.nova_capture_merch_reward_reservation(p_order_id uuid, p_payment_reference text DEFAULT NULL::text, p_payment_provider text DEFAULT 'stripe'::text)
 RETURNS TABLE(captured boolean, reward_points_debited bigint, wallet_balance bigint, order_status text)
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_order public.merch_orders%rowtype;
  v_res public.merch_reward_reservations%rowtype;
  v_debit_applied boolean := false;
  v_balance bigint := 0;
  v_lifetime_earned bigint := 0;
  v_lifetime_redeemed bigint := 0;
begin
  select o.*
  into v_order
  from public.merch_orders o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception 'Unknown merchandise order';
  end if;

  select r.*
  into v_res
  from public.merch_reward_reservations r
  where r.order_id = p_order_id
  for update;

  if not found then
    raise exception 'Order has no Reward reservation';
  end if;

  if v_res.status = 'captured' then
    select coalesce(w.balance, 0)
    into v_balance
    from public.merch_reward_wallets w
    where w.user_id = v_order.user_id;

    return query
    select
      false,
      v_res.reward_points,
      coalesce(v_balance, 0),
      v_order.status;
    return;
  end if;

  if v_res.status <> 'reserved' then
    raise exception 'Reward reservation is not active';
  end if;

  if v_res.expires_at <= now() then
    perform public.nova_release_merch_reward_reservation(
      p_order_id,
      'expired'
    );
    raise exception 'Reward reservation has expired';
  end if;

  if v_order.merchandise_cash_due_cents > 0
     and trim(coalesce(p_payment_reference, '')) = '' then
    raise exception 'Verified payment reference is required before capture';
  end if;

  select
    d.applied,
    d.balance,
    d.lifetime_earned,
    d.lifetime_redeemed
  into
    v_debit_applied,
    v_balance,
    v_lifetime_earned,
    v_lifetime_redeemed
  from public.nova_merch_reward_debit(
    v_order.user_id,
    v_res.reward_points,
    'merch_redemption',
    'merch_order:' || p_order_id::text || ':capture',
    jsonb_build_object(
      'orderId', p_order_id,
      'sku', v_order.sku,
      'rewardDiscountCents', v_res.reward_discount_cents,
      'policyVersion', '3A'
    )
  ) d;

  if not coalesce(v_debit_applied, false) then
    if exists (
      select 1
      from public.merch_reward_ledger l
      where l.user_id = v_order.user_id
        and l.source_key =
          'merch_order:' || p_order_id::text || ':capture'
        and l.direction = 'redeem'
    ) then
      v_debit_applied := true;
    else
      raise exception 'Reward debit was not applied';
    end if;
  end if;

  update public.merch_reward_reservations r
  set
    status = 'captured',
    captured_at = now()
  where r.order_id = p_order_id;

  update public.merch_orders o
  set
    status = 'paid',
    payment_provider =
      nullif(trim(coalesce(p_payment_provider, '')), ''),
    payment_reference =
      nullif(trim(coalesce(p_payment_reference, '')), ''),
    paid_at = now(),
    updated_at = now()
  where o.id = p_order_id;

  return query
  select
    true,
    v_res.reward_points,
    coalesce(v_balance, 0),
    'paid'::text;
end;
$function$;

REVOKE ALL ON FUNCTION public.nova_capture_merch_reward_reservation(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nova_capture_merch_reward_reservation(uuid,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.nova_claim_merch_notification(p_order_id uuid, p_kind text, p_recipient text, p_idempotency_key text, p_payload jsonb, p_lease_seconds integer DEFAULT 300)
 RETURNS TABLE(claimed boolean, notification_id uuid, notification_status text, attempts integer, idempotency_key text, recipient text, payload jsonb)
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_order public.merch_orders%rowtype;
  v_row public.merch_order_notifications%rowtype;

  v_kind text := lower(trim(coalesce(p_kind, '')));
  v_recipient text := trim(coalesce(p_recipient, ''));
  v_key text := trim(coalesce(p_idempotency_key, ''));

  v_lease_seconds integer :=
    greatest(
      30,
      least(
        900,
        coalesce(p_lease_seconds, 300)
      )
    );
begin
  if p_order_id is null then
    raise exception 'p_order_id is required';
  end if;

  if v_kind not in (
    'customer_confirmation',
    'owner_fulfillment'
  ) then
    raise exception 'Unknown merchandise notification kind';
  end if;

  if v_recipient = '' then
    raise exception 'Notification recipient is required';
  end if;

  if v_key = '' then
    raise exception 'Notification idempotency key is required';
  end if;

  if p_payload is null
     or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Notification payload must be a JSON object';
  end if;

  select o.*
  into v_order
  from public.merch_orders o
  where o.id = p_order_id
  for share;

  if not found then
    raise exception 'Unknown merchandise order';
  end if;

  if v_order.status not in ('paid', 'fulfilled') then
    raise exception 'Merchandise order is not paid';
  end if;

  -- First claim freezes recipient + exact Resend request body.
  insert into public.merch_order_notifications (
    order_id,
    kind,
    recipient,
    provider,
    status,
    attempts,
    idempotency_key,
    payload,
    created_at,
    updated_at
  )
  values (
    p_order_id,
    v_kind,
    v_recipient,
    'staging_capture',
    'pending',
    0,
    v_key,
    p_payload,
    now(),
    now()
  )
  on conflict (order_id, kind) do nothing;

  select n.*
  into v_row
  from public.merch_order_notifications n
  where n.order_id = p_order_id
    and n.kind = v_kind
  for update;

  if not found then
    raise exception 'Could not load merchandise notification';
  end if;

  -- Deterministic key must never silently change for one order/kind pair.
  if v_row.idempotency_key <> v_key then
    raise exception 'Notification idempotency key does not match';
  end if;

  -- The stored payload/recipient are authoritative on every retry.
  -- This is what guarantees Resend sees the exact same request body.
  if v_row.payload is null then
    update public.merch_order_notifications
    set
      payload = p_payload,
      recipient = v_recipient,
      updated_at = now()
    where id = v_row.id
    returning *
    into v_row;
  end if;

  if v_row.status = 'sent' then
    return query
    select
      false,
      v_row.id,
      v_row.status,
      v_row.attempts,
      v_row.idempotency_key,
      v_row.recipient,
      v_row.payload;
    return;
  end if;

  -- Another worker currently owns an unexpired lease.
  if v_row.status = 'sending'
     and v_row.lease_until is not null
     and v_row.lease_until > now() then
    return query
    select
      false,
      v_row.id,
      v_row.status,
      v_row.attempts,
      v_row.idempotency_key,
      v_row.recipient,
      v_row.payload;
    return;
  end if;

  update public.merch_order_notifications
  set
    status = 'sending',
    attempts = merch_order_notifications.attempts + 1,
    lease_until =
      now() + make_interval(secs => v_lease_seconds),
    first_attempt_at =
      coalesce(first_attempt_at, now()),
    last_attempt_at = now(),
    last_error = null,
    updated_at = now()
  where id = v_row.id
  returning *
  into v_row;

  return query
  select
    true,
    v_row.id,
    v_row.status,
    v_row.attempts,
    v_row.idempotency_key,
    v_row.recipient,
    v_row.payload;
end;
$function$;

REVOKE ALL ON FUNCTION public.nova_claim_merch_notification(uuid,text,text,text,jsonb,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nova_claim_merch_notification(uuid,text,text,text,jsonb,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.nova_complete_merch_notification(p_order_id uuid, p_kind text, p_provider_message_id text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_kind text := lower(trim(coalesce(p_kind, '')));
begin
  update public.merch_order_notifications
  set
    status = 'sent',
    provider_message_id = coalesce(
      nullif(trim(coalesce(p_provider_message_id, '')), ''),
      provider_message_id
    ),
    lease_until = null,
    sent_at = coalesce(sent_at, now()),
    last_error = null,
    updated_at = now()
  where order_id = p_order_id
    and kind = v_kind
    and status <> 'sent';

  return exists (
    select 1
    from public.merch_order_notifications n
    where n.order_id = p_order_id
      and n.kind = v_kind
      and n.status = 'sent'
  );
end;
$function$;

REVOKE ALL ON FUNCTION public.nova_complete_merch_notification(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nova_complete_merch_notification(uuid,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.nova_create_merch_checkout_order(p_user_id uuid, p_sku text, p_requested_reward_points bigint DEFAULT 0, p_size text DEFAULT NULL::text, p_shipping jsonb DEFAULT '{}'::jsonb, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS TABLE(order_id uuid, sku text, title text, currency text, merchandise_subtotal_cents integer, reward_points_reserved bigint, reward_discount_cents integer, merchandise_cash_due_cents integer, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_order_id uuid := gen_random_uuid();
  v_item public.merch_catalog%rowtype;
  v_quote record;
  v_requested bigint := greatest(0, coalesce(p_requested_reward_points, 0));
  v_expires_at timestamptz := now() + interval '35 minutes';
  v_size text := nullif(trim(coalesce(p_size, '')), '');
  v_shipping_amount_cents integer := 695;
begin
  if p_user_id is null then
    raise exception 'p_user_id is required';
  end if;

  if trim(coalesce(p_sku, '')) = '' then
    raise exception 'p_sku is required';
  end if;

  select c.*
  into v_item
  from public.merch_catalog c
  where c.sku = trim(p_sku)
    and c.active = true
  for share;

  if not found then
    raise exception 'Unknown or inactive merchandise SKU';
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

REVOKE ALL ON FUNCTION public.nova_create_merch_checkout_order(uuid,text,bigint,text,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nova_create_merch_checkout_order(uuid,text,bigint,text,jsonb,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.nova_expire_stale_merch_orders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  r record;
  v_count integer := 0;
begin
  for r in
    select o.id
    from public.merch_orders o
    left join public.merch_reward_reservations rr
      on rr.order_id = o.id
    where o.status in ('reserved', 'payment_pending')
      and (
        (rr.order_id is not null and rr.status = 'reserved'
          and rr.expires_at <= now())
        or
        (rr.order_id is null and o.created_at <= now() - interval '35 minutes')
      )
    order by o.created_at
    for update of o skip locked
  loop
    if public.nova_cancel_merch_checkout_order(r.id, 'expired') then
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$function$;

REVOKE ALL ON FUNCTION public.nova_expire_stale_merch_orders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nova_expire_stale_merch_orders() TO service_role;
CREATE OR REPLACE FUNCTION public.nova_fail_merch_notification(p_order_id uuid, p_kind text, p_error text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_kind text := lower(trim(coalesce(p_kind, '')));
  v_error text := left(trim(coalesce(p_error, 'Notification delivery failed')), 1500);
begin
  update public.merch_order_notifications
  set
    status = 'failed',
    lease_until = null,
    last_error = v_error,
    updated_at = now()
  where order_id = p_order_id
    and kind = v_kind
    and status <> 'sent';

  return exists (
    select 1
    from public.merch_order_notifications n
    where n.order_id = p_order_id
      and n.kind = v_kind
  );
end;
$function$;

REVOKE ALL ON FUNCTION public.nova_fail_merch_notification(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nova_fail_merch_notification(uuid,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.nova_finalize_merch_payment(p_order_id uuid, p_payment_reference text, p_paid_amount_cents integer, p_currency text, p_payment_provider text DEFAULT 'stripe'::text)
 RETURNS TABLE(finalized boolean, reward_points_debited bigint, wallet_balance bigint, order_status text)
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_order public.merch_orders%rowtype;
  v_reference text := trim(coalesce(p_payment_reference, ''));
  v_currency text := lower(trim(coalesce(p_currency, '')));
  v_capture record;
  v_balance bigint := 0;
  v_shipping integer := 0;
  v_expected_pre_tax integer := 0;
  v_tax integer := 0;
begin
  if v_reference = '' then
    raise exception 'Payment reference is required';
  end if;

  select o.*
  into v_order
  from public.merch_orders o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception 'Unknown merchandise order';
  end if;

  if v_order.payment_reference is not null
     and v_order.payment_reference <> v_reference then
    raise exception 'Payment reference does not match order';
  end if;

  v_shipping := greatest(0, coalesce(v_order.shipping_amount_cents, 0));
  v_expected_pre_tax :=
    v_order.merchandise_cash_due_cents + v_shipping;

  if coalesce(p_paid_amount_cents, -1) < v_expected_pre_tax then
    raise exception 'Paid amount is below the server-owned pre-tax order total';
  end if;

  v_tax := p_paid_amount_cents - v_expected_pre_tax;

  if v_currency = ''
     or v_currency <> lower(v_order.currency) then
    raise exception 'Payment currency does not match order';
  end if;

  if v_order.status in ('paid', 'fulfilled') then
    if v_order.payment_total_cents is not null
       and v_order.payment_total_cents <> p_paid_amount_cents then
      raise exception 'Paid amount does not match previously settled order';
    end if;

    select coalesce(w.balance, 0)
    into v_balance
    from public.merch_reward_wallets w
    where w.user_id = v_order.user_id;

    return query
    select
      false,
      v_order.reward_points_reserved,
      coalesce(v_balance, 0),
      v_order.status;
    return;
  end if;

  if v_order.status not in ('reserved', 'payment_pending') then
    raise exception 'Merchandise order is not payable';
  end if;

  update public.merch_orders
  set
    payment_provider =
      trim(coalesce(p_payment_provider, 'stripe')),
    payment_reference = v_reference,
    tax_amount_cents = v_tax,
    payment_total_cents = p_paid_amount_cents,
    updated_at = now()
  where id = p_order_id;

  if v_order.reward_points_reserved > 0 then
    select c.*
    into v_capture
    from public.nova_capture_merch_reward_reservation(
      p_order_id,
      v_reference,
      trim(coalesce(p_payment_provider, 'stripe'))
    ) c;

    return query
    select
      true,
      coalesce(v_capture.reward_points_debited, 0)::bigint,
      coalesce(v_capture.wallet_balance, 0)::bigint,
      'paid'::text;
    return;
  end if;

  update public.merch_orders
  set
    status = 'paid',
    payment_provider =
      trim(coalesce(p_payment_provider, 'stripe')),
    payment_reference = v_reference,
    tax_amount_cents = v_tax,
    payment_total_cents = p_paid_amount_cents,
    paid_at = now(),
    updated_at = now()
  where id = p_order_id;

  select coalesce(w.balance, 0)
  into v_balance
  from public.merch_reward_wallets w
  where w.user_id = v_order.user_id;

  return query
  select
    true,
    0::bigint,
    coalesce(v_balance, 0),
    'paid'::text;
end;
$function$;

REVOKE ALL ON FUNCTION public.nova_finalize_merch_payment(uuid,text,integer,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nova_finalize_merch_payment(uuid,text,integer,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.nova_mark_merch_order_payment_pending(p_order_id uuid, p_payment_reference text, p_payment_provider text DEFAULT 'stripe'::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_order public.merch_orders%rowtype;
  v_reference text := trim(coalesce(p_payment_reference, ''));
  v_provider text := trim(coalesce(p_payment_provider, 'stripe'));
begin
  if v_reference = '' then
    raise exception 'Payment reference is required';
  end if;

  select o.*
  into v_order
  from public.merch_orders o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception 'Unknown merchandise order';
  end if;

  if v_order.status = 'paid' then
    return false;
  end if;

  if v_order.status not in ('reserved', 'payment_pending') then
    raise exception 'Merchandise order is not payable';
  end if;

  if v_order.payment_reference is not null
     and v_order.payment_reference <> v_reference then
    raise exception 'Order already belongs to another payment session';
  end if;

  update public.merch_orders
  set
    status = 'payment_pending',
    payment_provider = v_provider,
    payment_reference = v_reference,
    updated_at = now()
  where id = p_order_id;

  return true;
end;
$function$;

REVOKE ALL ON FUNCTION public.nova_mark_merch_order_payment_pending(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nova_mark_merch_order_payment_pending(uuid,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.nova_merch_quote_for_user(p_user_id uuid, p_sku text, p_requested_reward_points bigint DEFAULT NULL::bigint, p_quantity integer DEFAULT 1)
 RETURNS TABLE(sku text, title text, currency text, quantity integer, unit_price_cents integer, merchandise_subtotal_cents integer, wallet_reward_points bigint, reserved_reward_points bigint, available_reward_points bigint, requested_reward_points bigint, max_reward_points bigint, usable_reward_points bigint, reward_discount_cents integer, merchandise_cash_due_cents integer, reward_points_per_cent integer, max_reward_discount_bps integer, min_cash_cents integer, can_redeem boolean)
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_item public.merch_catalog%rowtype;
  v_wallet bigint := 0;
  v_reserved bigint := 0;
  v_available bigint := 0;
  v_requested bigint := 0;
  v_subtotal integer := 0;
  v_bps_cap_cents integer := 0;
  v_floor_cap_cents integer := 0;
  v_max_discount_cents integer := 0;
  v_max_points bigint := 0;
  v_usable_points bigint := 0;
  v_discount_cents integer := 0;
  v_cash_due integer := 0;
begin
  if p_user_id is null then
    raise exception 'p_user_id is required';
  end if;

  if trim(coalesce(p_sku, '')) = '' then
    raise exception 'p_sku is required';
  end if;

  if coalesce(p_quantity, 0) <> 1 then
    raise exception 'Phase 3A supports quantity=1 only';
  end if;

  select c.*
  into v_item
  from public.merch_catalog c
  where c.sku = trim(p_sku)
    and c.active = true;

  if not found then
    raise exception 'Unknown or inactive merchandise SKU';
  end if;

  if not v_item.reward_eligible then
    raise exception 'This merchandise item is not Reward eligible';
  end if;

  select coalesce(w.balance, 0)
  into v_wallet
  from (select p_user_id as user_id) x
  left join public.merch_reward_wallets w
    on w.user_id = x.user_id;

  select coalesce(sum(r.reward_points), 0)
  into v_reserved
  from public.merch_reward_reservations r
  where r.user_id = p_user_id
    and r.status = 'reserved'
    and r.expires_at > now();

  v_available := greatest(0, v_wallet - v_reserved);
  v_subtotal := v_item.unit_price_cents * p_quantity;

  v_bps_cap_cents :=
    floor(
      v_subtotal::numeric
      * v_item.max_reward_discount_bps::numeric
      / 10000.0
    )::integer;

  v_floor_cap_cents :=
    greatest(
      0,
      v_subtotal - (v_item.min_cash_cents * p_quantity)
    );

  v_max_discount_cents :=
    least(
      v_subtotal,
      v_bps_cap_cents,
      v_floor_cap_cents
    );

  v_max_points :=
    v_max_discount_cents::bigint
    * v_item.reward_points_per_cent::bigint;

  if p_requested_reward_points is null then
    v_requested := v_available;
  else
    v_requested := greatest(0, p_requested_reward_points);
  end if;

  v_usable_points :=
    least(
      v_available,
      v_requested,
      v_max_points
    );

  v_usable_points :=
    v_usable_points
    - mod(
        v_usable_points,
        v_item.reward_points_per_cent::bigint
      );

  v_discount_cents :=
    (v_usable_points / v_item.reward_points_per_cent)::integer;

  v_cash_due :=
    greatest(
      v_item.min_cash_cents * p_quantity,
      v_subtotal - v_discount_cents
    );

  return query
  select
    v_item.sku,
    v_item.title,
    v_item.currency,
    p_quantity,
    v_item.unit_price_cents,
    v_subtotal,
    v_wallet,
    v_reserved,
    v_available,
    v_requested,
    v_max_points,
    v_usable_points,
    v_discount_cents,
    v_cash_due,
    v_item.reward_points_per_cent,
    v_item.max_reward_discount_bps,
    v_item.min_cash_cents * p_quantity,
    (v_usable_points > 0);
end;
$function$;

REVOKE ALL ON FUNCTION public.nova_merch_quote_for_user(uuid,text,bigint,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nova_merch_quote_for_user(uuid,text,bigint,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.nova_merch_reward_debit(p_user_id uuid, p_amount bigint, p_source_type text, p_source_key text, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS TABLE(applied boolean, balance bigint, lifetime_earned bigint, lifetime_redeemed bigint)
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_ledger_id bigint;
  v_balance bigint;
  v_lifetime_earned bigint;
  v_lifetime_redeemed bigint;
begin
  if p_user_id is null then
    raise exception 'p_user_id is required';
  end if;
  if coalesce(p_amount, 0) <= 0 then
    raise exception 'p_amount must be positive';
  end if;
  if btrim(coalesce(p_source_type, '')) = '' then
    raise exception 'p_source_type is required';
  end if;
  if btrim(coalesce(p_source_key, '')) = '' then
    raise exception 'p_source_key is required';
  end if;

  insert into public.merch_reward_wallets (
    user_id, balance, lifetime_earned, lifetime_redeemed
  )
  values (p_user_id, 0, 0, 0)
  on conflict (user_id) do nothing;

  select
    w.balance, w.lifetime_earned, w.lifetime_redeemed
  into v_balance, v_lifetime_earned, v_lifetime_redeemed
  from public.merch_reward_wallets w
  where w.user_id = p_user_id
  for update;

  insert into public.merch_reward_ledger (
    user_id, direction, amount, source_type, source_key, metadata
  )
  values (
    p_user_id, 'redeem', p_amount, btrim(p_source_type),
    btrim(p_source_key), coalesce(p_metadata, '{}'::jsonb)
  )
  on conflict (user_id, source_key) do nothing
  returning id into v_ledger_id;

  if v_ledger_id is null then
    return query
    select false, v_balance, v_lifetime_earned, v_lifetime_redeemed;
    return;
  end if;

  if v_balance < p_amount then
    raise exception 'Insufficient Merch Rewards balance'
      using errcode = 'P0001';
  end if;

  update public.merch_reward_wallets
  set
    balance = merch_reward_wallets.balance - p_amount,
    lifetime_redeemed = merch_reward_wallets.lifetime_redeemed + p_amount,
    updated_at = now()
  where user_id = p_user_id
  returning
    merch_reward_wallets.balance,
    merch_reward_wallets.lifetime_earned,
    merch_reward_wallets.lifetime_redeemed
  into v_balance, v_lifetime_earned, v_lifetime_redeemed;

  return query
  select true, v_balance, v_lifetime_earned, v_lifetime_redeemed;
end;
$function$;

REVOKE ALL ON FUNCTION public.nova_merch_reward_debit(uuid,bigint,text,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nova_merch_reward_debit(uuid,bigint,text,text,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.nova_release_merch_reward_reservation(p_order_id uuid, p_reason text DEFAULT 'released'::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_changed integer := 0;
  v_reason text := left(trim(coalesce(p_reason, 'released')), 500);
begin
  update public.merch_reward_reservations r
  set
    status = case
      when v_reason = 'expired' then 'expired'
      else 'released'
    end,
    released_at = now(),
    release_reason = v_reason
  where r.order_id = p_order_id
    and r.status = 'reserved';

  get diagnostics v_changed = row_count;

  if v_changed > 0 then
    update public.merch_orders o
    set
      status = case
        when v_reason = 'expired' then 'expired'
        else 'cancelled'
      end,
      cancelled_at = now(),
      updated_at = now()
    where o.id = p_order_id
      and o.status in ('reserved', 'payment_pending');
  end if;

  return v_changed > 0;
end;
$function$;

REVOKE ALL ON FUNCTION public.nova_release_merch_reward_reservation(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nova_release_merch_reward_reservation(uuid,text) TO service_role;
ALTER TABLE public.merch_reward_wallets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.merch_reward_wallets FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.merch_reward_wallets TO service_role;
ALTER TABLE public.merch_reward_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.merch_reward_ledger FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.merch_reward_ledger TO service_role;
ALTER TABLE public.merch_catalog ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.merch_catalog FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.merch_catalog TO service_role;
ALTER TABLE public.merch_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.merch_orders FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.merch_orders TO service_role;
ALTER TABLE public.merch_reward_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.merch_reward_reservations FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.merch_reward_reservations TO service_role;
ALTER TABLE public.merch_order_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.merch_order_notifications FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.merch_order_notifications TO service_role;
REVOKE ALL ON SEQUENCE public.merch_reward_ledger_id_seq FROM PUBLIC,anon,authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.merch_reward_ledger_id_seq TO service_role;
INSERT INTO public.merch_catalog(sku,title,category,unit_price_cents,min_cash_cents,metadata) VALUES ('nova-sandbox-plush','Nova sandbox plush test — no goods shipped','plushies',850,638,'{"sandbox_only":true}'::jsonb);
NOTIFY pgrst, 'reload schema';

