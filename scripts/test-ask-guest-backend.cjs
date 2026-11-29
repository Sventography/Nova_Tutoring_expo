// Exercise the Ask screen's request functions with in-memory storage and no network.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const manifest = require("../app.json").expo;

function compile(file, expose = "") {
  const source = fs.readFileSync(path.join(root, file), "utf8") + "\n" + expose;
  const result = ts.transpileModule(source, {
    reportDiagnostics: true,
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  assert.deepEqual(result.diagnostics, []);
  return result.outputText;
}

const askConfig = compile("app/utils/ask.ts");
const askScreen = compile("app/(tabs)/ask.tsx", "export { fetchGuestAiUsageApi, callAskApi };");

function reply(status, body) {
  return { ok: status < 400, status, text: async () => JSON.stringify(body) };
}

async function check(env, expected) {
  const calls = [];
  const storage = new Map();
  const imports = {
    "react-native": { StyleSheet: { create: styles => styles } },
    "expo-constants": { expoConfig: manifest },
    "@react-native-async-storage/async-storage": {
      getItem: async key => storage.get(key) ?? null,
      setItem: async (key, value) => storage.set(key, value),
    },
  };
  let respond;
  let onTimeout;
  function load(source) {
    const context = {
      exports: {},
      process: { env },
      require: name => imports[name] ?? {},
      console: { log() {}, warn() {} },
      AbortController,
      setTimeout: callback => { onTimeout = callback; return 1; },
      clearTimeout: () => { onTimeout = undefined; },
      fetch: async (url, options) => {
        calls.push({ url, options });
        return respond(options);
      },
    };
    vm.runInNewContext(source, context);
    return context.exports;
  }
  imports["../utils/ask"] = load(askConfig);
  const api = load(askScreen);
  const quota = { ok: true, ai_plan_id: "guest", ai_question_limit: 2, ai_questions_remaining: 1 };
  for (const response of [
    reply(503, { error: "Unavailable" }),
    reply(200, {}),
    reply(200, { ...quota, ai_questions_remaining: null }),
    reply(200, { ...quota, ai_questions_remaining: 3 }),
  ]) {
    respond = () => response;
    const result = await api.fetchGuestAiUsageApi();
    assert.equal(result.ok, false);
    assert.equal(result.quota, undefined);
  }
  respond = ({ signal }) => new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("Aborted")));
    onTimeout();
  });
  assert.equal((await api.fetchGuestAiUsageApi()).ok, false);

  for (const remaining of [1, 0]) {
    respond = () => reply(200, { ...quota, ai_questions_remaining: remaining });
    const result = await api.fetchGuestAiUsageApi();
    assert.equal(result.ok, true);
    assert.equal(result.quota.limit, 2);
    assert.equal(result.quota.remaining, remaining);
  }
  for (const { url, options } of calls) {
    assert.equal(url, expected + "/api/ask/guest-usage");
    assert.equal(options.method, "GET");
    assert.equal(options.body, undefined);
  }

  respond = () => reply(200, { answer: "fixture" });
  assert.equal((await api.callAskApi("fixture", [], "encouraging", true)).ok, true);
  assert.equal(calls.at(-1).url, expected + "/api/ask");
  assert.equal(calls.at(-1).options.method, "POST");
  const guest = storage.get("@nova/guest-ai-installation-id.v1");
  assert.ok(guest);
  for (const { options } of calls) {
    assert.equal(options.headers["X-Nova-Guest-Id"], guest);
    assert.equal(options.headers.Authorization, undefined);
  }
}

(async () => {
  await check({}, manifest.extra.backendBase);
  await check({ EXPO_PUBLIC_BACKEND_URL: "https://example.invalid/" }, "https://example.invalid");
  console.log("PASS Ask guest routing, failures, timeout and read-only retries with release and overridden origins");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
