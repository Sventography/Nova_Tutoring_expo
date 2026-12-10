const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../features/creativeIsland/world.ts"), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const mod = { exports: {} };
new Function("module", "exports", outputText)(mod, mod.exports);
const nav = mod.exports;

assert.deepEqual(nav.stickVector({ x: 1, y: 0 }), { x: 1, z: 0 });
assert.deepEqual(nav.stickVector({ x: -1, y: 0 }), { x: -1, z: -0 });
assert.deepEqual(nav.stickVector({ x: 0, y: 1 }), { x: 0, z: -1 });
assert.deepEqual(nav.stickVector({ x: 0, y: -1 }), { x: 0, z: 1 });
const diagonal = nav.stickVector({ x: 1, y: 1 });
assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z) - 1) < 1e-12);
assert.deepEqual(nav.stickVector({ x: 0.05, y: 0.01 }), { x: 0, z: 0 });
assert.deepEqual(nav.stickVector({ x: NaN, y: 1 }), { x: 0, z: 0 });
assert.deepEqual(nav.stickVector({ x: 1, y: 0 }, { x: 1, z: 0 }), { x: 0, z: 1 });

for (const pad of nav.WORLD_PADS) {
  const point = nav.destinationPosition(pad.id);
  assert.equal(nav.isWalkable(point), true, `Spawn ${pad.id}`);
  assert.equal(nav.nearbyLandmark(point), pad.id === "home" ? null : pad.id);
}
assert.equal(nav.hasGround({ x: 11, z: 0 }), true);
assert.equal(nav.hasGround({ x: 11, z: 1.2 }), false);
assert.equal(nav.hasGround({ x: 13, z: 13 }), false);
assert.equal(nav.isWalkable({ x: 0, z: 0 }), false, "Fountain blocks walker");
for (const landmark of nav.LANDMARKS) {
  assert.equal(nav.isWalkable(landmark), false, `${landmark.id} has a solid footprint`);
}

// A real sequence of movement crosses the bridge and reaches the science pad.
let point = { ...nav.HOME_POINT };
for (let i = 0; i < 65; i += 1) {
  const next = nav.moveWalker(point, { x: 0, y: -1 }, 0.05);
  assert.equal(nav.isWalkable(next), true);
  assert.ok(Math.hypot(next.x - point.x, next.z - point.z) <= 0.180001);
  point = next;
}
assert.ok(point.z > 15 && point.z < 18, "Crosses actual bridge into another district");
assert.equal(nav.nearbyLandmark(point), "science");

// Input release, non-finite durations, frame hitches and shore limits.
assert.deepEqual(nav.moveWalker(point, { x: 0, y: 0 }, 0.05), point);
assert.deepEqual(nav.moveWalker(point, { x: 1, y: 0 }, NaN), point);
const hitch = nav.moveWalker(nav.HOME_POINT, { x: 1, y: 0 }, 100);
assert.ok(Math.hypot(hitch.x - nav.HOME_POINT.x, hitch.z - nav.HOME_POINT.z) <= 0.180001);
let edge = nav.destinationPosition("painting");
for (let i = 0; i < 400; i += 1) edge = nav.moveWalker(edge, { x: 1, y: -1 }, 0.05);
assert.equal(nav.isWalkable(edge), true);
assert.ok(Math.hypot(edge.x - 20, edge.z) <= 6.1 + 1e-9);
assert.deepEqual(nav.moveWalker({ x: NaN, z: 0 }, { x: 0, y: 0 }, 0.05), nav.HOME_POINT);
assert.equal(nav.obscuresWalker({ x: 0, z: 24 }, { x: 0, z: 16 }, { x: 0, z: 19 }, 2), true, "Science dome hides player without fading");
assert.equal(nav.obscuresWalker({ x: 0, z: 24 }, { x: 0, z: 16 }, { x: 4, z: 19 }, 2), false, "Objects beside sightline stay opaque");
assert.equal(nav.obscuresWalker({ x: 0, z: 24 }, { x: 0, z: 16 }, { x: 0, z: 28 }, 2), false, "Objects behind camera stay opaque");
assert.equal(nav.obscuresWalker({ x: 0, z: 24 }, { x: 0, z: 16 }, { x: 0, z: 12 }, 2), false, "Objects behind player stay opaque");
assert.equal(nav.obscuresWalker({ x: 0, z: 16 }, { x: 0, z: 16 }, { x: 0, z: 19 }, 2), false);
assert.equal(nav.obscuresWalker({ x: NaN, z: 24 }, { x: 0, z: 16 }, { x: 0, z: 19 }, 2), false);
console.log("Creative Island navigation passed: directions, bridges, footprints, limits, release and travel");
