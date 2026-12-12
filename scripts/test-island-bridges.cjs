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
    if (!name.startsWith(".")) return require(name);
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
assert.match(scene, /ISLAND_BASE_NAME/);
assert.match(scene, /setApproachLaneShift/);
assert.match(scene, /shoreWalkLayout/);
assert.match(scene, /locked:\s*false/);
assert.equal(walk.IOS_WALK_FPS, 30);
assert.equal(walk.ANDROID_WALK_FPS, 45);
assert.equal(walk.MAX_WALK_DELTA, 0.25);
assert.equal(walk.MAX_FRAME_SECONDS, 0.05);
assert.equal(walk.walkPaintIntervalMs("ios"), 1000 / 30);
assert.equal(walk.walkPaintIntervalMs("android"), 1000 / 45);

function worldFor(ids, level = 10) {
  const layout = bridges.shoreWalkLayout(
    ids.map((id) => ({ id, locked: false })),
    level
  );
  return {
    layout,
    world: walk.makeWalkWorld(
      layout.blockers,
      [],
      layout.bridges,
      [walk.HOME_PAD, ...layout.pads]
    ),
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
    const beforeX = pose.x;
    const beforeZ = pose.z;
    pose = walk.applyStick(
      { x: pose.x, z: pose.z, yaw: walk.yawToward(pose, goal) },
      { x: 0, y: 1 },
      0.05,
      world
    ).pose;
    assert.equal(walk.isWalkable(pose, world), true, "left the walkable ground");
    const hop = Math.hypot(pose.x - beforeX, pose.z - beforeZ);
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
    const outbound = steer(world, pose, pad, 800);
    pose = outbound.pose;
    assert.ok(walk.isWalkable(pose, world), pad.id);
    assert.ok(
      Math.hypot(pose.x - pad.x, pose.z - pad.z) <
        pad.radius - walk.PLAYER_RADIUS + 0.05,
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
    const beforeX = straight.x;
    const beforeZ = straight.z;
    straight = walk.applyStick(straight, { x: 0, y: 1 }, 0.05, world).pose;
    assert.equal(walk.isWalkable(straight, world), true);
    const hop = Math.hypot(straight.x - beforeX, straight.z - beforeZ);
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
    const beforeX = pose.x;
    const beforeZ = pose.z;
    pose = walk.applyStick(pose, { x: 0, y: 1 }, 0.05, world).pose;
    assert.equal(walk.isWalkable(pose, world), true);
    const hop = Math.hypot(pose.x - beforeX, pose.z - beforeZ);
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
  let pose = null;
  let bestAlign = Infinity;
  for (let index = 0; index < 24; index += 1) {
    const angle = (index / 24) * Math.PI * 2;
    const outwardX = Math.cos(angle);
    const outwardZ = Math.sin(angle);
    const candidate = {
      x: pad.x + outwardX * rim,
      z: pad.z + outwardZ * rim,
      yaw: walk.yawToward(pad, {
        x: pad.x + outwardX,
        z: pad.z + outwardZ,
      }),
    };
    if (!walk.isWalkable(candidate, world)) continue;
    const align = Math.abs(outwardX * across.x + outwardZ * across.z) / acrossLen;
    if (align < bestAlign) {
      bestAlign = align;
      pose = candidate;
    }
  }
  assert.ok(pose, "no open rim on the pad");
  for (let step = 0; step < 25; step += 1) {
    const moved = walk.applyStick(pose, { x: 0, y: 1 }, 0.05, world);
    pose = moved.pose;
    assert.equal(walk.isWalkable(pose, world), true);
    assert.ok(
      Math.hypot(pose.x - pad.x, pose.z - pad.z) <=
        bridges.DISTRICT_GRASS_RADIUS - walk.PLAYER_RADIUS + 1e-4
    );
  }

  const span = Math.hypot(pad.x, pad.z) || 1;
  const ux = pad.x / span;
  const uz = pad.z / span;
  let gate = null;
  for (const sign of [1, -1]) {
    const point = {
      x: pad.x - ux * 0.85 + -uz * 0.75 * sign,
      z: pad.z - uz * 0.85 + ux * 0.75 * sign,
    };
    if (walk.isWalkable(point, world)) {
      gate = point;
      break;
    }
  }
  assert.ok(gate, "no clear exit beside the trunk");
  const back = steer(world, gate, localOf({ x: 24, z: 0 }), 500);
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
  assert.ok(pose.distance <= 150, "pinch zoom would clamp this overview");
  assert.ok(pose.polar <= 1.34 && pose.polar >= 0.38);
  assert.equal(pose.far, 400);
  assert.ok(pose.fogNear >= 50 && pose.fogNear <= 120);
  assert.ok(pose.fogFar > pose.distance + 80, "fog swallows the far disk");
  assert.ok(pose.fogFar < pose.distance * 3, "fog never catches the long span");
  for (const aspect of [0.75, 1.55]) {
    const ndc = maxNdc(pose, framePoints(legendaries), aspect);
    assert.ok(ndc < 0.96, "overview clips the world " + ndc + " legendaries=" + legendaries);
  }
  const portrait = maxNdc(pose, portraitFrame(), 0.46);
  if (!legendaries) {
    assert.ok(portrait >= 0.92 && portrait <= 0.95, "portrait margin " + portrait);
  } else {
    assert.ok(portrait < 0.98, "portrait clips disk and shores " + portrait);
  }
}

function diskRim() {
  const points = [];
  for (let index = 0; index < 16; index += 1) {
    const angle = (index / 16) * Math.PI * 2;
    points.push({ x: Math.cos(angle) * 30, y: 0.7, z: Math.sin(angle) * 30 });
    points.push({ x: Math.cos(angle) * 30, y: 2.2, z: Math.sin(angle) * 30 });
  }
  points.push({ x: 0, y: 1, z: 0 });
  return points;
}

function portraitFrame() {
  const points = diskRim();
  for (let index = 0; index < 3; index += 1) {
    const plot = bridges.districtWorldPoint(index);
    points.push({ x: plot.x, y: bridges.SHORE_LIFT + 2.4, z: plot.z });
    points.push({ x: plot.x, y: bridges.SHORE_LIFT + 0.4, z: plot.z + 1.8 });
    points.push({ x: plot.x, y: bridges.SHORE_LIFT + 0.4, z: plot.z - 1.8 });
  }
  return points;
}

const round = bridges.islandLocalToWorld(bridges.worldToIslandLocal({ x: 76, z: 0 }));
assert.ok(Math.abs(round.x - 76) < 1e-6);
assert.ok(Math.abs(round.z) < 1e-6);

assert.ok(bridges.DISTRICT_SHORE_X - 6.2 - bridges.DECK_CLEARANCE_MIN_X > 40);
assert.ok(bridges.DECK_CLEARANCE_MIN_X >= 33);

// A default decoration on the mouth must not seal the lane.
{
  const ray = localOf({ x: 1, z: 0 });
  const span = Math.hypot(ray.x, ray.z);
  const mouth = { x: (ray.x / span) * bridges.BRIDGE_MOUTH_RADIUS, z: (ray.z / span) * bridges.BRIDGE_MOUTH_RADIUS };
  assert.equal(bridges.closesBridgeLane(mouth.x, mouth.z, 0.8), true);
  bridges.setApproachLaneShift(false);
  const held = bridges.placementOffApproachLane(mouth.x, mouth.z, 0.8);
  assert.equal(held.x, mouth.x);
  assert.equal(held.z, mouth.z);
  bridges.setApproachLaneShift(true);
  const shifted = bridges.placementOffApproachLane(mouth.x, mouth.z, 0.8);
  bridges.setApproachLaneShift(false);
  assert.equal(bridges.closesBridgeLane(shifted.x, shifted.z, 0.8), false);
  const { layout } = worldFor(["music"], 1);
  const open = walk.makeWalkWorld(
    bridges.blockersOutsideLanes([{ id: "decor", x: mouth.x, z: mouth.z, radius: 0.8 }], layout.bridges),
    [],
    layout.bridges,
    [walk.HOME_PAD, ...layout.pads]
  );
  assert.equal(walk.isWalkable(mouth, open), true, "decoration sealed the bridge mouth");
}

// Losing the shore mid-bridge projects back along the lane, not to the spawn.
{
  const stranded = localOf({ x: 52, z: 0 });
  const home = walk.makeWalkWorld();
  const back = walk.nearestWalkable(stranded, home);
  assert.ok(back);
  assert.equal(walk.isWalkable(back, home), true);
  assert.ok(Math.hypot(back.x, back.z) <= walk.HOME_PAD.radius - walk.PLAYER_RADIUS + 1e-6);
  assert.ok(Math.hypot(back.x - walk.WALK_START.x, back.z - walk.WALK_START.z) > 8);
}

// A spot just beside the lane should use the nearby ring, not the far disk hit.
{
  const { world } = worldFor(["music"], 1);
  const ray = localOf({ x: 1, z: 0 });
  const span = Math.hypot(ray.x, ray.z);
  const ux = ray.x / span;
  const uz = ray.z / span;
  const beside = { x: ux * 40 + -uz * 1.5, z: uz * 40 + ux * 1.5 };
  const rescued = walk.nearestWalkable(beside, world);
  assert.ok(rescued);
  const distance = Math.hypot(rescued.x - beside.x, rescued.z - beside.z);
  assert.ok(Math.abs(distance - 1.05) < 0.08, "beside-lane rescue was " + distance);
  assert.equal(walk.isWalkable(rescued, world), true);
}

// Every walkable cell on a plot stays connected to the lane. No sealed pockets.
{
  const step = 0.35;
  for (const level of [1, 3, 6, 10]) {
    const { layout, world } = worldFor(["music"], level);
    const pad = layout.pads[0];
    const lane = layout.bridges[0];
    const limit = pad.radius - walk.PLAYER_RADIUS;
    const cells = [];
    for (let ix = -limit; ix <= limit + 1e-6; ix += step) {
      for (let iz = -limit; iz <= limit + 1e-6; iz += step) {
        if (ix * ix + iz * iz > limit * limit) continue;
        const point = { x: pad.x + ix, z: pad.z + iz };
        if (walk.isWalkable(point, world)) cells.push(point);
      }
    }
    const key = (point) => Math.round(point.x / step) + ":" + Math.round(point.z / step);
    const seen = new Set();
    const queue = [];
    for (const cell of cells) {
      if (walk.distanceToSegment(cell, lane.from, lane.to) > lane.halfWidth - walk.PLAYER_RADIUS + 0.05) {
        continue;
      }
      seen.add(key(cell));
      queue.push(cell);
    }
    assert.ok(queue.length > 0, "lane does not meet the pad at level " + level);
    const neighbors = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (let index = 0; index < queue.length; index += 1) {
      const current = queue[index];
      for (const [dx, dz] of neighbors) {
        const next = { x: current.x + dx * step, z: current.z + dz * step };
        const id = key(next);
        if (seen.has(id)) continue;
        if (Math.hypot(next.x - pad.x, next.z - pad.z) > limit + 0.05) continue;
        if (!walk.isWalkable(next, world)) continue;
        seen.add(id);
        queue.push(next);
      }
    }
    const sealed = cells.filter((cell) => !seen.has(key(cell)));
    assert.equal(sealed.length, 0, "sealed pockets at level " + level + ": " + sealed.length);
  }
}

// Trees, houses, and the resident on a shore pad are solid.
{
  const { layout, world } = worldFor(["music"], 10);
  assert.ok(layout.blockers.length >= 4);
  for (const blocker of layout.blockers) {
    assert.equal(walk.isWalkable(blocker, world), false, blocker.id);
  }
  const pad = layout.pads[0];
  let open = false;
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2;
    if (walk.isWalkable({
      x: pad.x + Math.cos(angle) * 1.05,
      z: pad.z + Math.sin(angle) * 1.05,
    }, world)) open = true;
  }
  assert.equal(open, true, "pad still has a path around the buildings");
}

// Rim beside the mouth used to freeze: 30° samples missed the lane at yaw -0.08.
{
  const { world } = worldFor(["music"], 1);
  let pose = { x: 28.65, z: -0.52, yaw: -1.07 };
  assert.equal(walk.isWalkable(pose, world), true);
  let traveled = 0;
  for (let step = 0; step < 400; step += 1) {
    const beforeX = pose.x;
    const beforeZ = pose.z;
    const moved = walk.applyStick(pose, { x: 0, y: 1 }, 0.05, world);
    pose = moved.pose;
    assert.equal(walk.isWalkable(pose, world), true);
    const hop = Math.hypot(pose.x - beforeX, pose.z - beforeZ);
    assert.ok(hop <= walk.WALK_SPEED * 0.05 + 0.02, "rim step jumped");
    traveled += hop;
  }
  assert.ok(traveled > 2, "walker froze on the rim, moved " + traveled);
}

// Steered approaches from both sides of the mouth stay on the ground and enter the lane.
{
  const { world } = worldFor(["music", "art", "writing"], 1);
  const ray = localOf({ x: 1, z: 0 });
  const span = Math.hypot(ray.x, ray.z);
  const dir = { x: ray.x / span, z: ray.z / span };
  const side = { x: -dir.z, z: dir.x };
  const lane = world.bridges[0];
  let attempts = 0;
  let entered = 0;
  let required = 0;
  let requiredEntered = 0;
  let offGround = 0;
  let jumps = 0;
  for (let offset = 0.9; offset <= 1.8 + 1e-6; offset += 0.15) {
    for (const sign of [-1, 1]) {
      for (const bias of [-0.55, -0.25, 0, 0.3, 0.55]) {
        const radius = 27.8;
        const start = {
          x: dir.x * radius + side.x * offset * sign,
          z: dir.z * radius + side.z * offset * sign,
        };
        if (!walk.isWalkable(start, world)) continue;
        attempts += 1;
        const mustEnter = Math.abs(bias) <= 0.3;
        if (mustEnter) required += 1;
        let pose = {
          x: start.x,
          z: start.z,
          yaw: Math.atan2(-dir.x, -dir.z) + bias,
        };
        let sawLane = false;
        for (let step = 0; step < 180; step += 1) {
          const beforeX = pose.x;
          const beforeZ = pose.z;
          const goal = {
            x: dir.x * (Math.hypot(pose.x, pose.z) + 6),
            z: dir.z * (Math.hypot(pose.x, pose.z) + 6),
          };
          pose = walk.applyStick(
            { x: beforeX, z: beforeZ, yaw: walk.yawToward(pose, goal) + bias * 0.15 },
            { x: 0, y: 1 },
            0.05,
            world
          ).pose;
          if (!walk.isWalkable(pose, world)) offGround += 1;
          const hop = Math.hypot(pose.x - beforeX, pose.z - beforeZ);
          if (hop > walk.WALK_SPEED * 0.05 + 0.02) jumps += 1;
          if (walk.distanceToSegment(pose, lane.from, lane.to) <= lane.halfWidth - walk.PLAYER_RADIUS) {
            if (Math.hypot(pose.x, pose.z) > 30) sawLane = true;
          }
        }
        if (sawLane) {
          entered += 1;
          if (mustEnter) requiredEntered += 1;
        }
      }
    }
  }
  assert.ok(attempts >= 40, "too few approach samples " + attempts);
  assert.equal(offGround, 0);
  assert.equal(jumps, 0);
  assert.equal(requiredEntered, required, "missed the lane on " + (required - requiredEntered) + " of " + required);
  assert.ok(entered / attempts >= 0.85, "only " + entered + " of " + attempts + " approaches entered");
}

// The yawed disk and cone must miss the deck box, and a bare island stays shore-clear.
{
  const THREE = require("three");
  const clearance = load(path.join(root, "app/_lib/shoreClearance.ts"));
  const scene3 = new THREE.Scene();
  const island = new THREE.Group();
  island.name = clearance.ISLAND_BASE_NAME;
  island.rotation.y = bridges.ISLAND_GROUP_YAW;
  const disk = new THREE.Mesh(new THREE.CylinderGeometry(30, 29.3, 1.08));
  disk.position.set(0, 0.15, 0);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(29.3, 17.8));
  cone.position.set(0, -8.25, 0);
  cone.rotation.x = Math.PI;
  island.add(disk, cone);
  scene3.add(island);
  const shore = new THREE.Group();
  scene3.add(shore);
  scene3.updateMatrixWorld(true);
  for (const mesh of [disk, cone]) {
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
    assert.equal(clearance.hitsShoreParcel(box), false, mesh.geometry.type + " hits the deck");
  }
  assert.equal(clearance.sceneBlocksShore(scene3, shore), false, "default island blocked the shore");
  const decoration = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2));
  decoration.position.set(50, 0.8, 0);
  scene3.add(decoration);
  scene3.updateMatrixWorld(true);
  assert.equal(clearance.sceneBlocksShore(scene3, shore), true, "deck decoration was ignored");
  scene3.remove(decoration);
  island.add(decoration);
  scene3.updateMatrixWorld(true);
  assert.equal(clearance.sceneBlocksShore(scene3, shore), false, "base mesh counted as a decoration");
}

console.log("island bridge tests passed");
