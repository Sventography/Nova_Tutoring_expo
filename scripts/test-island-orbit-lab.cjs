// Run: node scripts/test-island-orbit-lab.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(relativePath) {
  const file = path.join(__dirname, "..", relativePath);
  const source = fs.readFileSync(file, "utf8");
  const { outputText, diagnostics } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
    reportDiagnostics: true,
  });
  const errors = diagnostics.filter((d) => d.category === ts.DiagnosticCategory.Error);
  assert.equal(errors.length, 0, relativePath + " failed to transpile");
  const mod = { exports: {} };
  const localRequire = (id) => {
    if (id.startsWith(".")) return load(path.join(path.dirname(relativePath), id));
    return require(id);
  };
  new Function("module", "exports", "require", outputText)(mod, mod.exports, localRequire);
  return mod.exports;
}

delete process.env.EXPO_PUBLIC_ISLAND_ORBIT_LAB;
delete process.env.EXPO_PUBLIC_ISLAND_WALKING;

const flags = load("app/_lib/islandPrototypeFlags.ts");
assert.equal(flags.ISLAND_ORBIT_LAB_ENABLED, false);
assert.equal(flags.ISLAND_WALKING_ENABLED, false);

const flagSource = fs.readFileSync(path.join(__dirname, "../app/_lib/islandPrototypeFlags.ts"), "utf8");
assert.match(flagSource, /FORCE_ISLAND_ORBIT_LAB = false/);
assert.match(flagSource, /FORCE_ISLAND_WALKING = false/);
assert.match(flagSource, /EXPO_PUBLIC_ISLAND_ORBIT_LAB/);
assert.match(flagSource, /EXPO_PUBLIC_ISLAND_WALKING/);

const math = load("app/_lib/islandOrbitMath.ts");
const {
  ORBIT_RADIUS_MIN,
  ORBIT_RADIUS_MAX,
  ANGULAR_SPEED_MIN,
  ANGULAR_SPEED_MAX,
  ORBIT_MAX_STEP_SECONDS,
  angularSpeedForRadius,
  orbitPoint,
  advanceOrbit,
  radiusFromPointer,
  pixelRadiusFor,
  dragHint,
  clampRadius,
  stepRadius,
  DRAG_HINTS,
} = math;

assert.equal(DRAG_HINTS.closer, "Closer = stronger pull, faster orbit");
assert.equal(DRAG_HINTS.farther, "Farther = weaker pull, slower orbit");

for (const radius of [0.7, 0.85, 1, 1.25, 1.6, 2]) {
  const speed = angularSpeedForRadius(radius);
  const kepler = Math.pow(radius, -1.5);
  assert.ok(Math.abs(speed - kepler) < 1e-12, radius + " speed " + speed);
  assert.ok(speed >= ANGULAR_SPEED_MIN && speed <= ANGULAR_SPEED_MAX);
  const point = orbitPoint(radius, 0.4);
  assert.ok(Math.abs(Math.hypot(point.x, point.y) - radius) < 1e-12);
}

assert.ok(angularSpeedForRadius(ORBIT_RADIUS_MIN) > angularSpeedForRadius(1));
assert.ok(angularSpeedForRadius(1) > angularSpeedForRadius(ORBIT_RADIUS_MAX));
const ratio = angularSpeedForRadius(0.8) / angularSpeedForRadius(1.6);
assert.ok(Math.abs(ratio - Math.pow(2, 1.5)) < 1e-12);

assert.equal(angularSpeedForRadius(0.01), angularSpeedForRadius(ORBIT_RADIUS_MIN));
assert.equal(angularSpeedForRadius(80), angularSpeedForRadius(ORBIT_RADIUS_MAX));
assert.ok(angularSpeedForRadius(0.01) < Math.pow(0.01, -1.5));
assert.equal(clampRadius(Number.NaN), 1);
assert.equal(clampRadius(-4), ORBIT_RADIUS_MIN);
assert.equal(clampRadius(9), ORBIT_RADIUS_MAX);

const speed = angularSpeedForRadius(1);
const stepped = advanceOrbit(1, 0.2, 0.04);
assert.ok(Math.abs(stepped.angle - (0.2 + speed * 0.04)) < 1e-12);
const hitch = advanceOrbit(1, 0, 2);
assert.ok(Math.abs(hitch.angle - speed * ORBIT_MAX_STEP_SECONDS) < 1e-12);
assert.equal(advanceOrbit(1, 1, -1).angle, 1);
assert.ok(advanceOrbit(0.75, 0, 0.05).angle > advanceOrbit(1.8, 0, 0.05).angle);

const width = 300;
const height = 280;
for (const radius of [ORBIT_RADIUS_MIN, 1, 1.4, ORBIT_RADIUS_MAX]) {
  const pix = pixelRadiusFor(width, height, radius);
  const back = radiusFromPointer({ x: width / 2 + pix, y: height / 2, width, height });
  assert.ok(Math.abs(back - radius) < 1e-9, radius + " pointer " + back);
}
assert.equal(radiusFromPointer({ x: width / 2, y: height / 2, width, height }), ORBIT_RADIUS_MIN);
assert.equal(radiusFromPointer({ x: 0, y: 0, width: 0, height: 10 }), 1);
assert.equal(dragHint(1, 1.2), "farther");
assert.equal(dragHint(1.4, 0.9), "closer");
assert.equal(dragHint(1, 1.005), "steady");
assert.equal(stepRadius(0.7, "closer"), ORBIT_RADIUS_MIN);
assert.equal(stepRadius(2, "farther"), ORBIT_RADIUS_MAX);
assert.ok(stepRadius(1, "closer") < 1);

const walk = load("app/_lib/islandWalk.ts");
const { resolveWalk, ISLAND_WALK_RADIUS, WALK_BLOCKERS, ORBIT_LAB_LOCAL_POSITION } = walk;
const free = resolveWalk(6, 6);
assert.ok(Math.abs(free.x - 6) < 1e-9 && Math.abs(free.z - 6) < 1e-9);
const edge = resolveWalk(100, 0);
assert.ok(Math.abs(Math.hypot(edge.x, edge.z) - ISLAND_WALK_RADIUS) < 1e-9);
const again = resolveWalk(edge.x, edge.z);
assert.ok(Math.abs(again.x - edge.x) < 1e-9 && Math.abs(again.z - edge.z) < 1e-9);
for (const blocker of WALK_BLOCKERS) {
  const pushed = resolveWalk(blocker.x, blocker.z, true);
  const dist = Math.hypot(pushed.x - blocker.x, pushed.z - blocker.z);
  assert.ok(dist >= blocker.radius - 1e-6, blocker.id + " still inside " + dist);
  assert.ok(Math.hypot(pushed.x, pushed.z) <= ISLAND_WALK_RADIUS + 1e-6);
}
const openDais = resolveWalk(ORBIT_LAB_LOCAL_POSITION.x, ORBIT_LAB_LOCAL_POSITION.z, false);
assert.ok(Math.abs(openDais.x - ORBIT_LAB_LOCAL_POSITION.x) < 1e-9);
assert.equal(resolveWalk(Number.NaN, 1).x, walk.WALK_START.x);

const scene = fs.readFileSync(path.join(__dirname, "../app/components/island3d/NovaIsland3DScene.tsx"), "utf8");
const modal = fs.readFileSync(path.join(__dirname, "../app/components/island3d/OrbitLabModal.tsx"), "utf8");
const landmark = fs.readFileSync(path.join(__dirname, "../app/components/island3d/OrbitLabLandmark.tsx"), "utf8");
assert.match(scene, /ISLAND_ORBIT_LAB_ENABLED && !builderEditing/);
assert.match(scene, /walkCameraActive\.current/);
assert.match(scene, /walkStickClaimed\.current/);
assert.match(scene, /ISLAND_WALKING_ENABLED &&/);
assert.match(landmark, /advanceOrbit/);
assert.match(modal, /advanceOrbit/);
assert.match(modal, /radiusFromPointer/);
assert.match(modal, /DRAG_HINTS\[hint\]/);
assert.equal(/addCoins|addXP|AsyncStorage|fetch\(/.test(modal), false);
assert.equal(/addCoins|addXP|AsyncStorage|fetch\(/.test(landmark), false);

const island = fs.readFileSync(path.join(__dirname, "../app/(tabs)/island.tsx"), "utf8");
assert.match(island, /ISLAND_ORBIT_LAB_ENABLED/);
assert.match(island, /OrbitLabModal/);

console.log("Island orbit lab math, walk clamp, and flag gates passed");
