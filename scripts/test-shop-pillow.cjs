"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const catalog = fs.readFileSync(path.join(root, "app/_lib/catalog.ts"), "utf8");
const catalogArt = fs.readFileSync(path.join(root, "app/_lib/catalogArt.ts"), "utf8");
const shop = fs.readFileSync(path.join(root, "app/(tabs)/shop.tsx"), "utf8");
const merch = fs.readFileSync(path.join(root, "server/merch_catalog.py"), "utf8");

assert.match(catalog, /export const PILLOW_PRICE_USD = 59/);
assert.match(catalog, /title: "Nova or Lunis Pillow"/);
assert.match(catalog, /Nova: "pillow_nova"/);
assert.match(catalog, /Lunis: "pillow_lunis"/);
assert.match(catalogArt, /pillow_nova\.png/);
assert.match(catalogArt, /pillow_lunis\.png/);
assert.equal(catalog.includes("require("), false, "shop artwork must stay out of the startup catalog module");
assert.doesNotMatch(catalog, /plushie_nova_pajamas[\s\S]{0,240}comingSoon:\s*true/);

const plushieHelper = fs.readFileSync(path.join(root, "app/_lib/comingLaterPlushie.ts"), "utf8");
assert.match(plushieHelper, /Coming Soon!!/);
assert.match(shop, /COMING_SOON_PLUSHIE_LABEL/);
assert.match(shop, /isComingLaterPlushie/);
assert.match(shop, /characterSku\(it, choice\)/);
assert.match(shop, /setPendingMerch\(\{ sku: characterSku\(it, choice\), owner: merchOwner \}\)/);

assert.match(merch, /PILLOW_PRICE_CENTS = 5900/);
assert.match(merch, /"pillow_nova"/);
assert.match(merch, /"pillow_lunis"/);
assert.match(merch, /"purchasable": False/);

const pillowBytes = ["pillow_nova.png", "pillow_lunis.png"].map((file) => {
  const bytes = fs.readFileSync(path.join(root, "app/assets/shop", file));
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", file);
  assert.ok(!bytes.subarray(0, 80).toString("utf8").includes("git-lfs"), file + " is still a Git LFS pointer");
  assert.ok(bytes.includes(Buffer.from("tRNS")) || bytes.readUInt8(25) === 6, file + " needs an alpha channel");
  return bytes;
});
assert.equal(pillowBytes[0].equals(pillowBytes[1]), false, "Nova and Lunis pillow mockups must be different images");

console.log("PASS: pillow SKUs, Coming Later plushies, and alpha mockups");
