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
  confirmedDiscoveryStreak,
  discoveryDayKey,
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

assert.equal(advanceDiscoveryStreak(next.state, today).awarded, false, "device clock rollback");
assert.equal(discoveryDayKey("owner", new Date("2026-06-29T03:59:00Z")), "2026-06-28");
assert.equal(discoveryDayKey("owner", new Date("2026-12-01T04:59:00Z")), "2026-11-30");
assert.deepEqual(confirmedDiscoveryStreak([{streak_count: 1, last_local_date: today, awarded: false, coins_awarded: 0}]), first.state);
assert.throws(() => confirmedDiscoveryStreak([]), /confirmed/);

async function checkGuestWallet() {
  const source = fs.readFileSync(path.join(__dirname, "../app/_lib/guestWallet.ts"), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
  }});
  const wallet = {};
  new Function("exports", "require", compiled.outputText)(wallet, name => {
    assert.equal(name, "./discoveryEngagement");
    return mod.exports;
  });
  const {GUEST_COINS_KEY, GUEST_META_KEY, readGuestWallet, claimGuestDiscovery, writeGuestWallet} = wallet;
  const values = new Map([[GUEST_COINS_KEY, "37"]]);
  let failKey = GUEST_META_KEY;
  const device = {
    getItem: async key => values.get(key) ?? null,
    setItem: async (key, value) => {
      if (key === failKey) throw Error("Interrupted device write");
      values.set(key, value);
    },
  };
  const claim = () => claimGuestDiscovery(device, today, () => true);
  await assert.rejects(claim, /Interrupted/);
  assert.deepEqual(await readGuestWallet(device), { value: 37, discovery: null });
  failKey = GUEST_COINS_KEY;
  assert.equal((await claim()).value, 42);
  assert.equal(values.get(GUEST_COINS_KEY), "37", "stale compatibility mirror");
  assert.deepEqual(await readGuestWallet(device), { value: 42, discovery: first.state });
  failKey = null;
  assert.equal((await claim()).value, 42, "replay cannot duplicate the committed daily award");
  assert.equal(values.get(GUEST_COINS_KEY), "42", "retry repairs the old client's balance mirror");
  await writeGuestWallet(device, {...await readGuestWallet(device), value: 39});
  assert.equal((await claim()).value, 39, "ordinary wallet writes retain the reward receipt");
  await assert.rejects(claimGuestDiscovery(device, "2026-11-30", () => false), /session changed/);
  assert.equal((await readGuestWallet(device)).value, 39);
  // A day already credited in v1 becomes a wallet receipt without granting twice.
  values.delete(GUEST_META_KEY);
  values.set(mod.exports.discoveryStreakKey(null), JSON.stringify(first.state));
  assert.equal((await claim()).value, 39);
}
checkGuestWallet().then(() => console.log("PASS Discover streak, server receipts and atomic guest reward recovery."))
  .catch(error => { console.error(error); process.exitCode = 1; });
