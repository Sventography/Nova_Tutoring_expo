/* Run with node scripts/test-live-portrait.cjs. No WebGL context or credentials required. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const ts = require("typescript");

function source(name) {
  const file = path.resolve(__dirname, "../features/lightingLab", name + ".ts");
  const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, createRequire(file));
  return exports;
}

const { AD_SETUP, DEFAULT, REMBRANDT, BUTTERFLY, SPLIT, LOOP, decodeSetup, dragPortrait, lightingPattern } = source("model");
const { createStudio, portraitCamera } = source("studio");

for (const [setup, pattern] of [[REMBRANDT,"Rembrandt"], [BUTTERFLY,"butterfly"], [SPLIT,"split"], [LOOP,"loop"]]) {
  assert.equal(lightingPattern(setup), pattern);
}
assert.deepEqual(decodeSetup(JSON.stringify({ version: 1, ...AD_SETUP })), AD_SETUP);
assert.deepEqual(dragPortrait(DEFAULT, -600, 500, 260), { key: {x: -1, depth: 0.72}, height: 0 });
assert.deepEqual(dragPortrait(DEFAULT, 400, -200, 260), { key: {x: 1, depth: 0.72}, height: 65 });

const studio = createStudio();
const { key, fill, rim, reflector, meshes, update } = studio;
const camera = portraitCamera();
assert(camera.isOrthographicCamera && camera.manual);
assert.equal(meshes.length, 4);
assert(key.castShadow);
for (const mesh of meshes) {
  assert(mesh.castShadow && mesh.receiveShadow);
  const geometry = mesh.geometry;
  const positions = geometry.getAttribute("position");
  assert(positions.count > 0 && positions.count < 65536);
  for (const attribute of ["position", "normal", "color"]) {
    const data = geometry.getAttribute(attribute);
    assert.equal(data.count, positions.count);
    assert(data.array.every(Number.isFinite));
  }
  const faces = geometry.getIndex();
  assert(faces.count > 0 && faces.count % 3 === 0);
  assert(faces.array.every(i => i < positions.count));
}
const eyes = meshes.find(mesh => mesh.name === "glass");
assert(eyes.material.roughness < 0.3, "The eyes need a glossy material to reflect moving lights.");
const close = (a, b) => assert(Math.abs(a - b) < 1e-6, a + " ≠ " + b);
const azimuth = light => Math.atan2(light.position.x, light.position.z) * 180 / Math.PI;

update(AD_SETUP);
close(azimuth(key), 60);
close(azimuth(fill), -15);
close(Math.asin(key.position.y / key.position.length()) * 180 / Math.PI, 30);
assert(fill.intensity > 0 && fill.intensity < key.intensity);
const power = key.intensity;
const radius = key.position.length();
update({ ...AD_SETUP, height: 60 });
close(key.position.length(), radius);
close(key.intensity, power);
assert(key.position.y > 0.8 * radius);
update({ ...REMBRANDT, reflector: true, back: DEFAULT.key });
close(azimuth(key), -45);
assert.equal(fill.intensity, 0);
assert(reflector.position.x > 0 && reflector.intensity > 0);
assert(rim.position.z < 0 && rim.intensity > 0);
update({ ...AD_SETUP, reflector: true, brightness: 0 });
assert.equal(key.intensity, 0);
assert.equal(reflector.intensity, 0);
assert.equal(rim.intensity, 0);
assert(fill.intensity > 0);
let freed = 0;
for (const m of meshes) m.geometry.addEventListener("dispose", () => freed++);
studio.dispose();
assert.equal(freed, meshes.length);
console.log("PASS portrait mesh, eye materials, key direction and height, presets, fill, bounce, rim and cleanup");
