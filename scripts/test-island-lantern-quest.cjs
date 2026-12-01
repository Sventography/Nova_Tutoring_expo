const { test } = require("node:test");
const assert = require("node:assert/strict");
const { lanternProgressKey, mixLanternLight } = require("../app/_lib/islandLanternQuest.ts");

test("only the cyan pair opens the trail, in either order", () => {
  for (const a of ["red", "green", "blue"]) {
    for (const b of ["red", "green", "blue"]) {
      const mixed = mixLanternLight(a, b);
      assert.deepEqual(mixed, mixLanternLight(b, a));
      assert.equal(mixed.opensTrail, [a, b].sort().join("+") === "blue+green");
      assert.equal(mixed.name, a === b ? a : [a, b].includes("red") ? ([a, b].includes("blue") ? "magenta" : "yellow") : "cyan");
    }
  }
});

test("local quest state is isolated by account and cannot collide with guest", () => {
  assert.equal(new Set([null, "guest", "user-1", "user-2"].map(lanternProgressKey)).size, 4);
});
