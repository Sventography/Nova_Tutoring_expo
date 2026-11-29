// Run with node scripts/test-discovery-streak.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../app/_lib/discoveryEngagement.ts"), "utf8");
const { outputText, diagnostics } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  reportDiagnostics: true,
});
assert.equal(diagnostics.filter((item) => item.category === ts.DiagnosticCategory.Error).length, 0);
const mod = { exports: {} };
new Function("module", "exports", outputText)(mod, mod.exports);
const {
  DISCOVERY_STREAK_COINS,
  advanceDiscoveryStreak,
  emptyDiscoveryStreak,
  localDateKey,
  normalizeDiscoveryStreak,
  shiftLocalDate,
  surpriseDiscovery,
  visibleDiscoveryStreak,
} = mod.exports;

const today = "2026-11-29";
assert.equal(localDateKey(new Date(2026, 10, 29, 0, 30)), "2026-11-29");
assert.equal(localDateKey(new Date(2026, 0, 1, 0, 5)), "2026-01-01");
assert.equal(shiftLocalDate("2026-03-01", -1), "2026-02-28");
assert.equal(shiftLocalDate("2024-03-01", -1), "2024-02-29");
assert.equal(shiftLocalDate(today, -1), "2026-11-28");

const first = advanceDiscoveryStreak(emptyDiscoveryStreak(), today);
assert.equal(first.awarded, true);
assert.equal(first.changed, true);
assert.deepEqual(first.state, { count: 1, lastDate: today, coinsAwarded: DISCOVERY_STREAK_COINS });

const repeat = advanceDiscoveryStreak(first.state, today);
assert.equal(repeat.awarded, false);
assert.equal(repeat.changed, false);
assert.equal(repeat.state.count, 1);
assert.equal(repeat.state.coinsAwarded, DISCOVERY_STREAK_COINS);

const next = advanceDiscoveryStreak(first.state, "2026-11-30");
assert.equal(next.state.count, 2);
assert.equal(next.awarded, true);
assert.equal(next.state.coinsAwarded, DISCOVERY_STREAK_COINS);

const missed = advanceDiscoveryStreak(first.state, "2026-12-01");
assert.equal(missed.state.count, 1);
assert.equal(missed.state.lastDate, "2026-12-01");

assert.equal(visibleDiscoveryStreak(first.state, today), 1);
assert.equal(visibleDiscoveryStreak(first.state, "2026-11-30"), 1);
assert.equal(visibleDiscoveryStreak(first.state, "2026-12-01"), 0);
assert.equal(visibleDiscoveryStreak(emptyDiscoveryStreak(), today), 0);

assert.deepEqual(normalizeDiscoveryStreak({ count: 4.8, lastDate: "2026-11-29", coinsAwarded: 5 }), {
  count: 4,
  lastDate: "2026-11-29",
  coinsAwarded: 5,
});
assert.deepEqual(normalizeDiscoveryStreak({ count: -2, lastDate: "nope" }), emptyDiscoveryStreak());
assert.throws(() => advanceDiscoveryStreak(emptyDiscoveryStreak(), "11/29/2026"));

const catalog = [{ id: "a" }, { id: "b" }, { id: "c" }];
assert.equal(surpriseDiscovery(catalog, new Set(["a"]), () => 0).id, "b");
assert.equal(surpriseDiscovery(catalog, new Set(["a", "b"]), () => 0.99).id, "c");
assert.equal(surpriseDiscovery(catalog, new Set(["a", "b", "c"]), () => 0).id, "a");
assert.equal(surpriseDiscovery(catalog, new Set(["a", "b", "c"]), () => 1).id, "c");
assert.equal(surpriseDiscovery([], new Set(), () => 0), undefined);
assert.deepEqual(catalog.map((item) => item.id), ["a", "b", "c"]);

console.log("Discovery streak checks passed");
