// Verify that the actual catalog, picker and the checked-in turntables agree.
// No network, GL, Stripe or image generator needed for this test.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
function read(relative) {
  const file = path.join(root,relative);
  const js = ts.transpileModule(fs.readFileSync(file,"utf8"), {
    compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022}
  }).outputText;
  const module = {};
  new Function("exports", "require", js)(module, asset => path.resolve(path.dirname(file),asset));
  return module;
}
const { catalog } = read("app/_lib/catalog.ts");
const { hasMerchSpin, variantsFor } = read("features/commerce/merchVariants.ts");
const { spins } = read("components/merch/spins.ts");
const { hoodiePhotos } = read("components/merch/hoodiePhotos.ts");
const physical = catalog.filter(item => ["clothing","tangibles","plushies"].includes(item.category));
const expected = new Set();
for (const item of physical) {
  const choices = variantsFor(item.id);
  const keys = item.meta?.characterSkus ? Object.values(item.meta.characterSkus)
    : choices.length ? choices.map(row=>row.sku) : [item.id];
  for (const key of keys) {
    assert(!expected.has(key), "Shared SKU " + key);
    assert(hasMerchSpin(key), "Missing gallery " + key);
    expected.add(key);
  }
}
assert.deepEqual(new Set([...Object.keys(spins), ...Object.keys(hoodiePhotos)]), expected);
assert.deepEqual(new Set(Object.keys(hoodiePhotos)), new Set(variantsFor("hoodie_nova").map(v=>v.sku)));
assert.deepEqual(variantsFor("keychain_nova").map(o=>o.label), ["Original","Logo","Lunis","Nova"]);
assert.deepEqual(variantsFor("hoodie_nova").map(o=>o.label), ["Black","Navy","Maroon","Sport Grey"]);
// Read baseline and progressive JPEG SOF dimensions from the actual payload.
// A Git-LFS pointer, missing view or duplicated poster must fail the check.
const hashes = new Set();
let bytes = 0;
function check(filename, size) {
  const data = fs.readFileSync(filename);
  assert.equal(data.readUInt16BE(0), 0xffd8,filename);
  assert.equal(data.readUInt16BE(data.length-2), 0xffd9,filename);
  const hash = crypto.createHash("sha256").update(data).digest("hex");
  assert(!hashes.has(hash), "Duplicate render " + filename);
  hashes.add(hash);
  bytes += data.length;
  for (let i = 2; i < data.length - 8;) {
    const marker = data.readUInt16BE(i);
    if (marker===0xffc0 || marker===0xffc2) {
      assert.equal(data.readUInt16BE(i+5),size,filename);
      assert.equal(data.readUInt16BE(i+7),size,filename);
      return;
    }
    i += 2 + data.readUInt16BE(i+2);
  }
  throw new Error("No JPEG frame " + filename);
}
for (const sku of expected) {
  if (hoodiePhotos[sku]) {
    assert(!spins[sku], "Hoodie unexpectedly includes a rotation sheet");
    for (const side of ["front", "back"]) {
      const shot = hoodiePhotos[sku][side];
      assert.equal(path.basename(shot),sku+"-"+side+".jpg");
      check(shot,443);
    }
    continue;
  }
  const {poster, atlas} = spins[sku];
  assert.equal(path.basename(poster),sku+".jpg");
  assert.equal(path.basename(atlas),sku+"-spin.jpg");
  if (sku.startsWith("tee_nova_glow")) {
    check(path.join(root,"assets/merch360",sku+"-back.jpg"),480);
  }
  check(poster,480);
  check(atlas,1920);
}
console.log("PASS",physical.length,"physical cards,",Object.keys(spins).length,"rotation sheets, 4 hoodie photo pairs and 4 tee illustration pairs,",bytes,"bytes.");
