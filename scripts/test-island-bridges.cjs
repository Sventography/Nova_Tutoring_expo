// Shore bridges: walk both ways, stay off the water, slide at the joins.
// Run: node scripts/test-island-bridges.cjs
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");

function load(filename) {
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  assert.equal(
    output.diagnostics.length,
    0,
    filename + " " + output.diagnostics.map((item) => item.messageText).join("; ")
  );
  const exports = {};
  const dirname = path.dirname(filename);
  new Function("exports", "require", output.outputText)(exports, (name) => {
    if (!name.startsWith(".")) throw new Error("unexpected import " + name);
    const resolved = path.resolve(dirname, name.endsWith(".ts") ? name : name + ".ts");
    return load(resolved);
  });
  return exports;
}

const walk = load(path.join(root, "app/_lib/islandWalk.ts"));
const bridges = load(path.join(root, "app/_lib/islandBridges.ts"));

assert.equal(bridges.ISLAND_GROUP_YAW, -0.08);
assert.ok(Math.abs(bridges.SHORE_LIFT + bridges.DISTRICT_GRASS_TOP - walk.WALK_GROUND_Y) < 1e-9);
assert.equal(bridges.BRIDGE_HALF_WIDTH > walk.PLAYER_RADIUS, true);

const scene = fs.readFileSync(
  path.join(root, "app/components/island3d/NovaIsland3DScene.tsx"),
  "utf8"
);
assert.match(scene, /ISLAND_GROUP_YAW/);
assert.match(scene, /shoreWalkLayout/);
assert.match(scene, /locked:\s*false/);
assert.equal(walk.IOS_WALK_FPS, 30);
assert.equal(walk.ANDROID_WALK_FPS, 45);
assert.equal(walk.MAX_WALK_DELTA, 0.25);
assert.equal(walk.MAX_FRAME_SECONDS, 0.05);
assert.equal(walk.walkPaintIntervalMs("ios"), 1000 / 30);
assert.equal(walk.walkPaintIntervalMs("android"), 1000 / 45);

function worldFor(ids) {
  const layout = bridges.shoreWalkLayout(ids.map((id) => ({ id, locked: false })));
  return {
    layout,
    world: walk.makeWalkWorld([], [], layout.bridges, [walk.HOME_PAD, ...layout.pads]),
  };
}

function localOf(worldPoint) {
  return bridges.worldToIslandLocal(worldPoint);
}

function steer(world, start, goal, frames) {
  let pose = {
    x: start.x,
    z: start.z,
    yaw: walk.yawToward(start, goal),
  };
  let traveled = 0;
  for (let step = 0; step < frames; step += 1) {
    const before = pose;
    pose = walk.applyStick(
      { x: pose.x, z: pose.z, yaw: walk.yawToward(pose, goal) },
      { x: 0, y: 1 },
      0.05,
      world
    ).pose;
    assert.equal(walk.isWalkable(pose, world), true, "left the walkable ground");
    const hop = Math.hypot(pose.x - before.x, pose.z - before.z);
    assert.ok(hop <= walk.WALK_SPEED * 0.05 + 0.02, "step jumped " + hop);
    traveled += hop;
    if (Math.hypot(pose.x - goal.x, pose.z - goal.z) < 0.45) break;
  }
  return { pose, traveled };
}

const sets = [
  ["music"],
  ["music", "art"],
  ["music", "art", "writing"],
];

for (const ids of sets) {
  const { layout, world } = worldFor(ids);
  assert.equal(layout.pads.length, ids.length, ids.join(","));
  assert.equal(layout.bridges.length, ids.length, ids.join(","));
  assert.equal(layout.decks.length, ids.length, ids.join(","));
  assert.equal(walk.isWalkable(walk.WALK_START, world), true);
  const spot = walk.freeWalkSpot(world);
  assert.ok(spot);
  assert.equal(walk.isWalkable(spot, world), true);
  assert.ok(Math.hypot(spot.x - walk.WALK_START.x, spot.z - walk.WALK_START.z) < 1);

  const mouth = localOf({ x: 24, z: 0 });
  let pose = steer(world, walk.WALK_START, mouth, 200).pose;
  assert.ok(Math.hypot(pose.x - mouth.x, pose.z - mouth.z) < 0.5, "missed the bridge mouth");

  for (const pad of layout.pads) {
    const outbound = steer(world, pose, pad, 500);
    pose = outbound.pose;
    assert.ok(
      Math.hypot(pose.x - pad.x, pose.z - pad.z) < 0.5,
      "did not reach " + pad.id
    );
    assert.ok(outbound.traveled > 1);
  }

  const home = steer(world, pose, mouth, 500);
  pose = home.pose;
  assert.ok(Math.hypot(pose.x - mouth.x, pose.z - mouth.z) < 0.5, "did not walk back");
  const lawn = steer(world, pose, walk.WALK_START, 200);
  assert.ok(
    Math.hypot(lawn.pose.x - walk.WALK_START.x, lawn.pose.z - walk.WALK_START.z) < 0.6
  );

  // Straight along the centerline, no steering corrections. Must not jitter.
  const far = layout.pads[layout.pads.length - 1];
  const origin = localOf({ x: bridges.BRIDGE_INNER_RADIUS + 2, z: 0 });
  let straight = { x: origin.x, z: origin.z, yaw: walk.yawToward(origin, far) };
  let along = 0;
  for (let step = 0; step < 80; step += 1) {
    const before = straight;
    straight = walk.applyStick(straight, { x: 0, y: 1 }, 0.05, world).pose;
    assert.equal(walk.isWalkable(straight, world), true);
    const hop = Math.hypot(straight.x - before.x, straight.z - before.z);
    assert.ok(hop <= walk.WALK_SPEED * 0.05 + 0.02);
    const nextAlong = Math.hypot(straight.x, straight.z);
    assert.ok(nextAlong + 1e-4 >= along, "centerline walk reversed");
    along = nextAlong;
    const lateral = walk.distanceToSegment(straight, origin, far);
    assert.ok(lateral < 0.08, "drifted off the planks " + lateral);
  }
  assert.ok(along > 30, "did not cross onto the bridge");

  // Water beside the bridge is closed. The deck edge itself is walkable.
  const water = localOf({ x: 48, z: bridges.BRIDGE_HALF_WIDTH + 0.08 });
  const onBoards = localOf({
    x: 48,
    z: bridges.BRIDGE_HALF_WIDTH - walk.PLAYER_RADIUS - 0.04,
  });
  assert.equal(walk.isWalkable(water, world), false);
  assert.equal(walk.hasGround(water, world), false);
  assert.equal(walk.isWalkable(onBoards, world), true);
  assert.equal(walk.isWalkable(localOf({ x: 48, z: 0 }), world), true);

  for (const deck of layout.decks) {
    assert.equal(deck.halfWidth, bridges.BRIDGE_HALF_WIDTH);
    const mid = { x: (deck.from.x + deck.to.x) / 2, z: 0 };
    const local = localOf(mid);
    assert.equal(walk.isWalkable(local, world), true, deck.id);
    let nearest = Infinity;
    for (const bridge of layout.bridges) {
      nearest = Math.min(nearest, walk.distanceToSegment(local, bridge.from, bridge.to));
    }
    assert.ok(nearest < 0.02, deck.id + " deck is off the walk path " + nearest);
  }
}

// Angled push into the disk/bridge join slides instead of sticking.
{
  const { world } = worldFor(["science"]);
  const dir = localOf({ x: 1, z: 0 });
  const side = { x: -dir.z, z: dir.x };
  const start = {
    x: dir.x * 26 + side.x * 0.62,
    z: dir.z * 26 + side.z * 0.62,
    yaw: walk.yawToward({ x: 0, z: 0 }, localOf({ x: 1, z: 0 })) + 0.45,
  };
  assert.equal(walk.isWalkable(start, world), true);
  let pose = start;
  let traveled = 0;
  for (let step = 0; step < 40; step += 1) {
    const before = pose;
    pose = walk.applyStick(pose, { x: 0, y: 1 }, 0.05, world).pose;
    assert.equal(walk.isWalkable(pose, world), true);
    const hop = Math.hypot(pose.x - before.x, pose.z - before.z);
    assert.ok(hop <= walk.WALK_SPEED * 0.05 + 0.02);
    traveled += hop;
  }
  assert.ok(traveled > 1.5, "stuck at the disk join, moved " + traveled);
}

// The side of a shore pad slides at the grass edge and can still find the bridge home.
{
  const { layout, world } = worldFor(["music", "math"]);
  const pad = layout.pads[0];
  const next = layout.pads[1];
  const across = { x: next.x - pad.x, z: next.z - pad.z };
  const acrossLen = Math.hypot(across.x, across.z);
  const perp = { x: -across.z / acrossLen, z: across.x / acrossLen };
  const rim = bridges.DISTRICT_GRASS_RADIUS - walk.PLAYER_RADIUS - 0.05;
  let pose = {
    x: pad.x + perp.x * rim,
    z: pad.z + perp.z * rim,
    yaw: walk.yawToward(pad, { x: pad.x + perp.x, z: pad.z + perp.z }),
  };
  assert.equal(walk.isWalkable(pose, world), true);
  for (let step = 0; step < 25; step += 1) {
    const moved = walk.applyStick(pose, { x: 0, y: 1 }, 0.05, world);
    pose = moved.pose;
    assert.equal(walk.isWalkable(pose, world), true);
    assert.ok(
      Math.hypot(pose.x - pad.x, pose.z - pad.z) <=
        bridges.DISTRICT_GRASS_RADIUS - walk.PLAYER_RADIUS + 1e-4
    );
  }

  const back = steer(world, pose, localOf({ x: 24, z: 0 }), 500);
  assert.ok(Math.hypot(back.pose.x, back.pose.z) < 26, "could not leave the pad for home");

  const gap = {
    x: (pad.x + next.x) / 2,
    z: (pad.z + next.z) / 2,
  };
  assert.equal(walk.isWalkable(gap, world), true, "gap between pads");
  const gapSide = {
    x: gap.x + perp.x * (bridges.BRIDGE_HALF_WIDTH + 0.1),
    z: gap.z + perp.z * (bridges.BRIDGE_HALF_WIDTH + 0.1),
  };
  assert.equal(walk.isWalkable(gapSide, world), false, "water between pads");
}

// A locked plot drops out and blocks the chain. Nothing here consults level or unlocks.
{
  const open = bridges.shoreWalkLayout([
    { id: "music", locked: false },
    { id: "art", locked: true },
    { id: "writing", locked: false },
  ]);
  assert.deepEqual(open.pads.map((pad) => pad.id), ["shore:music"]);
  assert.equal(open.bridges.length, 1);
  const world = walk.makeWalkWorld([], [], open.bridges, [walk.HOME_PAD, ...open.pads]);
  const writing = bridges.worldToIslandLocal(bridges.districtWorldPoint(2));
  assert.equal(walk.isWalkable(writing, world), false);
  const art = bridges.worldToIslandLocal(bridges.districtWorldPoint(1));
  assert.equal(walk.isWalkable(art, world), false);
  assert.equal(walk.isWalkable(open.pads[0], world), true);
  assert.equal(bridges.shoreWalkLayout([]).pads.length, 0);
  assert.equal(
    bridges.shoreWalkLayout([{ id: "film", locked: false }]).pads.some((pad) => pad.id === "shore:art"),
    false
  );
}

// Rails sit outside the walkable half-width and below eye height.
{
  const layout = bridges.shoreWalkLayout([
    { id: "music" },
    { id: "art" },
    { id: "space" },
  ]);
  const pieces = bridges.bridgePieceCounts(layout.decks);
  const built = bridges.bridgeInstances(layout.decks);
  assert.equal(built.planks.length, pieces.planks);
  assert.equal(built.hardware.length, pieces.rails + pieces.posts);
  assert.ok(pieces.planks < 160, "too many planks " + pieces.planks);
  assert.ok(pieces.posts < 120, "too many posts " + pieces.posts);
  for (const plank of built.planks) {
    assert.ok(Math.abs(plank.z) < 1e-6);
    assert.ok(Math.abs(plank.sz - bridges.BRIDGE_HALF_WIDTH * 2) < 1e-6);
  }
  for (const piece of built.hardware) {
    assert.ok(Math.abs(piece.z) > bridges.BRIDGE_HALF_WIDTH);
  }
  const railTop = bridges.DISTRICT_GRASS_TOP + 0.34;
  assert.ok(bridges.SHORE_LIFT + railTop < walk.WALK_GROUND_Y + walk.EYE_HEIGHT - 0.6);
}

// Overview keeps the disk, the bridge, and the shore inside a phone-shaped frame.
function maxNdc(pose, points, aspect) {
  const fov = (46 * Math.PI) / 180;
  const target = { x: pose.targetX, y: pose.targetY, z: pose.targetZ };
  const cam = {
    x: target.x + pose.distance * Math.sin(pose.polar) * Math.sin(pose.azimuth),
    y: target.y + pose.distance * Math.cos(pose.polar),
    z: target.z + pose.distance * Math.sin(pose.polar) * Math.cos(pose.azimuth),
  };
  const forward = normalize({
    x: target.x - cam.x,
    y: target.y - cam.y,
    z: target.z - cam.z,
  });
  const zaxis = { x: -forward.x, y: -forward.y, z: -forward.z };
  const xaxis = normalize(cross({ x: 0, y: 1, z: 0 }, zaxis));
  const yaxis = cross(zaxis, xaxis);
  const tan = Math.tan(fov / 2);
  let max = 0;
  for (const point of points) {
    const v = { x: point.x - cam.x, y: point.y - cam.y, z: point.z - cam.z };
    const depth = dot(v, forward);
    assert.ok(depth > 1, "point behind the camera");
    const x = dot(v, xaxis);
    const y = dot(v, yaxis);
    max = Math.max(max, Math.abs(x / (depth * tan * aspect)), Math.abs(y / (depth * tan)));
  }
  return max;
}

function normalize(v) {
  const length = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}
function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function framePoints(includeLegendaries) {
  const points = [];
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2;
    points.push({ x: Math.cos(angle) * 31, y: 1.2, z: Math.sin(angle) * 31 });
  }
  points.push({ x: 48, y: walk.WALK_GROUND_Y + 0.4, z: 0 });
  for (let index = 0; index < 3; index += 1) {
    const plot = bridges.districtWorldPoint(index);
    points.push({ x: plot.x, y: bridges.SHORE_LIFT + 2.4, z: plot.z });
  }
  if (includeLegendaries) {
    for (const satellite of [
      [32.17, 2.4, 16.17],
      [2.11, 2.45, 35.94],
      [-30.07, 2.35, 19.79],
      [-32.17, 2.43, -16.17],
      [-2.11, 2.53, -35.94],
      [30.07, 2.57, -19.79],
    ]) {
      points.push({ x: satellite[0], y: satellite[1], z: satellite[2] });
    }
  }
  return points;
}

for (const legendaries of [false, true]) {
  const pose = bridges.shoreOverviewPose(legendaries);
  assert.ok(pose.distance <= 90, "pinch zoom would clamp this overview");
  assert.ok(pose.polar <= 1.34 && pose.polar >= 0.38);
  assert.equal(pose.far, 240);
  for (const aspect of [0.75, 1.55]) {
    const ndc = maxNdc(pose, framePoints(legendaries), aspect);
    assert.ok(ndc < 0.96, "overview clips the world " + ndc + " legendaries=" + legendaries);
  }
}

const round = bridges.islandLocalToWorld(bridges.worldToIslandLocal({ x: 76, z: 0 }));
assert.ok(Math.abs(round.x - 76) < 1e-6);
assert.ok(Math.abs(round.z) < 1e-6);

console.log("island bridge tests passed");
