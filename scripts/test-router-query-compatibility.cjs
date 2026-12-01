'use strict';
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const routerRequire = createRequire(require.resolve('expo-router/package.json'));
const query = routerRequire('query-string');
assert.equal(query.stringify({ topic: 'earth & space', prompt: '☀️' }),
  'prompt=%E2%98%80%EF%B8%8F&topic=earth%20%26%20space');
assert.equal(query.parse('topic=earth%20%26%20space').topic, 'earth & space');
assert.equal(query.parse('query=100%').query, '100%');
console.log('PASS Expo Router query encoding, decoding and incomplete escapes');
