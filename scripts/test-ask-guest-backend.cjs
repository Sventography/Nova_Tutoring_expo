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
const askScreen = compile("app/(tabs)/ask.tsx", "export { callAskApi };");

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
  // The transport envelope itself is tested in test-ask-replay-client.cjs.
  imports["../_lib/askReplayClient"] = { replayAskFetch: async input => {
    const options = { method: "POST", body: input.body(), headers: {
      Authorization: "Bearer " + input.token, "X-Nova-AI-Disclosure": input.disclosure,
      "Content-Type": input.contentType,
    }};
    calls.push({ url: input.base + "/api/ask", options });
    return respond(options);
  }};
  function load(source) {
    const context = {
      exports: {},
      process: { env },
      require: name => imports[name] ?? {},
      console: { log() {}, warn() {} },
      AbortController,
      setTimeout,
      clearTimeout,
      fetch: async (url, options) => {
        calls.push({ url, options });
        return respond(options);
      },
    };
    vm.runInNewContext(source, context);
    return context.exports;
  }
  imports["../utils/ask"] = load(askConfig);
  const privacy = load(compile("app/_lib/askPrivacy.ts"));
  imports["../_lib/askPrivacy"] = privacy;
  const api = load(askScreen);
  assert.equal((await api.callAskApi("fixture", "encouraging", "")).ok, false);
  assert.equal(calls.length, 0, "no guest identifiers, quota reads, or question traffic");
  assert.equal(storage.size, 0);
  const header = privacy.ASK_DISCLOSURE;
  respond = () => ({ok: true, json: async () => ({ok: true, disclosure_version: header, granted: true})});
  assert.equal(await privacy.readAskPreference("fixture-token", "PUT"), true);
  assert.equal(calls[0].url, expected + "/api/ask/consent");
  assert.deepEqual(JSON.parse(calls[0].options.body), {disclosure_version: header, allow: true});
  respond = () => ({ok: true, json: async () => ({ok: true, disclosure_version: "old", granted: true})});
  await assert.rejects(privacy.readAskPreference("fixture-token", "GET"));
  respond = () => reply(200, {answer: "fixture"});
  assert.equal((await api.callAskApi("fixture", "encouraging", "fixture-token")).ok, true);
  assert.equal(calls.at(-1).url, expected + "/api/ask");
  const sent = calls.at(-1).options;
  assert.equal(sent.headers.Authorization, "Bearer fixture-token");
  assert.equal(sent.headers["X-Nova-AI-Disclosure"], header);
  assert.equal(sent.headers["X-Nova-Guest-Id"], undefined);
  assert.equal(JSON.parse(sent.body).history, undefined, "another device cannot bring back an erased conversation");
  assert.equal(storage.size, 0);
}

(async () => {
  await check({}, manifest.extra.backendBase);
  await check({ EXPO_PUBLIC_BACKEND_URL: "https://example.invalid/" }, "https://example.invalid");
  console.log("PASS local guest Ask, explicit disclosure, authenticated requests, and story-text isolation");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
