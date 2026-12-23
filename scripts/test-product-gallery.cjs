// Catalog and mobile gallery routing. No supplier, checkout, or network calls.
// Asset imports resolve to paths here. Run test-merch-spins.cjs separately
// against an asset-complete checkout to validate actual JPEG payloads.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function read(file, deps = {}) {
  const src = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const js = ts.transpileModule(src, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText;
  const mod = {};
  new Function("exports", "require", js)(mod, name => {
    if (/\.(jpg|png)$/.test(name)) return name;
    assert.ok(Object.hasOwn(deps, name), "No mock for " + name);
    return deps[name];
  });
  return mod;
}

const { catalog } = read("app/_lib/catalog.ts");
const art = read("app/_lib/catalogArt.ts");
const variants = read("features/commerce/merchVariants.ts");
const gallery = read("components/merch/productGallery.ts");
const basic = ({ children }) => React.createElement("div", {}, children);
const rn = {
  Text: basic, View: basic, Pressable: basic, Platform: { OS: "ios" },
  Animated: { Value: class { setValue() {} }, View: basic },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  StyleSheet: { create: s => s }, useWindowDimensions: () => ({ height: 812 }),
  Image: ({ source, resizeMode }) => React.createElement("span", {}, String(source) + " " + resizeMode),
};
const deps = { react: { ...React, default: React }, "react-native": rn, "./productGallery": gallery };
const { CatalogPhoto } = read("components/merch/CatalogPhoto.tsx", { ...deps, "../../app/_lib/catalogArt": art });
const { MerchSpin } = read("components/merch/MerchSpin.tsx", {
  ...deps,
  "../../features/commerce/merchVariants": variants,
  "./hoodiePhotos": read("components/merch/hoodiePhotos.ts"),
  "./spins": read("components/merch/spins.ts"),
  "./HoodieViews": { HoodieViews: ({ photos }) => photos.front + " " + photos.back },
});

const photos = new Set(["hat", "beanie_nova", "stationery_set", "pajamas", "pajama_bottoms", "keychain_nova", "lantern_keychain"]);
const missing = new Set([
  "beanie_nova_navy", "beanie_nova_maroon", "hat_navy", "hat_maroon",
  "sweat_bottoms", "sweat_bottoms_navy", "sweat_bottoms_maroon",
  "phone_case", "keychain_logo", "keychain_lunis", "keychain_nova_charm",
]);
const found = new Set();
const all = new Set();
for (const item of catalog.filter(it => ["clothing", "tangibles", "plushies"].includes(it.category))) {
  const group = variants.variantsFor(item.id);
  const choices = item.meta?.characterSkus ? Object.values(item.meta.characterSkus)
    : group.length ? group.map(entry => entry.sku) : [item.id];
  for (const sku of choices) {
    assert.ok(!all.has(sku));
    all.add(sku);
    const entry = gallery.catalogImage(sku);
    if (entry) {
      found.add(sku);
      assert.equal(item.image, entry.key, sku);
      const photo = renderToStaticMarkup(React.createElement(CatalogPhoto, { sku }));
      assert.ok(photo.includes("/shop/" + entry.key + ".png contain"), photo);
    }
    // Even if a caller passes the parent card image, reject it for an unmatched SKU.
    for (const compact of [false, true]) {
      const markup = renderToStaticMarkup(React.createElement(MerchSpin, {
        sku, compact, photo: "parent photo", onSelect: () => {},
      }));
      if (photos.has(sku)) {
        assert.match(markup, /Photos/);
      } else {
        assert.doesNotMatch(markup, /Photos/);
        if (missing.has(sku)) {
          assert.ok(markup.includes("merch360/" + sku + ".jpg"), sku);
          assert.match(markup, /Illustration/);
          if (sku.startsWith("sweat_bottoms")) assert.match(markup, /Side logo/);
        } else if (sku.startsWith("tee_")) {
          assert.ok(markup.includes("merch360/" + sku + ".jpg"), sku);
          assert.ok(markup.includes("merch360/" + sku + "-back.jpg"), sku);
          assert.match(markup, /Illustrated front and back/);
        } else if (sku.startsWith("hoodie_")) {
          for (const side of ["front", "back"]) assert.ok(markup.includes("hoodies/" + sku + "-" + side + ".jpg"), sku);
        } else {
          assert.ok(gallery.hasIllustratedGallery(sku), sku);
          assert.match(markup, /Artwork/);
        }
      }
    }
  }
}
assert.deepEqual(found, photos);
for (const sku of missing) assert.ok(all.has(sku));
assert.equal(gallery.catalogImage("beanie_nova_unknown"), undefined);
assert.equal(gallery.catalogImage("constructor"), undefined);
assert.equal(gallery.photoHeight(300, 1.5, false, 812), 200);
assert.equal(gallery.photoHeight(300, 2 / 3, false, 812), 450);
assert.equal(gallery.photoHeight(300, 2 / 3, true, 812), 300);
for (const h of [320, 568, 812, 1024]) {
  for (const ratio of [0, 0.25, 2 / 3, 1, 1.5, 3]) {
    const height = gallery.photoHeight(330, ratio, false, h);
    assert.ok(Number.isFinite(height) && height >= 110 && height <= 480);
  }
}
console.log("PASS", all.size, "SKU routes in card and detail views,", found.size, "exact catalog image routes, no fallbacks to mismatched artwork.");
