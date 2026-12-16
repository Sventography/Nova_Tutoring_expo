"use strict";
// Plushies stay in the shop, sort last, and cannot be redeemed.
// Run: node scripts/test-shop-plushies.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const helperPath = path.join(root, "app/_lib/comingLaterPlushie.ts");
const shopPath = path.join(root, "app/(tabs)/shop.tsx");
const helperSource = fs.readFileSync(helperPath, "utf8");
const shop = fs.readFileSync(shopPath, "utf8");

const helperJs = ts.transpileModule(helperSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const helperExports = {};
vm.runInNewContext(helperJs, { exports: helperExports, module: { exports: helperExports } });
const { isComingLaterPlushie, COMING_SOON_PLUSHIE_LABEL } = helperExports;

assert.equal(COMING_SOON_PLUSHIE_LABEL, "Coming soon");
assert.equal(isComingLaterPlushie({ id: "plushie_star", category: "plushies" }), true);
assert.equal(isComingLaterPlushie({ id: "plushie_bunny_white" }), true);
assert.equal(isComingLaterPlushie({ id: "nova_plushie_devil" }), true);
assert.equal(isComingLaterPlushie({ id: "theme_starry", category: "theme" }), false);
assert.equal(isComingLaterPlushie({ id: "pillow_character", category: "tangibles" }), false);
assert.equal(isComingLaterPlushie({ id: "hoodie_nova", category: "clothing" }), false);
assert.equal(isComingLaterPlushie(null), false);

const clothingAt = shop.indexOf('title="Clothing"');
const coinsAt = shop.indexOf('title="Coin Packs"');
const plushAt = shop.indexOf('title="Plushies"');
assert.ok(clothingAt >= 0 && coinsAt > clothingAt, "other shop sections keep their order");
assert.ok(plushAt > coinsAt, "plushies render after every other shop section");
assert.equal(shop.indexOf('title="Plushies"'), shop.lastIndexOf('title="Plushies"'));
assert.equal(shop.includes("scrollToEnd"), false, "coin jumps must not land on the trailing plushie section");
assert.match(shop, /coinPacksSectionY\.current = e\.nativeEvent\.layout\.y/);
assert.match(shop, /scrollTo\(\{\s*y: Math\.max\(0, coinPacksSectionY\.current - 12\),\s*animated: true,\s*\}\)/);
assert.match(shop, /COMING_SOON_PLUSHIE_LABEL/);
assert.equal(shop.includes("accessibilityState={comingLater"), false);
assert.equal(shop.includes("accessible={disabled"), false);
assert.equal(
  (shop.match(/\$\{it\.title\}, \$\{COMING_SOON_PLUSHIE_LABEL\}, not available yet/g) || []).length,
  1,
  "one accessible plushie label per card"
);
assert.equal(
  (shop.match(/accessibilityHint=\{comingLater \? "Opens details" : undefined\}/g) || []).length,
  1
);
assert.match(shop, /importantForAccessibility=\{comingLater \? "no-hide-descendants" : "auto"\}/);
assert.match(shop, /accessibilityElementsHidden=\{comingLater\}/);
assert.match(shop, /opacity: comingLater \? 0\.5 : locked \? 0\.85 : 1/);
assert.match(shop, /opacity: comingLater \? 0\.38/);

const tree = ts.createSourceFile(shopPath, shop, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function fn(name) {
  let found;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node.getText(tree);
    else ts.forEachChild(node, visit);
  }
  visit(tree);
  assert.ok(found, name);
  return ts.transpileModule("const handler = " + found, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText + "\nhandler";
}

const notices = [];
let walletCalls = 0;
let checkoutCalls = 0;
const env = {
  redeeming: { current: false },
  isRetiredNeonBundle: () => false,
  isComingLaterPlushie,
  isComingSoon: () => false,
  isPhysicalMerchItem: (item) => item.category === "tangibles" || item.category === "clothing",
  STAGING_CHECKOUT_CLOSED: false,
  alertMerch: (...args) => notices.push(args),
  verifiedWalletRequest: async () => {
    walletCalls += 1;
    throw new Error("plushie redeem reached the wallet");
  },
  setPendingMerch: () => {
    checkoutCalls += 1;
  },
  checkMerchAvailability: async () => {
    checkoutCalls += 1;
  },
  requestingMerch: { current: false },
  pendingMerch: null,
  merchCheckoutEnabled: true,
  merchOwner: "owner",
  merchOwnerRef: { current: "owner" },
  COMING_SOON_PLUSHIE_LABEL,
};

async function main() {
  const catalogSource = fs.readFileSync(path.join(root, "app/_lib/catalog.ts"), "utf8");
  const catalogExports = {};
  vm.runInNewContext(ts.transpileModule(catalogSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports: catalogExports });
  const plushies = catalogExports.catalog.filter(item => item.category === "plushies");
  assert.ok(plushies.some(item => item.id === "plushie_bunny_white"), "white bunny remains visible");
  const redeem = vm.runInNewContext(fn("buyWithCoins"), { ...env });
  const checkout = vm.runInNewContext(fn("moneyBuy"), { ...env });
  for (const plushie of plushies) {
    assert.ok(isComingLaterPlushie(plushie), plushie.id);
    for (const buy of [redeem, checkout]) {
      const before = notices.length;
      await buy(plushie);
      assert.equal(notices.length, before + 1, plushie.id);
      assert.equal(notices.at(-1)[0], COMING_SOON_PLUSHIE_LABEL, plushie.id);
      assert.match(String(notices.at(-1)[1]), /not for sale/, plushie.id);
    }
  }
  assert.equal(walletCalls, 0);
  assert.equal(checkoutCalls, 0);

  const themeNotices = [];
  let themeWallet = 0;
  await vm.runInNewContext(fn("buyWithCoins"), {
    ...env,
    alertMerch: (...args) => themeNotices.push(args),
    supabaseUserId: "owner",
    canonId: (id) => id,
    verifiedWalletRequest: async () => {
      themeWallet += 1;
      return { status: "owned", balance: 1000, item_id: "theme_starry" };
    },
    refreshCoins: async () => {},
    reload: async () => {},
  })({ id: "theme_starry", category: "theme", priceCoins: 6000 });
  assert.equal(themeWallet, 1);
  assert.equal(themeNotices.length, 0);
  console.log(`PASS: ${plushies.length} plushies sort last, show Coming soon, and cannot be purchased or redeemed`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
