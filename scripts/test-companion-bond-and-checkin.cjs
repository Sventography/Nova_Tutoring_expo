'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

function load(file) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, require() { throw Error('unexpected import in ' + file); } }, { filename: file });
  return exports;
}

const bond = load('app/_lib/companionBond.ts');
const checkin = load('app/_lib/companionDailyCheckIn.ts');
const habitat = load('app/_lib/habitatVisit.ts');
const cosmetics = load('app/_lib/companionCosmetics.ts');

assert.equal(Object.keys(bond.BOND_ACTIONS).length, 11);
assert.equal(bond.bondActionFor('companion:nova_bunny', 4), null);
assert.equal(bond.bondActionFor('companion:nova_bunny', 5).id, 'similar_question');
assert.equal(bond.bondActionFor('companion:sleepy_moon', 3).id, 'riddle_reminder');
assert.equal(bond.bondActionFor('companion:star_throw', 4).id, 'pin_card');
assert.equal(bond.shortenAnswer('First sentence. Second sentence. Third stays out.'), 'First sentence. Second sentence.');
assert.equal(bond.BOND_ACTIONS['companion:coins_rain'].detail.includes('does not add'), true);

assert.equal(checkin.buildDailyCheckIn({ friendshipLevel: 2, riddlesRemaining: 2, questsRemaining: 1, expeditionOpen: true, hintTokens: 1 }), null);
const line = checkin.buildDailyCheckIn({ friendshipLevel: 5, riddlesRemaining: 2, questsRemaining: 1, expeditionOpen: true, hintTokens: 1 });
assert.match(line, /2 riddles left/);
assert.match(line, /1 Daily Quest left/);
assert.match(line, /expedition is waiting/);
assert.match(line, /will not reveal an answer/);
assert.equal(checkin.riddlesRemainingFromCount(2), 0);

assert.equal(habitat.habitatComment({ islandLevel: 9, residentTitle: 'Nova Bunny' }), null);
assert.match(habitat.habitatComment({ islandLevel: 10, residentTitle: 'Nova Bunny', milestoneTitle: 'Companion Habitat', districtName: 'Pattern Plaza' }), /Pattern Plaza/);
assert.equal(habitat.HABITAT_WALKS.map((walk) => walk.href).join("|"), "/(tabs)/flashcards|/expeditions|/daily-quests");

assert.equal(cosmetics.COMPANION_COSMETICS.map((item) => item.coinPrice).join(","), "250,250,400");
assert.equal(fs.existsSync(path.join(__dirname, '../app/shop/companions.ts')), false, 'the unused companion price list stays retired');
const shop = fs.readFileSync(path.join(__dirname, '../app/(tabs)/shop.tsx'), 'utf8');
assert.equal(shop.includes('COMPANIONS_SHOP'), false);
assert.ok(shop.includes('CompanionShopExtras'));
console.log('PASS bond actions, daily check-in, habitat, cosmetics, and retired catalog');
