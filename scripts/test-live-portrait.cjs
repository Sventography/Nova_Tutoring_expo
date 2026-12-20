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

// Exercise repeated mobile entry without holding a second set of geometry.
const { Box3 } = require("three");
const iterations = 30;
const expectedTriangles = 43417;
let packedBytes = 0;
for (let pass = 0; pass < iterations; pass++) {
  const view = createStudio(384);
  assert.equal(view.key.shadow.mapSize.x, 384);
  assert.equal(view.key.shadow.autoUpdate, false);
  let disposedBuffers = 0, disposedMaterials = 0, triangles = 0;
  packedBytes = 0;
  for (const item of view.meshes) {
    const geo = item.geometry;
    geo.addEventListener("dispose", () => ++disposedBuffers);
    item.material.addEventListener("dispose", () => ++disposedMaterials);
    triangles += geo.index.count / 3;
    packedBytes += geo.index.array.byteLength;
    for (const attr of Object.values(geo.attributes)) packedBytes += attr.array.byteLength;
    assert(geo.attributes.color.normalized && geo.attributes.normal.normalized);
    assert.equal(geo.attributes.position.array.BYTES_PER_ELEMENT, 2);
  }
  assert.equal(triangles, expectedTriangles);
  assert(packedBytes <= 700000, "Mobile portrait should stay below 700 kB of geometry");
  // Quantizing vertex buffers must preserve the original camera framing.
  const bounds = new Box3().setFromObject(view.root);
  assert(bounds.min.x > -2.1 && bounds.max.x < 2.1 && bounds.max.y > 1.7 && bounds.max.y < 1.95);
  view.update(REMBRANDT);
  assert(view.key.shadow.needsUpdate);
  view.key.shadow.needsUpdate = false; // simulated completed shadow pass
  view.update({ ...REMBRANDT, fill: DEFAULT.key, reflector: true, softness: 75 });
  assert(!view.key.shadow.needsUpdate, "Static shadow map should be reused");
  view.update({ ...REMBRANDT, height: 10 });
  assert(view.key.shadow.needsUpdate, "Elevation must refresh shadows");
  for (let i = 0; i < 120; i++) {
    view.update({ ...DEFAULT, ...dragPortrait(DEFAULT, i - 60, 55 - i, 120) });
    assert(view.key.position.toArray().every(Number.isFinite));
  }
  view.dispose();
  assert.equal(disposedBuffers, view.meshes.length);
  assert.equal(disposedMaterials, view.meshes.length);
}
console.log("PASS", iterations, "mobile portrait entries,", packedBytes, "geometry bytes,", expectedTriangles, "triangles");

// A mocked Expo surface lets Node exercise the component's actual lifecycle,
// including native callbacks that arrive after navigation and GL failures.
{
  const file = path.resolve(__dirname, "../features/lightingLab/LivePortrait.tsx");
  const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS,
      esModuleInterop: true, jsx: ts.JsxEmit.React,
    },
  });
  const app = { currentState: "active" };
  const next = new Map();
  let created = 0, released = 0, presented = 0, failed = 0, ready = 0;
  let initFailure = false, frameFailure = false, ticket = 0;
  class Renderer {
    constructor() {
      if (initFailure) throw new Error("simulated GL init failure");
      created++;
      this.debug = {};
      this.shadowMap = {};
    }
    render() {}
    dispose() { released++; }
  }
  const mocks = {
    "react-native": { AppState: app, Platform: { OS: "ios" } },
    "expo-gl": { GLView: "GLView" },
    three: { ...require("three"), WebGLRenderer: Renderer },
    "./studio": { createStudio, portraitCamera },
  };
  const schedule = f => { next.set(++ticket, f); return ticket; };
  const flush = () => {
    for (const [key, callback] of next) { next.delete(key); callback(); }
  };
  const exports = {};
  new Function("exports", "require", "requestAnimationFrame", "cancelAnimationFrame", outputText)(
    exports, id => mocks[id] || require(id), schedule, id => next.delete(id)
  );
  const mount = () => {
    const instance = new exports.default({
      setup: REMBRANDT, onReady: () => ready++, onFailure: () => failed++,
    });
    instance.componentDidMount();
    return instance;
  };
  const gl = {
    drawingBufferWidth: 780, drawingBufferHeight: 780,
    endFrameEXP() {
      if (frameFailure) throw new Error("simulated lost native surface");
      presented++;
    }
  };
  for (let i = 0; i < 12; i++) {
    const component = mount();
    const open = component.render().props.onContextCreate;
    open(gl);
    for (let j = 0; j < 40; j++) component.componentDidUpdate({ setup: DEFAULT });
    assert.equal(next.size, 1, "Only one frame request should be queued per surface");
    flush();
    component.componentDidUpdate({ setup: DEFAULT });
    app.currentState = "background";
    flush();
    app.currentState = "active";
    component.componentDidUpdate({ setup: DEFAULT });
    component.componentWillUnmount();
    assert.equal(next.size, 0, "Retired frames must be cancelled");
    open(gl); // late native callback
    flush();
    assert.deepEqual([created, released, presented, ready, failed], [i + 1, i + 1, i + 1, i + 1, 0]);
  }
  initFailure = true;
  const broken = mount();
  broken.render().props.onContextCreate(gl);
  broken.componentWillUnmount();
  assert.equal(failed, 1);
  initFailure = false;
  frameFailure = true;
  const interrupted = mount();
  interrupted.render().props.onContextCreate(gl);
  flush();
  interrupted.componentWillUnmount();
  assert.deepEqual([failed, released, created, next.size], [2, 13, 13, 0]);
  console.log("PASS simulated native remount, coalescing, background, late callbacks, init and frame failures");
}
