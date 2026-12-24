"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "features/commerce/priceDisplay.ts"), "utf8");
const mod = { exports: {} };
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: mod.exports, module: mod });
const { hasUsdPrice, formatUsdPrice } = mod.exports;

for (const [price, expected] of [[39.99, "$39.99"], [8, "$8.00"], [0.01, "$0.01"], [12.3, "$12.30"]]) {
  assert.equal(hasUsdPrice(price), true);
  assert.equal(formatUsdPrice(price), expected);
}
for (const invalid of [undefined, null, NaN, Infinity, -Infinity, -1, 0, 0.001, 8.005, "39.99", {}, 1e15]) {
  assert.equal(hasUsdPrice(invalid), false);
  assert.equal(formatUsdPrice(invalid), "Price unavailable");
}

// Evaluate the actual disabled expressions on every cash button in renderItem.
// This covers themes, cursors, coin packs, Ask upgrades, and physical goods.
const shop = fs.readFileSync(path.join(root, "app/(tabs)/shop.tsx"), "utf8");
const start = shop.indexOf("  const renderItem =");
const end = shop.indexOf("  const isFloatingSquareLegend", start);
const item = ts.createSourceFile("item.tsx", shop.slice(start, end), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let buttons = 0;
function visit(node) {
  if (ts.isJsxElement(node) && node.openingElement.tagName.getText(item) === "Pressable" &&
      node.getText(item).includes("moneyBuy(")) {
    buttons++;
    const disabled = node.openingElement.attributes.properties.find(
      p => ts.isJsxAttribute(p) && p.name.getText(item) === "disabled"
    );
    assert.ok(disabled?.initializer && ts.isJsxExpression(disabled.initializer), "cash purchase must have a disabled guard");
    const expression = disabled.initializer.expression.getText(item);
    for (const price of [39.99, undefined, NaN, -8, 0]) {
      assert.equal(vm.runInNewContext(expression, { usdAvailable: hasUsdPrice(price), locked: false }), !hasUsdPrice(price));
    }
    assert.ok(node.getText(item).includes("formatUsdPrice("), "visible label preserves cents and has an unavailable fallback");
  }
  ts.forEachChild(node, visit);
}
visit(item);
assert.equal(buttons, 6);
assert.doesNotMatch(shop.slice(start, end), /priceUSD\)?\?\.toFixed\(0\)/);
console.log("PASS: USD cents stay accurate and all six cash controls reject unavailable prices.");
