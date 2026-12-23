"use strict";
// Exercise the actual hook, payload and checkpoint code without accounts or HTTP.
// The optional --payloads mode streams synthetic requests to the Flask test.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const ts = require("typescript");
const vm = require("node:vm");
const { webcrypto, randomUUID } = require("node:crypto");
function load(path, imports = {}, globals = {}) {
  const code = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const api = {};
  vm.runInNewContext(code, { exports: api, require(name) {
    assert(Object.hasOwn(imports, name), "Unexpected import " + name);
    return imports[name];
  }, Error, JSON, TypeError, SyntaxError, Uint8Array, setTimeout, clearTimeout, AbortController, ...globals });
  return api;
}
const crypto = { getRandomValues: bytes => webcrypto.getRandomValues(bytes) };
const quiz = load("features/quiz/verifiedQuiz.ts", {}, { crypto });
const owner = randomUUID();
const checkpoint = "@nova/verified-quiz/v1/" + owner;
const store = new Map();
const disk = {
  getItem: async key => store.get(key) ?? null,
  setItem: async (key, value) => { store.set(key, value); },
  removeItem: async key => { store.delete(key); },
};
const headers = { "Content-Type": "application/json", Authorization: "Bearer fixture" };
const calls = [];
const attempt = randomUUID();
const q = { status: "question", topic_id: "math", attempt_id: attempt, question_id: randomUUID(),
  step: 1, total: 20, correct_count: 0, prompt: "Quiz", choices: ["a", "b", "c", "d"] };
const imports = {
  react: { useEffect: fn => fn(), useRef: current => ({current}) },
  "react-native-get-random-values": {},
  "@react-native-async-storage/async-storage": { default: disk },
  "react-native-url-polyfill": { URL },
  "../../features/quiz/verifiedQuiz": quiz,
  "../../features/storage/withStorageLock": { withStorageLock: (key, fn) => fn() },
  "../context/UserContext": { useUser: () => ({session: {user: {id: owner}, access_token: "fixture"}}) },
};
const payloads = [];
const runtime = {
  crypto, process: { env: { EXPO_PUBLIC_BACKEND_URL: "https://quiz.example.invalid" } },
  fetch: async (url, options) => {
    const payload = JSON.parse(options.body);
    assert.equal(url, "https://quiz.example.invalid/api/wallet/quiz/start");
    assert.equal(options.method, "POST");
    assert.deepEqual({...options.headers}, headers);
    assert.deepEqual(Object.keys(payload).sort(), ["request_id", "topic_id"]);
    assert.match(payload.request_id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    assert.equal(payload.request_id, JSON.parse(store.get(checkpoint)).request);
    payloads.push(payload);
    return { ok: true, json: async () => ({...q, topic_id: payload.topic_id}) };
  },
};
const { useVerifiedQuizSession } = load("app/hooks/useVerifiedQuizSession.ts", imports, runtime);
const complete = { status: "complete", total: 20, correct_count: 20, attempt_id: attempt };
async function run() {
  for (const topic of require("../app/_lib/topics-data.json").topics) {
    store.clear();
    await useVerifiedQuizSession(owner).resume(topic.id);
    assert.equal(payloads.at(-1).topic_id, topic.id);
  }
  assert.equal(payloads.length, new Set(payloads.map(body => body.request_id)).size);
  if (process.argv.includes("--payloads")) return console.log(JSON.stringify(payloads));
  const fixed = randomUUID();
  assert.equal(quiz.newQuizRequestId({randomUUID: () => fixed}), fixed);
  for (const bad of [() => {throw Error("unsupported");}, () => "not a UUID"]) {
    assert.match(quiz.newQuizRequestId({...crypto, randomUUID: bad}), /^.{14}4.{3}-[89ab]/);
  }
  for (const source of [{}, { getRandomValues: () => {} }]) assert.throws(() => quiz.newQuizRequestId(source), /quiz ID/);

  let reply = q;
  const request = async (path, body) => { calls.push([path, JSON.parse(JSON.stringify(body))]); return reply; };
  const make = (newId = randomUUID) => quiz.createVerifiedQuiz({owner, store: disk, current: () => true, request, newId});
  store.clear();
  await assert.rejects(make(() => "invalid").resume("math"), /valid quiz ID/);
  await assert.rejects(make().resume("math!"), /topic list/);
  assert.equal(calls.length, 0);
  assert.equal(store.size, 0);
  await make().resume("math");
  reply = { status:"answered", correct:true, coins_awarded:5, balance:15, next:{...q, attempt_id:randomUUID()} };
  await assert.rejects(make().answer(q, 1), /another quiz/);
  await assert.rejects(make().restart(), /waiting for confirmation/);
  const saved = JSON.parse(store.get(checkpoint));
  saved.pending.unrelated = "ignore";
  store.set(checkpoint, JSON.stringify(saved));
  reply = {status:"stale"};
  await assert.rejects(make().resume("math"), /question has changed/);
  assert.deepEqual(calls.at(-1), ["answer", {attempt_id:attempt,question_id:q.question_id,choice:1}]);
  reply = q;
  await make().resume("math");
  assert.equal(calls.at(-1)[0], "current");
  reply = {status:"expired"};
  await assert.rejects(make().answer(q, 2), /session has ended/);
  assert(!store.has(checkpoint));
  reply = complete;
  await make().resume("math");
  store.set("@nova/verified-quiz-complete/v1/" + owner + "/" + attempt, "1");
  reply = {...q, topic_id:"science", attempt_id:randomUUID()};
  const switched = await make().resume("science");
  assert.equal(switched.topic, "science");
  assert.equal(calls.at(-1)[0], "start");
  const partial = { status:"answered", coins_awarded:2, debt_paid:3, balance:6, correct:true, next:q };
  assert.equal(quiz.parseAnswer(partial).coins_awarded, 2);
  for (const bad of [{debt_paid:4}, {balance:1}, {perfect_bonus:1},
      {perfect_bonus:50,perfect_debt_paid:1,next:complete,balance:80},
      {status:"duplicate",perfect_bonus:1,coins_awarded:0,debt_paid:0,next:complete}]) {
    assert.throws(() => quiz.parseAnswer({...partial, ...bad}), /reward/);
  }
  console.log("PASS " + payloads.length + " topic requests, secure UUID fallback, checkpoint recovery, account-bound receipts and partial reward guards");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
