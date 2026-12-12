"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "app/constants/phoneModels.ts"), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const models = {};
vm.runInNewContext(js, { exports: models });
const names = models.PHONE_MODELS.flatMap((group) => group.models);
assert.equal(models.PHONE_MODELS.map((group) => group.brand).join(","), "iPhone,Samsung");
assert.equal(new Set(names).size, names.length);
for (const name of [
  "iPhone 12", "iPhone 12 mini", "iPhone 12 Pro", "iPhone 12 Pro Max",
  "iPhone 14 Plus", "iPhone 16 Pro Max", "iPhone 17 Air", "iPhone 18 Pro", "iPhone 18 Pro Max",
  "Samsung Galaxy S22", "Samsung Galaxy S22 Plus", "Samsung Galaxy S22 Ultra",
  "Samsung Galaxy S26", "Samsung Galaxy S26 Plus", "Samsung Galaxy S26 Ultra",
]) {
  assert.ok(models.isPhoneModel(name), name);
}
assert.equal(models.isPhoneModel("iPhone 11"), false);
assert.equal(models.isPhoneModel("iPhone 16e"), false);
assert.equal(models.isPhoneModel("iPhone 17e"), false);
assert.equal(models.isPhoneModel("iPhone Air"), false);
assert.equal(models.isPhoneModel("iPhone Duo"), false);
assert.equal(models.isPhoneModel("Samsung Galaxy S21 Ultra"), false);
assert.equal(models.isPhoneModel("Samsung Galaxy S22+"), false);
assert.equal(models.isPhoneModel("Google Pixel 6"), false);
assert.equal(models.isPhoneModel("Google Pixel 7"), false);
assert.equal(models.isPhoneModel("Google Pixel 11 Pro XL"), false);

const shop = fs.readFileSync(path.join(root, "app/(tabs)/shop.tsx"), "utf8");
assert.match(shop, /it\?\.id === "phone_case"/);
assert.match(shop, /isPhoneModel\(pickedSize\)/);
assert.match(shop, /Pick a phone model before checkout/);
assert.match(shop, /<PhoneModelField/);
const checkout = fs.readFileSync(path.join(root, "features/commerce/merchCheckout.ts"), "utf8");
assert.match(checkout, /sku, \.\.\.\(size \? \{ size \} : \{\}\)/);

console.log("PASS: phone models are one list and checkout sends the choice as size");
