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

const sizes = {};
vm.runInNewContext(compile(text("app/constants/sizes.ts")), { exports: sizes });
const catalog = {};
vm.runInNewContext(compile(text("app/_lib/catalog.ts")), { exports: catalog });
const itemFor = (sku) => {
  const item = catalog.catalog.find((row) => row.id === sku);
  assert.ok(item, "missing catalog product " + sku);
  return item;
};
const clothing = [
  ["tee_nova_glow", ["XS", "S", "M", "L", "XL", "2XL", "3XL"]],
  ["hoodie_nova", ["S", "M", "L", "XL", "2XL", "3XL"]],
  ["beanie_nova", ["One size"]],
  ["pajamas", ["XS", "S", "M", "L", "XL", "2XL"]],
  ["pajama_bottoms", ["XS", "S", "M", "L", "XL", "2XL"]],
  ["sweat_bottoms", ["S", "M", "L", "XL", "2XL", "3XL"]],
  ["hat", ["One size"]],
];
const list = (values) => [...values].join(",");
assert.equal(list(sizes.CLOTHING_SKUS), clothing.map(([sku]) => sku).join(","));
for (const [sku, expected] of clothing) {
  assert.equal(list(sizes.getSizesFor(sku)), expected.join(","), sku);
}
assert.equal(list(sizes.getSizesFor("prod_TEIbGbdViXLjnW")), list(sizes.getSizesFor("hoodie_nova")));
assert.equal(list(sizes.getSizesFor("prod_TFcJPHAdrXTh0g")), list(sizes.getSizesFor("tee_nova_glow")));
assert.equal(list(sizes.getSizesFor("prod_TEIgC6JmU2ALTh")), list(sizes.getSizesFor("pajamas")));
assert.equal(list(sizes.getSizesFor("pillow_nova")), "");

const shop = text("app/(tabs)/shop.tsx");
const tree = ts.createSourceFile("shop.tsx", shop, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function fn(name) {
  let found;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node.getText(tree);
    else ts.forEachChild(node, visit);
  }
  visit(tree);
  assert.ok(found, name);
  return compile("const handler = " + found) + "\nhandler";
}

const notices = [];
const sheet = [];
const availability = [];
let enabled = true;
const env = {
  STAGING_CHECKOUT_CLOSED: false,
  isComingLaterPlushie: () => false,
  isComingSoon: () => false,
  isPhysicalMerchItem: (item) => item.category === "clothing" || item.category === "tangibles",
  merchCheckoutEnabled: true,
  setMerchCheckoutEnabled(next) { enabled = next; },
  MERCH_CHECKOUT_UNAVAILABLE: "Physical merchandise checkout is currently unavailable.",
  requestingMerch: { current: false },
  pendingMerch: null,
  merchOwner: "synthetic",
  merchOwnerRef: { current: "synthetic" },
  sizeCtl: { get: () => null },
  sizesForShopItem: (item) => sizes.getSizesFor(item.id),
  characterChoices: () => [],
  characterSku: (item) => item.id,
  checkMerchAvailability: async (owner, selection) => availability.push({ owner, selection }),
  setPendingMerch: (item) => sheet.push(item),
  alertMerch: (...args) => notices.push(args),
  Alert: { alert: (...args) => notices.push(args) },
};
async function main() {
  const buy = vm.runInNewContext(fn("moneyBuy"), env);
  const hoodie = itemFor("hoodie_nova");
  for (const item of [hoodie, itemFor("tee_nova_glow")]) {
    for (const size of [undefined, "4XL", "5XL"]) {
      const before = notices.length;
      await buy(item, { size });
      assert.equal(notices.length, before + 1);
      assert.equal(notices.at(-1)[0], "Choose a size");
    }
  }
  await buy({ ...hoodie, priceUSD: undefined }, { size: "M" });
  assert.equal(notices.at(-1)[1], "Price unavailable.");
  assert.equal(availability.length, 0, "invalid sizes or prices must not reach availability");
  assert.equal(sheet.length, 0);
  await buy(hoodie, { size: "M" });
  assert.deepEqual({ ...sheet[0] }, {
    sku: "hoodie_nova", size: "M", owner: "synthetic", catalogCents: 12000,
  });
  await buy(itemFor("keychain_nova"));
  assert.deepEqual({ ...sheet[1] }, {
    sku: "keychain_nova", size: undefined, owner: "synthetic", catalogCents: 3000,
  });
  assert.deepEqual(availability, sheet.map(selection => ({ owner: "synthetic", selection })));

  env.merchCheckoutEnabled = false;
  const before = notices.length;
  await buy(hoodie, { size: "M" });
  assert.equal(sheet.length, 2);
  assert.equal(availability.length, 2);
  assert.equal(notices.length, before);
  assert.match(shop, /merchCheckoutEnabled !== true/);
  assert.match(shop, /Coming soon/);
  assert.equal(enabled, true);

  console.log("PASS: clothing sizes are keyed by SKU and checkout waits for a valid size and price");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
