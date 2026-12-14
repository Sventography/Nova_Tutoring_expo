# Printful fulfillment setup

Paid Nova merchandise can be sent to Printful after Stripe confirms the payment. The integration is off until you turn it on. Deploying this change does not create Printful orders, does not change `MERCH_CHECKOUT_ENABLED`, and does not change Stripe objects.

Plushies and keychains are never sent to Printful, even if a variant row is added for them. Those orders are marked `manual` and emailed to `SHOP_OWNER_EMAIL`.

Customer shipping stays the existing Stripe flat rate. Printful bills your Printful balance its own production and shipping cost when an order is confirmed. Those are separate charges.

## 1. Printful account

Create the Printful store that will produce Nova apparel and phone cases. Finish Printful's store profile, billing method, and return address before any order is confirmed. Leave Nova's Stripe account alone.

## 2. API token

In Printful, open the store's API settings and create a private token. On the Render service that runs this Flask app, set:

- `PRINTFUL_API_KEY` to that token.

If the token is an account token rather than a single-store token, also set `PRINTFUL_STORE_ID` to the numeric store id (Printful sends it as `X-PF-Store-Id`). Leave `PRINTFUL_STORE_ID` unset for a store token.

Do not put the token in the app, in git, or in `PRINTFUL_FULFILLMENT_ENABLED`.

## 3. Build the products

In Printful, create the products you actually sell on demand (tees, hoodie, beanie, pajamas, sweat bottoms, hat, phone cases). Use your print files. For each size or phone model, copy the **catalog variant id** and the public HTTPS URL (or Printful file id) of the design.

Nova's $6.95 checkout shipping is not sent to Printful as a shipping price. Printful uses `STANDARD` unless you change the code.

## 4. Fill in the variant map

Apply `supabase/migrations/20261209220000_merch_printful_fulfillment.sql` in the Supabase SQL editor for the Nova database. This file is not applied by the server.

The migration adds `merch_printful_variants` (service-role only, RLS on, no client policies) and fulfillment columns on `merch_orders`: `printful_order_id`, `fulfillment_status`, `tracking_number`, `tracking_url`, `carrier`, `fulfillment_error`.

`supabase/seeds/merch_printful_variants.template.json` lists every size and phone model the app can store. Catalog variant ids that were confirmed against Printful's public catalog are filled in. Rows Printful does not sell as one product (the pajama set and the stationery set) keep a null id and say `unverified`. Every row is inactive, and the design file URLs are still placeholders. Do not insert it unchanged. Edit a copy, replace the design URLs, then insert only the rows you built. `option` is the clothing size or phone model stored on the order's `size` field, and it matches the app picker. The server matches it case-insensitively. An empty option is the stationery set and each pillow.

```sql
insert into public.merch_printful_variants
  (sku, option, printful_variant_id, printful_files, active)
values (
  'hoodie_nova',
  'M',
  401200000,
  '[{"type":"default","url":"https://cdn.example.com/hoodie-front.png"}]'::jsonb,
  true
);
```

Use the real catalog variant id and a public `https` design URL. Each file object needs a `url` or a numeric Printful file `id`. A `product_template_id` on a file object is also accepted. Rows without a design ref are not submitted.

## 5. Webhook

Generate a long random `PRINTFUL_WEBHOOK_SECRET` and set it on Render. In Printful, set the webhook URL to the Flask origin (the Render service, not the Vercel app):

`https://<render-host>/api/merch/printful/webhook?secret=<PRINTFUL_WEBHOOK_SECRET>`

or, as a path segment:

`https://<render-host>/api/merch/printful/webhook/<PRINTFUL_WEBHOOK_SECRET>`

Subscribe to `package_shipped`, `package_returned`, `order_failed`, `order_canceled`, and `order_refunded`.

Printful's dashboard stores a URL and cannot set custom headers, on webhook v1 or v2. v1 authenticates with the secret in that URL. The comparison is constant-time. The same secret is also accepted in `X-Printful-Webhook-Secret` or `Authorization: Bearer` when the caller can set a header. Application logs replace the query value and the path segment with `[redacted]`. Render's access logs may still show the full URL, so keep those logs private. The secret is not written into `/api/merch/config`.

Webhook v2 is also URL-only. Printful signs the raw body with HMAC-SHA256 and sends the hex digest in `x-pf-webhook-signature`. `x-pf-webhook-public-key` identifies which Printful configuration signed it. For v2, set `PRINTFUL_WEBHOOK_SECRET` to the hex `secret_key` Printful returns (it is decoded from hex before the HMAC) and you can omit `?secret=` from the URL. A request that includes a signature is accepted only when that signature matches. A bad signature is rejected even if the URL secret is right.

`package_shipped` stores the carrier, tracking number, and https tracking link, then emails the customer through the existing Resend notification helper. One tracking email is sent per order. Sending `package_shipped` again while the order is already `shipped` retries that email and does not create a second one.

Status changes from a webhook only move forward. `manual` is never overwritten. `order_failed`, `order_canceled`, and `order_refunded` do not replace `shipped` or `delivered`, so a refund after shipment does not clear tracking. `package_shipped` does not replace `delivered` or `returned`. `shipped` may become `delivered` or `returned`, and `delivered` may become `returned`.

## 6. Resale certificate

Printful asks for a resale certificate before it treats your orders as wholesale. Upload it in the Printful dashboard under Billing (the resale-certificate section) for the state you buy from, and wait until Printful accepts it before you confirm live orders. Stripe automatic tax on the customer checkout stays as it is. This setup does not change Stripe tax settings.

## 7. Turn the flags on

| Variable | Default | What it does |
| --- | --- | --- |
| `PRINTFUL_FULFILLMENT_ENABLED` | false | Master switch. Off means no Printful calls and the webhook does nothing. |
| `PRINTFUL_API_KEY` | empty | Bearer token. Presence only is reported in config. |
| `PRINTFUL_STORE_ID` | empty | Optional store id for an account-level token. |
| `PRINTFUL_AUTO_CONFIRM` | false | `false` creates a draft. `true` submits the order and Printful charges your balance. |
| `PRINTFUL_WEBHOOK_SECRET` | empty | Required for `/api/merch/printful/webhook`. |

`/api/merch/config` adds `printful_fulfillment` with those booleans only. It does not change `app_checkout_enabled` or `MERCH_CHECKOUT_ENABLED`.

Leave `PRINTFUL_AUTO_CONFIRM` false for the first orders. A draft appears in Printful and is not produced until you confirm it there. After those drafts look right, set `PRINTFUL_AUTO_CONFIRM=true`.

## Go-live order

1. Create the Printful store, billing method, and API token.
2. Build each print-on-demand product and copy catalog variant ids plus design file URLs.
3. Apply `supabase/migrations/20261209220000_merch_printful_fulfillment.sql`.
4. Insert active `merch_printful_variants` rows from the template. Do not map plushies or keychains.
5. Upload the resale certificate and wait for Printful to accept it.
6. On Render, set `PRINTFUL_API_KEY`, `PRINTFUL_WEBHOOK_SECRET`, and `PRINTFUL_STORE_ID` if you need it. Leave both flags false. Redeploy so the process sees them.
7. Register the webhook URL Printful can actually call. v1 needs the secret in the URL (`?secret=` or a path segment) because Printful cannot set headers. v2 can use the bare URL when `PRINTFUL_WEBHOOK_SECRET` is Printful's hex `secret_key`; Printful signs each body in `x-pf-webhook-signature`. Render access logs may show a URL that contains the secret.
8. Set `PRINTFUL_FULFILLMENT_ENABLED=true` and redeploy. Check `/api/merch/config`: `printful_fulfillment.enabled` is true and the secret is not in the JSON.
9. With merchandise checkout already enabled on your side, pay one mapped test order. Confirm one Printful **draft** whose external id is the Nova order UUID without dashes. Pay the same order's success page or replay the Stripe event and confirm a second Printful order was not created.
10. Ship a Printful webhook test for `package_shipped` and confirm the customer tracking email.
11. Only then set `PRINTFUL_AUTO_CONFIRM=true`.

If Printful returns a transient error, the server retries three times with backoff and still answers Stripe with success. The order stays `failed`, `fulfillment_error` is stored, and `SHOP_OWNER_EMAIL` is emailed once. Replay the Stripe `checkout.session.completed` event to try again. Replaying does not create a duplicate when Printful already has that external id, and a second failure does not send another owner email. An unexpected error does not replace a terminal status (`draft`, `submitted`, `shipped`, `delivered`, `returned`, `canceled`, `refunded`, `printful_failed`, or `manual`). The failure write is conditional, so a shipped webhook that lands while the attempt is still running is not overwritten.

Unmapped sizes and phone models are `manual`, not sent, and emailed to the shop owner once. The success page and the Stripe webhook share that attempt: an order already marked `manual` is left alone, so the owner is not emailed again. After you add the missing row, clear `fulfillment_status` and `fulfillment_error` on that order and replay the Stripe event. Orders marked `manual:not_print_on_demand` stay manual.

Pre-enable blocker: `nova_claim_merch_notification` is not defined in this repository. The server calls it with `owner_manual_fulfillment`, `owner_printful_failure`, and `customer_tracking` in addition to the existing merchandise kinds. Before `PRINTFUL_FULFILLMENT_ENABLED` is turned on, confirm the live function accepts those three kinds. If its allow-list omits them, the Printful result can be stored while the email never sends.
