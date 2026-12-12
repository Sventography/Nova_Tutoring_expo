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
const clothing = [
  ["tee_nova_glow", ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"]],
  ["hoodie_nova", ["S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"]],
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
  checkMerchAvailability: async () => {},
  setPendingMerch: (item) => sheet.push(item),
  alertMerch: (...args) => notices.push(args),
  Alert: { alert: (...args) => notices.push(args) },
};
async function main() {
const buy = vm.runInNewContext(fn("moneyBuy"), env);
await buy({ id: "hoodie_nova", category: "clothing" });
assert.equal(sheet.length, 0);
assert.equal(notices.at(-1)[0], "Choose a size");
await buy({ id: "hoodie_nova", category: "clothing" }, { size: "M" });
assert.equal(JSON.stringify(sheet[0]), JSON.stringify({ sku: "hoodie_nova", size: "M", owner: "synthetic" }));
await buy({ id: "keychain_nova", category: "tangibles" });
assert.equal(sheet[1].sku, "keychain_nova");
assert.equal(sheet[1].size, undefined);

env.merchCheckoutEnabled = false;
const before = notices.length;
await buy({ id: "hoodie_nova", category: "clothing" }, { size: "M" });
assert.equal(sheet.length, 2);
assert.equal(notices.length, before);
assert.match(shop, /merchCheckoutEnabled === false/);
assert.match(shop, /Coming soon/);
assert.equal(enabled, true);

console.log("PASS: clothing sizes are keyed by SKU and checkout waits for a pick");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
