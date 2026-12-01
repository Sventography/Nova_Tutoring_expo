'use strict';
const assert = require('node:assert/strict');
const spawnAsync = require('@expo/spawn-async');
const spawn = require('cross-spawn');

async function run() {
  const args = ['-e', 'process.stdout.write("fixture")'];
  assert.equal((await spawnAsync(process.execPath, args)).stdout, 'fixture');
  assert.equal(spawn.sync(process.execPath, args, {encoding: 'utf8'}).stdout, 'fixture');
  assert.equal(spawn.spawn, spawn);
  console.log('PASS Expo native-export process launcher and legacy sync/named exports');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
