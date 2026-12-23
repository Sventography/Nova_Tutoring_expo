"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const text = (file) => fs.readFileSync(path.join(root, file), "utf8");
const compile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const catalog = text("app/_lib/catalog.ts");
const catalogArt = text("app/_lib/catalogArt.ts");
const shop = text("app/(tabs)/shop.tsx");
const merch = text("server/merch_catalog.py");
const seed = text("supabase/seeds/merch_printful_variants.template.json");
const prices = JSON.parse(text("server/prices.json"));
const stripeProducts = text("app/_lib/stripeProducts.ts");

assert.match(catalog, /export const PILLOW_PRICE_USD = 59/);
assert.match(catalog, /title: "Nova or Lunis Pillow"/);
assert.match(catalog, /Nova: "pillow_nova"/);
assert.match(catalog, /Lunis: "pillow_lunis"/);
assert.match(catalog, /pillow_nova_product/);
assert.match(catalog, /pillow_lunis_bedroom/);
assert.match(catalogArt, /pillow_nova_product\.png/);
assert.match(catalogArt, /pillow_lunis_product\.png/);
assert.match(catalogArt, /pillow_nova_bedroom\.png/);
assert.match(catalogArt, /pillow_lunis_bedroom\.png/);
assert.equal(catalog.includes("require("), false, "shop artwork must stay out of the startup catalog module");
assert.doesNotMatch(catalog, /plushie_nova_pajamas[\s\S]{0,240}comingSoon:\s*true/);
assert.doesNotMatch(seed, /are not offered/);
assert.match(seed, /19122/);
assert.match(seed, /19123/);
assert.match(seed, /19124/);

const plushieHelper = text("app/_lib/comingLaterPlushie.ts");
const plushieExports = {};
vm.runInNewContext(compile(plushieHelper), { exports: plushieExports });
assert.equal(plushieExports.COMING_SOON_PLUSHIE_LABEL, "Coming soon");
assert.match(shop, /COMING_SOON_PLUSHIE_LABEL/);
assert.match(shop, /isComingLaterPlushie/);
assert.match(shop, /pagingEnabled/);
assert.match(shop, /merchCheckoutEnabled !== true/);
assert.match(shop, /Illustration, final product may vary/);
{
  const start = shop.indexOf('key={`${activeCharacter}-dot-${index}`}');
  assert.ok(start >= 0, "pillow photo selector");
  const button = shop.slice(start, shop.indexOf("</Pressable>", start));
  assert.match(button, /accessibilityRole="button"/);
  assert.match(button, /accessibilityState=\{\{ selected: index === galleryFrame, disabled: false \}\}/);
  assert.match(button, /accessibilityLabel=\{[^?]+\? `\$\{activeCharacter\} pillow illustration`\s*: `\$\{activeCharacter\} pillow on a bed`/);
  assert.match(button, /index === 0 \? "Pillow" : "On a bed"/);
  assert.match(button, /onPress=[\s\S]*setGalleryFrame\(index\)/);
  assert.match(button, /galleryRef\.current\?\.scrollTo\(\{ x: index \* galleryWidth/);
  assert.ok(Number(button.match(/minHeight:\s*(\d+)/)?.[1]) >= 44, "gallery target height");
  assert.ok(Number(button.match(/minWidth:\s*(\d+)/)?.[1]) >= 44, "gallery target width");
}
assert.match(text("app/components/SizeSelector.tsx"), /accessibilityRole="button"/);
assert.match(text("app/components/SizeSelector.tsx"), /accessibilityState=\{\{ selected, disabled: false \}\}/);
assert.equal(catalogArt.includes("pillow_nova.png"), false);
assert.equal(catalogArt.includes("pillow_lunis.png"), false);
assert.match(shop, /:pillowSize/);
assert.match(shop, /characterGalleries/);

const catalogExports = {};
vm.runInNewContext(compile(catalog), { exports: catalogExports });
const pillow = catalogExports.catalog.find((item) => item.id === "pillow_character");
assert.ok(pillow, "pillow shop item");
assert.equal(
  JSON.stringify(pillow.meta.pillowSizes.map((size) => [size.label, size.inches, size.priceUSD])),
  JSON.stringify([
    ["10 inch", 10, 55],
    ["16 inch", 16, 59],
    ["22 inch", 22, 69],
  ]),
);
assert.equal(pillow.meta.defaultPillowSize, "16 inch");
assert.equal(JSON.stringify(pillow.meta.characterGalleries.Nova), JSON.stringify(["pillow_nova_product", "pillow_nova_bedroom"]));
assert.equal(JSON.stringify(pillow.meta.characterGalleries.Lunis), JSON.stringify(["pillow_lunis_product", "pillow_lunis_bedroom"]));
assert.equal(pillow.meta.characterImages.Nova, "pillow_nova_product");
assert.equal(pillow.meta.characterImages.Lunis, "pillow_lunis_product");
assert.equal(pillow.image, "pillow_nova_product");
assert.equal(catalogExports.PILLOW_SKU_ALIASES.pillow_nova, "pillow_nova_16");
assert.equal(catalogExports.PILLOW_SKU_ALIASES.pillow_lunis, "pillow_lunis_16");

const { execFileSync } = require("node:child_process");
const catalogPrices = JSON.parse(execFileSync("python3", ["-c", [
  "import json,sys",
  "sys.path.insert(0,'server')",
  "from merch_catalog import MERCH_CATALOG, catalog_quote",
  "skus=['pillow_nova_10','pillow_lunis_10','pillow_nova_16','pillow_lunis_16','pillow_nova_22','pillow_lunis_22']",
  "print(json.dumps({sku: MERCH_CATALOG[sku]['price_cents'] for sku in skus} | {'pillow_nova': catalog_quote('pillow_nova')['price_cents'], 'pillow_lunis': catalog_quote('pillow_lunis')['price_cents']}))",
].join("; ")], { cwd: root, encoding: "utf8" }));

const amounts = {
  pillow_nova_10: 5500,
  pillow_lunis_10: 5500,
  pillow_nova_16: 5900,
  pillow_lunis_16: 5900,
  pillow_nova_22: 6900,
  pillow_lunis_22: 6900,
};
const priceIds = {
  pillow_nova_10: "price_1UmIBe9kSZMTPLPIXeO654x1",
  pillow_lunis_10: "price_1UmIBg9kSZMTPLPI25lKa9eV",
  pillow_nova_16: "price_1UmIBi9kSZMTPLPITOpKUJyb",
  pillow_lunis_16: "price_1UmIBk9kSZMTPLPIC34Tk02y",
  pillow_nova_22: "price_1UmIBm9kSZMTPLPIhVDQ66mw",
  pillow_lunis_22: "price_1UmIBo9kSZMTPLPI9ffwMhtZ",
};
for (const [sku, cents] of Object.entries(amounts)) {
  assert.equal(catalogPrices[sku], cents, sku);
  assert.equal(prices[sku].priceId, priceIds[sku], sku);
  assert.equal(prices[sku].productId, "prod_Vntz78wTmqAphU", sku);
  assert.match(stripeProducts, new RegExp(`"${sku}": "prod_Vntz78wTmqAphU"`), sku);
}
assert.equal(catalogPrices.pillow_nova, 5900);
assert.equal(catalogPrices.pillow_lunis, 5900);
assert.match(merch, /"pillow_nova": "pillow_nova_16"/);
assert.match(merch, /"pillow_lunis": "pillow_lunis_16"/);
assert.match(merch, /"purchasable": False/);
assert.match(stripeProducts, /"pillow_character": "prod_Vntz78wTmqAphU"/);

const tree = ts.createSourceFile("shop.tsx", shop, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function fn(name) {
  let found;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node.getText(tree);
    else ts.forEachChild(node, visit);
  }
  visit(tree);
  assert.ok(found, name);
  return compile("(" + found + ")");
}

const sheet = [];
const notices = [];
const stored = {};
const env = {
  STAGING_CHECKOUT_CLOSED: false,
  isComingLaterPlushie: plushieExports.isComingLaterPlushie,
  isComingSoon: () => false,
  isPhysicalMerchItem: (item) => item.category === "tangibles" || item.category === "clothing",
  merchCheckoutEnabled: true,
  setMerchCheckoutEnabled() {},
  MERCH_CHECKOUT_UNAVAILABLE: "Physical merchandise checkout is currently unavailable.",
  COMING_SOON_PLUSHIE_LABEL: plushieExports.COMING_SOON_PLUSHIE_LABEL,
  COMING_SOON_TEXT: "Coming in the next update!",
  ONE_TIME_UNAVAILABLE_COPY: "unavailable",
  requestingMerch: { current: false },
  pendingMerch: null,
  merchOwner: "synthetic",
  merchOwnerRef: { current: "synthetic" },
  sizeCtl: {
    get: (key) => stored[key] ?? null,
    set: (key, value) => { stored[key] = value; },
  },
  sizesForShopItem: () => [],
  isPhoneModel: () => false,
  checkMerchAvailability: async () => {},
  setPendingMerch: (item) => sheet.push(item),
  alertMerch: (...args) => notices.push(args),
  Alert: { alert: (...args) => notices.push(args) },
};
const context = { ...env };
for (const name of ["characterChoices", "characterSku", "moneyBuy"]) {
  context[name] = vm.runInNewContext(fn(name), context);
}

const expectedSkus = [
  ["Nova", "10 inch", "pillow_nova_10"],
  ["Nova", "16 inch", "pillow_nova_16"],
  ["Nova", "22 inch", "pillow_nova_22"],
  ["Lunis", "10 inch", "pillow_lunis_10"],
  ["Lunis", "16 inch", "pillow_lunis_16"],
  ["Lunis", "22 inch", "pillow_lunis_22"],
];
(async () => {
  for (const [character, size, sku] of expectedSkus) {
    stored.pillow_character = character;
    stored["pillow_character:pillowSize"] = size;
    await context.moneyBuy(pillow, { character, size });
    assert.equal(sheet.at(-1).sku, sku, sku);
    assert.equal(sheet.at(-1).catalogCents, amounts[sku], "local catalog price for " + sku);
    assert.equal(sheet.at(-1).size, undefined, "size is encoded in the pillow SKU");
    assert.equal("amount" in sheet.at(-1), false, "client must not set a charge amount");
  }
  delete stored["pillow_character:pillowSize"];
  await context.moneyBuy(pillow, { character: "Lunis" });
  assert.equal(sheet.length, expectedSkus.length + 1);
  assert.equal(sheet.at(-1).sku, "pillow_lunis_16", "16 inch is the default size");
  assert.equal(sheet.at(-1).catalogCents, amounts.pillow_lunis_16);

  const plush = { id: "plushie_star", category: "plushies", priceUSD: 60 };
  const before = sheet.length;
  await context.moneyBuy(pillow, { character: "Unknown" });
  assert.equal(sheet.length, before, "unknown characters must not open checkout");
  assert.equal(notices.at(-1)[0], "Choose a character");
  await context.moneyBuy(pillow, { character: "Nova", size: "22 inch", stillSelected: () => false });
  assert.equal(sheet.length, before, "a stale pillow selection must not open checkout");
  await context.moneyBuy(plush);
  assert.equal(sheet.length, before, "plushies are not purchasable");
  assert.equal(notices.at(-1)[0], "Coming soon");

  if (process.argv.includes("--logic-only")) {
    console.log("PASS: pillow sizes, SKUs, prices, gallery controls and checkout guards");
    console.warn("SKIP: --logic-only excludes the four pillow PNG payload checks");
    return;
  }

  const photoFiles = [
    "pillow_nova_product.png",
    "pillow_lunis_product.png",
    "pillow_nova_bedroom.png",
    "pillow_lunis_bedroom.png",
  ].map(file => path.join(root, "app/assets/shop", file));
  const missing = photoFiles.filter(file => !fs.existsSync(file));
  assert.equal(missing.length, 0, "Missing pillow artwork: " + missing.map(file => path.basename(file)).join(", "));
  const photos = photoFiles.map((file) => {
    const bytes = fs.readFileSync(file);
    assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", file);
    assert.ok(!bytes.subarray(0, 80).toString("utf8").includes("git-lfs"), file + " is still a Git LFS pointer");
    return bytes;
  });
  assert.equal(photos[0].equals(photos[1]), false, "Nova and Lunis product shots must differ");
  assert.equal(photos[2].equals(photos[3]), false, "Nova and Lunis bedroom shots must differ");
  assert.equal(photos[0].equals(photos[2]), false, "Nova product and bedroom shots must differ");
  assert.equal(photos[1].equals(photos[3]), false, "Lunis product and bedroom shots must differ");

  console.log("PASS: pillow sizes, SKUs, gallery assets, Coming Soon plushies");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
