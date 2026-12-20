// Movement and collision for island walking. Run: node scripts/test-island-walk.cjs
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
const bounds = load(path.join(root, "app/_lib/islandBuilderBounds.ts"));

assert.equal(walk.stickResponse(Number.NaN), 0);
assert.equal(walk.stickResponse(-walk.STICK_DEADZONE), 0);
assert.equal(walk.stickResponse(walk.STICK_DEADZONE), 0);
assert.ok(walk.stickResponse(walk.STICK_DEADZONE + 0.001) < 0.001);
assert.ok(walk.stickResponse(0.5) < 0.3);
assert.equal(walk.stickResponse(1), 1);
assert.equal(walk.stickResponse(-2), -1);
for (let n = 1; n <= 100; n++) {
  const response = walk.stickResponse(n / 100);
  assert.ok(response >= walk.stickResponse((n - 1) / 100));
  assert.ok(response === -walk.stickResponse(-n / 100));
}

const home = walk.makeWalkWorld();
assert.equal(home.pads.length, 1);
assert.equal(home.pads[0].id, "home");
assert.equal(home.pads[0].radius, bounds.NOVA_MAIN_BUILD_RADIUS);
assert.deepEqual(home.bridges, []);
assert.ok(walk.isWalkable({ x: 0, z: 0 }, home));
assert.ok(walk.isWalkable(walk.WALK_START, home));
assert.equal(walk.isWalkable({ x: 40, z: 0 }, home), false);
assert.equal(walk.isWalkable({ x: Number.NaN, z: 0 }, home), false);

const library = walk.makeWalkWorld([
  { id: "nova_library", x: 0.2, z: -1.5, radius: walk.LANDMARK_FOOTPRINTS.nova_library },
]);
const blockedReach = walk.LANDMARK_FOOTPRINTS.nova_library + walk.PLAYER_RADIUS;
assert.equal(walk.isWalkable({ x: 0.2, z: -1.5 }, library), false);
assert.equal(
  walk.isWalkable({ x: 0.2, z: -1.5 + blockedReach - 0.05 }, library),
  false
);
assert.ok(walk.isWalkable({ x: 0.2, z: -1.5 + blockedReach + 0.08 }, library));

let pose = { x: 0.2, z: -1.5 + blockedReach + 0.2, yaw: 0 };
for (let step = 0; step < 40; step += 1) {
  const moved = walk.applyStick(pose, { x: 0, y: 1 }, 0.05, library);
  pose = moved.pose;
  assert.ok(walk.isWalkable(pose, library), "walker entered the library");
  assert.equal(moved.moving, true);
}
assert.ok(pose.z > -1.5 + blockedReach - 0.02);
assert.ok(Math.abs(pose.x - 0.2) < 0.05);

// A diagonal into the library slides along the free axis instead of sticking.
const slideStart = { x: 2.4, z: -1.5 + blockedReach + 0.15, yaw: walk.yawToward({ x: 2.4, z: 0.2 }, { x: 0.2, z: -1.5 }) };
let slid = slideStart;
let slidSomewhere = false;
for (let step = 0; step < 50; step += 1) {
  const beforeX = slid.x;
  const beforeZ = slid.z;
  const moved = walk.applyStick(slid, { x: 0, y: 1 }, 0.05, library);
  slid = moved.pose;
  assert.ok(walk.isWalkable(slid, library));
  if (Math.hypot(slid.x - beforeX, slid.z - beforeZ) > 0.01) slidSomewhere = true;
}
assert.equal(slidSomewhere, true);
assert.ok(Math.hypot(slid.x - 0.2, slid.z + 1.5) >= blockedReach - 0.02);

const pads = [
  { id: "home", x: 0, z: 0, radius: 4 },
  { id: "east", x: 14, z: 0, radius: 3 },
];
const bridges = [{ id: "east-bridge", from: { x: 4, z: 0 }, to: { x: 14, z: 0 }, halfWidth: 1.2 }];
const linked = walk.makeWalkWorld([], [], bridges, pads);
assert.ok(walk.isWalkable({ x: 0, z: 0 }, linked));
assert.ok(walk.isWalkable({ x: 8, z: 0 }, linked));
assert.ok(walk.isWalkable({ x: 14, z: 0 }, linked));
assert.equal(walk.isWalkable({ x: 8, z: 2 }, linked), false);
const unlinked = walk.makeWalkWorld([], [], [], pads);
assert.equal(walk.hasGround({ x: 8, z: 0 }, unlinked), false);

let crossing = { x: 3.2, z: 0, yaw: -Math.PI / 2 };
for (let step = 0; step < 80; step += 1) {
  crossing = walk.applyStick(crossing, { x: 0, y: 1 }, 0.05, linked).pose;
  assert.ok(walk.isWalkable(crossing, linked));
}
assert.ok(crossing.x > 10, "walker should cross the bridge toward the east pad");

const solid = {
  id: "castle_reach_connector",
  from: { x: -9.05, z: -0.88 },
  to: { x: -5.05, z: -0.72 },
  radius: 0.72,
};
const withConnector = walk.makeWalkWorld([], [solid]);
const connectorMid = { x: -7.05, z: -0.8 };
assert.ok(walk.hasGround(connectorMid, withConnector));
assert.equal(walk.isWalkable(connectorMid, withConnector), false);
assert.ok(walk.isWalkable({ x: -7.05, z: 1.4 }, withConnector));

const present = walk.obstaclesForLandmarks([
  { id: "nova_library", x: 0.2, z: -1.5, scale: 1 },
  { id: "castle_reach", x: -9.15, z: -0.95, scale: 1 },
  { id: "not_a_landmark", x: 1, z: 1 },
]);
assert.equal(present.blockers.length, 2);
assert.ok(present.solids.some((item) => item.id === "castle_reach_connector"));
assert.equal(
  walk.obstaclesForLandmarks([{ id: "nova_library", x: 0.2, z: -1.5 }]).solids.length,
  0
);
assert.equal(
  walk.obstaclesForLandmarks([{ id: "castle_reach", x: Number.NaN, z: 0 }]).blockers.length,
  0
);

const startPose = {
  x: walk.WALK_START.x,
  z: walk.WALK_START.z,
  yaw: walk.yawToward(walk.WALK_START, { x: 0, z: 0 }),
};
const parked = walk.applyStick(startPose, { x: 0.1, y: -0.1 }, 0.05, home);
assert.equal(parked.moving, false);
assert.equal(parked.pose.x, startPose.x);
assert.equal(parked.pose.z, startPose.z);
assert.equal(parked.pose.yaw, startPose.yaw);
const parkedX = parked.pose.x;
const parkedZ = parked.pose.z;
const parkedYaw = parked.pose.yaw;
const turned = walk.applyStick({ x: parkedX, z: parkedZ, yaw: parkedYaw }, { x: 1, y: 0 }, 0.05, home);
assert.equal(turned.moving, true);
assert.ok(Math.abs(turned.pose.x - parkedX) < 1e-9);
assert.ok(Math.abs(turned.pose.z - parkedZ) < 1e-9);
assert.ok(turned.pose.yaw < parkedYaw);

const forward = walk.forwardFromYaw(0);
assert.ok(Math.abs(forward.x) < 1e-9);
assert.ok(Math.abs(forward.z + 1) < 1e-9);
const stepped = walk.applyStick({ x: 1, z: 4, yaw: 0 }, { x: 0, y: 1 }, 0.05, home);
assert.ok(stepped.pose.z < 4);
assert.ok(Math.abs(stepped.pose.x - 1) < 1e-6);

const ignored = walk.applyStick(walk.WALK_START, { x: Number.NaN, y: Number.POSITIVE_INFINITY }, -4, home);
assert.equal(ignored.moving, false);
assert.equal(ignored.pose.x, walk.WALK_START.x);

const rescued = walk.nearestWalkable({ x: 0.2, z: -1.5 }, library);
assert.ok(rescued);
assert.ok(walk.isWalkable(rescued, library));
const escaped = walk.applyStick({ x: 0.2, z: -1.5, yaw: 0 }, { x: 0, y: 0 }, 0.05, library);
assert.ok(walk.isWalkable(escaped.pose, library));

const rim = { x: bounds.NOVA_MAIN_BUILD_RADIUS - walk.PLAYER_RADIUS - 0.05, z: 0, yaw: -Math.PI / 2 };
let edged = rim;
for (let step = 0; step < 30; step += 1) {
  edged = walk.applyStick(edged, { x: 0, y: 1 }, 0.05, home).pose;
  assert.ok(walk.isWalkable(edged, home));
}
assert.ok(Math.hypot(edged.x, edged.z) <= bounds.NOVA_MAIN_BUILD_RADIUS - walk.PLAYER_RADIUS + 1e-6);

const station = walk.DAILY_QUEST_STATION_BLOCKER;
assert.equal(station.radius, 1 * walk.DAILY_QUEST_STATION_SCALE);
assert.ok(Math.abs(station.radius - 1.42) < 1e-9);
assert.equal(station.x, 4.15);
assert.equal(station.z, 0.55);
const questWorld = walk.makeWalkWorld([station]);
assert.equal(walk.isWalkable({ x: station.x, z: station.z }, questWorld), false);
const questEdge = station.radius + walk.PLAYER_RADIUS;
assert.equal(
  walk.isWalkable({ x: station.x, z: station.z + questEdge - 0.05 }, questWorld),
  false
);
assert.ok(
  walk.isWalkable({ x: station.x, z: station.z + questEdge + 0.15 }, questWorld)
);
let towardQuest = {
  x: station.x,
  z: station.z + questEdge + 0.4,
  yaw: 0,
};
for (let step = 0; step < 30; step += 1) {
  const moved = walk.applyStick(towardQuest, { x: 0, y: 1 }, 0.05, questWorld);
  towardQuest = moved.pose;
  assert.ok(walk.isWalkable(towardQuest, questWorld), "walker entered the quest station");
}
assert.ok(towardQuest.z > station.z + questEdge - 0.02);

function walkedDistance(frameSeconds, frames) {
  let pose = { x: 0, z: 8, yaw: 0 };
  for (let step = 0; step < frames; step += 1) {
    pose = walk.applyStick(pose, { x: 0, y: 1 }, frameSeconds, home).pose;
  }
  return Math.abs(pose.z - 8);
}
const fineDistance = walkedDistance(0.05, 8);
const slowDistance = walkedDistance(0.2, 2);
assert.ok(Math.abs(fineDistance - slowDistance) < 0.02);
assert.ok(slowDistance > walk.WALK_SPEED * 0.35);
const oneSlowFrame = walkedDistance(0.2, 1);
const oneFineFrame = walkedDistance(0.05, 1);
assert.ok(oneSlowFrame > oneFineFrame * 3);
const turnedSlow = walk.applyStick({ x: 0, z: 8, yaw: 1 }, { x: 1, y: 0 }, 0.2, home);
assert.ok(Math.abs(turnedSlow.pose.yaw - (1 - walk.TURN_SPEED * 0.2)) < 1e-6);

assert.equal(walk.walkPaintIntervalMs("android"), 1000 / 45);
assert.equal(walk.walkPaintIntervalMs("ios"), 1000 / 30);
assert.ok(walk.walkPaintIntervalMs("ios") >= 1000 / 45);
assert.ok(walk.walkPaintIntervalMs("ios") <= 1000 / 30);
assert.equal(walk.walkPaintIntervalMs("web"), 0);

const idleGap = 3;
const openStart = { x: 0, z: 8, yaw: 0 };
const rawGap = walk.applyStick(openStart, { x: 0, y: 1 }, idleGap, home);
const rawGapDistance = Math.abs(rawGap.pose.z - openStart.z);
assert.ok(rawGapDistance > walk.WALK_SPEED * 2.5);
const afterIdle = walk.walkFrameDelta(idleGap, true);
assert.ok(afterIdle <= walk.MAX_FRAME_SECONDS);
const idleStep = walk.applyStick(openStart, { x: 0, y: 1 }, afterIdle, home);
const idleDistance = Math.abs(idleStep.pose.z - openStart.z);
assert.ok(idleDistance < walk.WALK_SPEED * 0.06);
assert.ok(idleDistance < rawGapDistance / 10);
assert.equal(walk.walkFrameDelta(0.1, false), 0.1);
assert.equal(walk.walkFrameDelta(idleGap, false), 0.25);
assert.equal(walk.walkFrameDelta(Number.NaN, true), 0);

const coveredStart = walk.makeWalkWorld([
  { id: "cover-start", x: walk.WALK_START.x, z: walk.WALK_START.z, radius: 12 },
]);
assert.equal(walk.isWalkable(walk.WALK_START, coveredStart), false);
const relocated = walk.applyStick(
  { x: walk.WALK_START.x, z: walk.WALK_START.z, yaw: 0 },
  { x: 0, y: 0 },
  0.05,
  coveredStart
);
assert.ok(walk.isWalkable(relocated.pose, coveredStart));
assert.ok(
  Math.hypot(relocated.pose.x - walk.WALK_START.x, relocated.pose.z - walk.WALK_START.z) > 1
);

const sealed = walk.makeWalkWorld([{ id: "seal", x: 0, z: 0, radius: 80 }]);
assert.equal(walk.freeWalkSpot(sealed), null);
const repeatStart = Date.now();
for (let step = 0; step < 40; step += 1) {
  assert.equal(walk.freeWalkSpot(sealed), null);
  const stuck = walk.applyStick({ x: 0, z: 0, yaw: 0 }, { x: 0, y: 1 }, 0.05, sealed);
  assert.equal(stuck.moving, false);
  assert.equal(stuck.pose.x, 0);
  assert.equal(stuck.pose.z, 0);
}
const repeatMs = Date.now() - repeatStart;
assert.ok(repeatMs < 80, "cached empty-world search took " + repeatMs + " ms");
const reopened = walk.makeWalkWorld();
const reopenedSpot = walk.freeWalkSpot(reopened);
assert.ok(reopenedSpot);
assert.ok(walk.isWalkable(reopenedSpot, reopened));

const eye = walk.eyePose({ x: 1, z: 2, yaw: 0 });
assert.ok(Math.abs(eye.y - (walk.WALK_GROUND_Y + walk.EYE_HEIGHT)) < 1e-9);
assert.ok(eye.lookZ < eye.z);
assert.ok(eye.lookY < eye.y);
const above = walk.orbitCameraPosition({ x: 0, y: 0.45, z: 0 }, 0, 0, 10);
assert.ok(Math.abs(above.x) < 1e-9);
assert.ok(Math.abs(above.z) < 1e-9);
assert.ok(Math.abs(above.y - 10.45) < 1e-9);
assert.equal(walk.smoothstep(0), 0);
assert.equal(walk.smoothstep(1), 1);
assert.ok(walk.smoothstep(0.5) > 0.45 && walk.smoothstep(0.5) < 0.55);
assert.equal(walk.smoothstep(Number.NaN), 0);

assert.equal(walk.frameActivity({ ownsCamera: false, mode: "walk", moving: true }), "ambient");
assert.equal(walk.frameActivity({ ownsCamera: true, mode: "off", moving: true }), "ambient");
assert.equal(walk.frameActivity({ ownsCamera: true, mode: "walk", moving: true }), "walk");
assert.equal(walk.frameActivity({ ownsCamera: true, mode: "enter", moving: false }), "walk");
assert.equal(walk.frameActivity({ ownsCamera: true, mode: "exit", moving: false }), "walk");
assert.equal(walk.frameActivity({ ownsCamera: true, mode: "walk", moving: false }), "idle");

assert.equal(walk.isIslandWalkFpsEnabled(false, "1"), false);
assert.equal(walk.isIslandWalkFpsEnabled(false, "true"), false);
assert.equal(walk.isIslandWalkFpsEnabled(true, undefined), false);
assert.equal(walk.isIslandWalkFpsEnabled(true, ""), false);
assert.equal(walk.isIslandWalkFpsEnabled(true, "0"), false);
assert.equal(walk.isIslandWalkFpsEnabled(true, "1"), true);
assert.equal(walk.isIslandWalkFpsEnabled(true, " YES "), true);

const control = walk.createIslandWalkControl();
assert.equal(control.mode, "off");
assert.equal(control.activity, "ambient");
assert.equal(control.ownsCamera, false);
control.stickX = 0.4;
control.claimed = true;
walk.clearWalkStick(control);
assert.equal(control.stickX, 0);
assert.equal(control.claimed, false);

const facing = walk.forwardFromYaw(walk.yawToward(walk.WALK_START, { x: 0, z: 0 }));
const toward = { x: -walk.WALK_START.x, z: -walk.WALK_START.z };
const towardLength = Math.hypot(toward.x, toward.z);
const alignment = (facing.x * toward.x + facing.z * toward.z) / towardLength;
assert.ok(alignment > 0.99);

console.log("island walk tests passed");
