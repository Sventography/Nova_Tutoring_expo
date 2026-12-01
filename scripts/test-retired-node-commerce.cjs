'use strict';
const assert = require('node:assert/strict');
const { createServer } = require('node:net');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout } = require('node:timers/promises');

const entrypoints = [
  ['server.js', [['GET', '/checkout/start'], ['POST', '/api/order'], ['GET', '/api/debug-env']]],
  ['server/index.cjs', [['GET', '/checkout'], ['POST', '/checkout/start']]],
  ['server/index.js', [['POST', '/create-checkout-session']]],
  ['server/server/index.js', [['POST', '/create-checkout-session']]],
  ['server/server/server/index.js', [['POST', '/create-checkout-session']]],
  ['server/server.js', [['POST', '/api/order']]],
  ['server/server/server.js', [['POST', '/api/order']]],
  ['nova-order-server/server.js', [['POST', '/api/order']]],
];

function request(origin, path, method = 'GET', body) {
  return new Promise((resolve, reject) => {
    const req = http.request(origin + path, {
      method, headers: body ? {'Content-Type':'application/json'} : {},
      timeout: 1000,
    }, response => {
      response.setEncoding('utf8');
      let data = '';
      response.on('data', chunk => { data += chunk; });
      response.on('end', () => resolve({status: response.statusCode, data}));
      response.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Local service timeout')));
    req.on('error', reject);
    req.end(body);
  });
}

async function check(entrypoint, paths) {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  const server = spawn(process.execPath, [entrypoint], {
    env: {PATH: process.env.PATH, PORT: String(port), DOTENV_CONFIG_QUIET: 'true'},
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const closed = once(server, 'close');
  let errors = '';
  server.stderr.setEncoding('utf8').on('data', value => { errors += value; });
  try {
    const origin = 'http://127.0.0.1:' + port;
    let health;
    for (let attempt = 0; attempt < 50 && server.exitCode === null; attempt++) {
      health = await request(origin, '/api/health').catch(() => null);
      if (health?.status === 200) break;
      await setTimeout(50);
    }
    assert.equal(health?.status, 200, entrypoint + ' ' + errors);
    for (const [method, path] of paths) {
      // A retired route responds before trying to parse a checkout body.
      const response = await request(origin, path, method, method === 'POST' ? '{' : undefined);
      assert.equal(response.status, 410, entrypoint + ' ' + path);
      assert.equal(JSON.parse(response.data).ok, false);
    }
  } finally {
    server.kill();
    await closed;
  }
}

(async () => {
  for (const [entrypoint, paths] of entrypoints) await check(entrypoint, paths);
  console.log('PASS eight legacy Node checkout and intake services return 410 before body parsing');
})().catch(error => { console.error(error); process.exitCode = 1; });
