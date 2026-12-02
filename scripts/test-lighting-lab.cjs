const assert = require("node:assert/strict");
const { DEFAULT, REMBRANDT, FILL_START, decodeSetup, lighting, moveLight } =
  require("../features/lightingLab/model.ts");

assert.equal(lighting(DEFAULT).left, lighting(DEFAULT).right);
assert.equal(lighting(DEFAULT).triangle, 0);
const rembrandt = lighting(REMBRANDT);
assert.ok(rembrandt.left - rembrandt.right > 0.35);
assert.ok(rembrandt.triangle > 0.85 && rembrandt.shadow > 0.3);
const mirrored = lighting({ ...REMBRANDT, key: { ...REMBRANDT.key, x: 0.65 } });
assert.equal(mirrored.right, rembrandt.left);
assert.equal(mirrored.noseX, -rembrandt.noseX);
assert.equal(mirrored.triangle, rembrandt.triangle);
assert.equal(lighting({ ...REMBRANDT, height: 0 }).triangle, 0);
assert.ok(lighting({ ...REMBRANDT, height: 50 }).noseY > rembrandt.noseY);
assert.ok(lighting({ ...REMBRANDT, brightness: 30 }).left < rembrandt.left);
assert.equal(lighting({ ...REMBRANDT, brightness: 0 }).triangle, 0);
assert.ok(lighting({ ...REMBRANDT, fill: FILL_START }).right > rembrandt.right);
assert.ok(lighting({ ...REMBRANDT, fill: FILL_START }).right >
  lighting({ ...REMBRANDT, fill: { ...FILL_START, x: -0.75 } }).right);
assert.ok(lighting({ ...REMBRANDT, reflector: true }).shadow < rembrandt.shadow);
assert.deepEqual(moveLight(DEFAULT.key, 300, -300, 200, 80), { x: 1, depth: 0.32 });
assert.deepEqual(moveLight(DEFAULT.key, -300, 300, 200, 80), { x: -1, depth: 1 });
assert.equal(moveLight(DEFAULT.key, 25, 0, 200, 80).x, 0.25);

const saved = { ...REMBRANDT, fill: FILL_START, reflector: true };
const encode = setup => JSON.stringify({ version: 1, ...setup });
assert.deepEqual(decodeSetup(encode(saved)), saved);
assert.deepEqual(decodeSetup(encode(DEFAULT)), DEFAULT);
for (const bad of ["{", "null", "{}", encode({ ...saved, brightness: 101 }),
  encode({ ...saved, height: "35" }), encode({ ...saved, reflector: 1 }),
  encode({ ...saved, fill: { x: 0, depth: 0 } }), encode({ ...saved, version: 2 })]) {
  assert.throws(() => decodeSetup(bad));
}
console.log("PASS lighting direction, mirrored Rembrandt pattern, height, brightness, fill/bounce, drag bounds and saved setup validation");
