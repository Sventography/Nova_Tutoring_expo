// Run as documented in MERCH_VARIANTS.md. Always an in-memory PostgreSQL
// fixture, without a database URL or any access to a Stripe or vendor service.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { PGlite } = require("@electric-sql/pglite");
const text = name => fs.readFileSync(path.join(__dirname, name), "utf8");
const template = JSON.parse(text("../seeds/merch_color_variants.template.json"));
const variants = text("20261215150000_merch_color_and_keychain_variants.sql");
const checkout = text("20261213203000_merch_pillow_checkout_prices.sql");
const reconcile = text("20261216110000_merch_catalog_reconciliation.sql");
const mapping = text("../migrations/20261209220000_merch_printful_fulfillment.sql");

// Pin the reviewed size order and IDs independently of the worksheet. Null
// families had NO exact match. Do not substitute heathers, reds or other blues.
const sizes = ["S", "M", "L", "XL", "2XL", "3XL"];
const catalog = {
  71: ["tee_nova_glow", ["XS", ...sizes], {
    Navy: [9546, 4111, 4112, 4113, 4114, 4115, 12874],
    Maroon: [9545, 4106, 4107, 4108, 4109, 4110, 15792], "Sport Grey": null,
  }],
  146: ["hoodie_nova", sizes, {
    Navy: [5594, 5595, 5596, 5597, 5598, 5599],
    Maroon: [5586, 5587, 5588, 5589, 5590, 5591],
    "Sport Grey": [5610, 5611, 5612, 5613, 5614, 5615],
  }],
  206: ["hat", ["One size"], {Navy: [7857], Maroon: null}],
  266: ["beanie_nova", ["One size"], {Navy: [8940], Maroon: null}],
  1398: ["sweat_bottoms", sizes, {Navy: null, Maroon: null}],
};

// Optional argument is a local folder of original product-<id>.json responses.
// Even when checking raw provenance, this test never contacts a provider.
function checkCatalog(directory) {
  assert.equal(template.catalog_checked, "2026-12-16");
  assert.deepEqual(Object.keys(template.catalog_sources), Object.keys(catalog));
  let exact = 0, missing = 0;
  for (const [id, [base, options, colors]] of Object.entries(catalog)) {
    const source = template.catalog_sources[id];
    assert.equal(source.url, "https://api.printful.com/products/" + id);
    assert.match(source.response_sha256, /^[a-f0-9]{64}$/);
    let response;
    if (directory) {
      const bytes = fs.readFileSync(path.join(directory, "product-" + id + ".json"));
      assert.equal(require("node:crypto").createHash("sha256").update(bytes).digest("hex"), source.response_sha256);
      const body = JSON.parse(bytes);
      assert.equal(body.code, 200);
      response = body.result;
      assert.equal(response.product.id, Number(id));
      assert.equal(response.product.title, source.title);
      assert.equal(response.product.variant_count, source.variant_count);
      assert.equal(response.variants.length, source.variant_count);
      assert.ok(response.variants.every(v => v.product_id === Number(id)));
    }
    for (const [color, ids] of Object.entries(colors)) {
      const sku = base + "_" + color.toLowerCase().replaceAll(" ", "_");
      for (const [index, option] of options.entries()) {
        const row = template.variants.find(r => r.sku === sku && r.option === option);
        assert.ok(row, sku + "/" + option);
        assert.equal(row.printful_catalog_product_id, Number(id));
        assert.equal(row.color, color);
        assert.equal(row.printful_variant_id, ids ? ids[index] : null);
        assert.equal(row.printful_variant_status, ids ? "catalog_only" : "no_exact_match");
        assert.equal(row.active, false);
        assert.deepEqual(row.printful_files, []);
        if (response) {
          const matches = response.variants.filter(v => v.color === color && v.size === option);
          assert.deepEqual(matches.map(v => v.id), ids ? [row.printful_variant_id] : []);
        }
        if (ids) exact++;
        else missing++;
      }
    }
  }
  assert.equal(exact, 34);
  assert.equal(missing, 21);
}

// Minimal synthetic tables exercising the repository's pending checkout RPC.
// Give each fixture price an unusual reward floor to detect policy changes.
const fixture = `
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.merch_catalog (
  sku text primary key, title text, category text, unit_price_cents int, currency text,
  active bool, reward_eligible bool, reward_points_per_cent int, max_reward_discount_bps int,
  min_cash_cents int, requires_size bool, metadata jsonb, updated_at timestamptz
);
insert into public.merch_catalog
select sku, sku, case when sized then 'clothing' else 'tangibles' end,
  cents, 'usd', true, true, 3, 1750, cents - 107, sized, '{"old_key": 1}', now()
from (values ('tee_nova_glow',8000,true), ('hoodie_nova',12000,true),
   ('hat',6000,true), ('beanie_nova',4500,true), ('sweat_bottoms',7000,true),
   ('keychain_nova',3000,false),
   ('phone_case',4000,false), ('stationery_set',4800,false),
   ('pajamas',9000,true), ('pajama_bottoms',5000,true)) b(sku,cents,sized);
create table public.merch_orders (
  id uuid primary key, user_id uuid, sku text, title_snapshot text, category_snapshot text,
  unit_price_cents int, quantity int, merchandise_subtotal_cents int, reward_points_reserved bigint,
  reward_discount_cents int, merchandise_cash_due_cents int, shipping_amount_cents int,
  tax_amount_cents int, payment_total_cents int, currency text, size text, shipping jsonb,
  status text, metadata jsonb, created_at timestamptz, updated_at timestamptz
);
create table public.merch_reward_wallets (
  user_id uuid primary key, balance bigint, lifetime_earned bigint, lifetime_redeemed bigint
);
create table public.merch_reward_reservations (
  order_id uuid, user_id uuid, reward_points bigint, reward_discount_cents int,
  status text, reserved_at timestamptz, expires_at timestamptz, metadata jsonb
);
create function public.nova_merch_quote_for_user(uuid,text,bigint,integer)
returns table(merchandise_subtotal_cents integer, usable_reward_points bigint,
              reward_discount_cents integer, merchandise_cash_due_cents integer)
language sql as $$
  select unit_price_cents, $3, ($3 / 3)::int, unit_price_cents - ($3 / 3)::int
    from public.merch_catalog where sku = $2 and active
$$;
grant all on all tables in schema public to service_role;
`;

async function verify(db) {
  const rows = async (sql, params) => (await db.query(sql, params)).rows;
  const ready = async (sku, option) => (await rows(
    "select public.nova_merch_variant_available($1, $2) as ready", [sku, option]))[0].ready;
  const buy = async (sku, option) => (await rows(`
    select * from public.nova_create_merch_checkout_order(
      '00000000-0000-4000-8000-000000000011', $1, 3, $2, '{"country":"US"}',
      '{"cancelTokenHash":"fixture","nova_size":"wrong","nova_design":"wrong","nova_printful_variant_id":-1}')
    `, [sku, option]))[0];
  const order = async (sku, option) => {
    const receipt = await buy(sku, option);
    return (await rows("select * from public.merch_orders where id = $1", [receipt.order_id]))[0];
  };

  await db.exec(fixture);
  await db.exec(mapping);
  // Use the old RPC as an isolated reference only. Never exercise the
  // obsolete bulk activation, pricing overwrite or category-wide update.
  await db.exec(checkout.slice(checkout.indexOf("create or replace function public.nova_create_merch_checkout_order"),
                              checkout.lastIndexOf("commit;")));
  const legacy = ["plushie_bunny_book", "plushie_bunny_classic", "plushie_bunny_white",
                  "plushie_devil", "plushie_nova_pajamas", "plushie_purple", "plushie_star"];
  const total = async sql => (await rows("select count(*)::int as n from public.merch_catalog where " + sql))[0].n;
  await rows(`insert into public.merch_catalog(sku,category,active,metadata)
              select sku,'plushies',true,'{}'::jsonb from unnest($1::text[]) as x(sku)`, [[...legacy,"plushie_other","unrelated"]]);
  await assert.rejects(db.exec(reconcile), /reward policy/);
  await db.exec("rollback");
  await db.exec(`
    update public.merch_catalog set reward_points_per_cent=2,max_reward_discount_bps=2500,min_cash_cents=2250
    where sku='keychain_nova';
    insert into public.merch_catalog(sku,category,unit_price_cents,active)
    values ('  LANTERN_KEYCHAIN ','tangibles',1,false);
  `);
  await assert.rejects(db.exec(reconcile), /existing catalog row/);
  await db.exec("rollback");
  assert.equal(await total("category='plushies' and active"),9);
  assert.equal(await total("sku like 'pillow%'"),0);
  await db.exec("delete from public.merch_catalog where sku='  LANTERN_KEYCHAIN '");
  await db.exec(reconcile);
  assert.deepEqual((await rows("select sku from public.merch_catalog where category='plushies' and not active order by sku"))
    .map(x=>x.sku), legacy.sort());
  assert.equal(await total("category='plushies' and active"),2);
  assert.equal(await total("sku like 'pillow%' and not active and min_cash_cents=unit_price_cents*3/4"),6);
  assert.equal(await total("sku='lantern_keychain' and not active and min_cash_cents=3000 and metadata->'nova_manual_ready'='false'::jsonb"),1);
  await assert.rejects(buy("lantern_keychain",null), /inactive merchandise/i);
  await assert.rejects(buy("pillow_nova_16",null), /inactive merchandise/i);
  await db.exec(`
    update public.merch_catalog set active=true,metadata=metadata || '{"test":1}'
    where sku like 'pillow%' or sku='lantern_keychain';
    delete from public.merch_catalog where sku in ('plushie_other','unrelated');
  `);
  const retained = await rows("select * from public.merch_catalog order by sku");
  await db.exec(reconcile);
  assert.deepEqual(await rows("select * from public.merch_catalog order by sku"),retained);
  await db.exec("update public.merch_catalog set reward_points_per_cent=3,max_reward_discount_bps=1750,min_cash_cents=2893 where sku='keychain_nova'");
  const before = await rows("select * from public.merch_catalog order by sku");
  await db.exec(variants);
  assert.deepEqual(await rows("select * from public.merch_catalog where not metadata ? 'nova_variant_base' order by sku"), before);

  const expected = JSON.parse(execFileSync("python3", ["-B", "-c",
    "import json,merch_variants as mv; print(json.dumps({k:[v.title,v.sizes] for k,v in mv.VARIANTS.items() if v.requires_mapping}))"
  ], {cwd: path.join(__dirname, "../../server"), encoding: "utf8"}));
  const specs = await rows("select * from public.nova_merch_variant_specs()");
  assert.equal(specs.length, 15);
  assert.deepEqual(Object.fromEntries(specs.map(v => [v.sku, [v.title, v.sizes]])), expected);
  assert.equal(template.variants.length, 55);
  assert.equal(template.manual_keychains.length, 3);
  assert.deepEqual(template.variants.map(v => [v.sku,v.option,v.color]).sort(),
    specs.flatMap(v => v.sizes.map(size => [v.sku,size,v.color])).sort());
  assert.deepEqual(template.manual_keychains.map(v => [v.sku, v.design]).sort(),
    specs.filter(v => v.design).map(v => [v.sku, v.design]).sort());
  assert.ok(template.manual_keychains.every(v => !v.active && !v.nova_manual_ready));
  checkCatalog(process.argv[2]);

  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await assert.rejects(ready("hat_navy", "One size"), /permission denied/);
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  assert.ok((await rows("select * from public.merch_catalog where metadata ? 'nova_variant_base'"))
    .every(v => !v.active && !v.metadata.old_key && v.min_cash_cents === v.unit_price_cents - 107));
  for (const spec of specs) assert.equal(await ready(spec.sku, spec.sizes[0] ?? null), false);
  await db.exec("update public.merch_catalog set active = true where metadata ? 'nova_variant_base'");
  await assert.rejects(buy("hoodie_nova_navy","M"), /variant unavailable/);
  await assert.rejects(buy("keychain_lunis",null), /variant unavailable/);
  assert.deepEqual(await rows("select * from public.merch_reward_reservations"), []);
  assert.deepEqual(await rows("select * from public.merch_orders"), []);

  // All IDs below are synthetic, local to this in-memory fixture.
  await db.exec(`
    insert into public.merch_printful_variants(sku, option, printful_variant_id, printful_files, active)
    select s.sku, opt, row_number() over (order by s.sku, opt) + 9000000, '[{"id": 9000000}]', true
    from public.nova_merch_variant_specs() s cross join lateral unnest(s.sizes) opt;
    update public.merch_catalog set metadata = metadata || '{"nova_manual_ready":true}'
    where metadata ? 'nova_design';
  `);
  for (const spec of specs) {
    for (const option of spec.sizes.length ? spec.sizes : [null]) {
      assert.equal(await ready(spec.sku, option), true);
      const o = await order(spec.sku, option);
      assert.equal(o.size, option);
      assert.equal(o.sku, spec.sku);
      assert.equal(o.title_snapshot, spec.title);
      assert.equal(o.metadata.nova_sku, spec.sku);
      assert.equal(o.metadata.nova_size, option ?? undefined);
      assert.equal(o.metadata.nova_color, spec.color ?? undefined);
      assert.equal(o.metadata.nova_design, spec.design ?? undefined);
      assert.equal(o.metadata.cancelTokenHash, "fixture");
      assert.equal(o.merchandise_cash_due_cents, spec.price_cents - 1);
      assert.equal(o.shipping_amount_cents, 695);
      const blank = await rows("select printful_variant_id from public.merch_printful_variants where sku=$1 and option=$2", [o.sku, option]);
      assert.equal(o.metadata.nova_printful_variant_id, blank[0]?.printful_variant_id);
    }
  }
  assert.equal((await rows("select * from public.merch_reward_reservations")).length, 58);
  for (const [sku, size] of [["tee_nova_glow_maroon",null], ["hoodie_nova_navy","XS"],
    ["hoodie_nova_navy","4XL"], ["tee_nova_glow_maroon","5XL"], ["hat_maroon","M"], ["keychain_logo","L"], ["sweat_bottoms_sport_grey","S"]]) {
    assert.equal(await ready(sku, size), false);
    await assert.rejects(buy(sku, size), /variant unavailable|size is required|inactive merchandise/);
  }
  for (const [sku, size] of [["hoodie_nova","M"],["keychain_nova",null],
    ["phone_case","iPhone 16"],["lantern_keychain",null]]) {
    assert.equal((await order(sku, size)).sku, sku);
  }
  for (const name of ["nova","lunis"]) {
    for (const size of [10,16,22]) {
      const sku = "pillow_" + name + "_" + size;
      const selected = await order(sku, null);
      assert.equal(selected.sku, sku);
      assert.equal(selected.merchandise_subtotal_cents, {10:5500,16:5900,22:6900}[size]);
    }
    assert.equal((await order("pillow_" + name,null)).sku, "pillow_" + name + "_16");
  }
  await assert.rejects(buy("plushie_star",null), /not for sale/);
  // Retiring an option after preflight blocks new reservations, not status
  // changes for orders that already exist. Sibling options remain separate.
  await db.exec(`
    update public.merch_printful_variants set active = false where sku='hoodie_nova_navy' and option='M';
    update public.merch_catalog set metadata = metadata || '{"nova_manual_ready":false}' where sku='keychain_logo';
    update public.merch_catalog set reward_points_per_cent=4 where sku='tee_nova_glow_maroon';
  `);
  for (const [sku, size] of [["hoodie_nova_navy","M"],["keychain_logo",null],["tee_nova_glow_maroon","M"]]) {
    assert.equal(await ready(sku, size), false);
    await assert.rejects(buy(sku, size), /variant unavailable/);
  }
  assert.equal(await ready("hoodie_nova_navy", "L"), true);
  assert.equal(await ready("keychain_lunis", null), true);
  const prior = await rows("update public.merch_orders set status='paid' where sku='keychain_logo' returning metadata");
  assert.equal(prior[0].metadata.nova_design,"Logo");
  await db.exec(`
    insert into public.merch_printful_variants (sku,option,printful_variant_id,printful_files)
    values ('beanie_nova_navy','One  size',9900000,'[{"id":9000000}]');
  `);
  assert.equal(await ready("beanie_nova_navy", "One size"), false);

  for (const bad of ["[]", '[{"url":"https://REPLACE_WITH_PUBLIC_DESIGN_FILE/art.png"}]', '[{"id":0}]']) {
    await rows("update public.merch_printful_variants set printful_files=$1 where sku='hat_navy'", [bad]);
    assert.equal(await ready("hat_navy", "One size"), false);
  }
  await db.exec("update public.merch_printful_variants set printful_files='[{\"id\":9000000}]' where sku='hat_navy'");
  assert.equal(await ready("hat_navy","One size"), true);
  await db.exec(`
    insert into public.merch_printful_variants (sku,option,printful_variant_id,printful_files)
    select 'hat', option, printful_variant_id, printful_files from public.merch_printful_variants
    where sku='hat_navy';
  `);
  assert.equal(await ready("hat_navy", "One size"), false);
  await db.exec("update public.merch_catalog set unit_price_cents=1 where sku='hat_maroon'");
  assert.equal(await ready("hat_maroon", "One size"), false);
  await db.exec("reset role");
  await db.exec(variants);
  assert.equal(await ready("keychain_lunis",null),true);
  assert.equal(await ready("hat_maroon","One size"),false);
  console.log("PASS 34 catalog references, 21 no-match rows, seven targeted plushie deactivations, six inactive pillows, inactive manual lantern, rollback, SQL and Python SKU parity, 55 apparel + 3 manual options, legacy goods, 6 pillows, aliases, grants, inactive/missing/mismatched mappings, rerun");
}

(async () => {
  const db = new PGlite();
  try { await verify(db); }
  finally { await db.close(); }
})().catch(error => { console.error(error.message, error.where ?? ""); process.exitCode = 1; });
