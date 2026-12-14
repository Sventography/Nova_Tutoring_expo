// Run with node --test tests/ask-journal.cjs. No device, login or network needed.
"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { compileFunction } = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { act, create } = require("react-test-renderer");
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const disk = new Map();
const writes = [];
const calls = [];
const toasts = [];
let session = null;
let beforeWrite;
const storage = {
  async getItem(key) { return disk.get(key) ?? null; },
  async setItem(key, value) {
    const intercept = beforeWrite;
    beforeWrite = undefined;
    if (intercept) await intercept();
    writes.push(key);
    disk.set(key, value);
  },
};
const supabase = {
  auth: { async getSession() {
    calls.push("session");
    return { data: { session: session && { user: { id: session } } } };
  } },
  async rpc(name, payload) {
    calls.push({ name, payload });
    return { error: new Error("offline") };
  },
};

// Compile the actual hook, copy/format helpers, toast bridge and Journal queue.
// Limit runtime imports to this fixture so tests cannot hit a real backend.
const modules = new Map(Object.entries({
  react: React,
  "react/jsx-runtime": require("react/jsx-runtime"),
  "react-native": {
    Pressable: "Pressable", Text: "Text", View: "View", ActivityIndicator: "ActivityIndicator",
    StyleSheet: { create: styles => styles },
  },
  "@expo/vector-icons": { Ionicons: "Ionicons" },
  "react-native-get-random-values": {},
  "@react-native-async-storage/async-storage": storage,
  "../lib/supabase": { supabase },
  "../utils/argState": {},
  "./connectivity": { noteTransportFailure() {}, noteTransportSuccess() {} },
}));
function load(specifier, file) {
  const { outputText } = ts.transpileModule(readFileSync(resolve(__dirname, "..", file), "utf8"), {
    fileName: file,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022, esModuleInterop: true,
    },
  });
  const exports = {};
  compileFunction(outputText, ["exports", "require"], { filename: file })(exports, name => {
    assert.ok(modules.has(name), "Unexpected dependency " + name);
    return modules.get(name);
  });
  modules.set(specifier, exports);
  return exports;
}
load("./archiveArtifacts", "app/_lib/archiveArtifacts.ts");
load("./journalFormatting", "app/_lib/journalFormatting.ts");
const model = load("./journalModel", "app/_lib/journalModel.ts");
modules.set("../../app/_lib/journalModel", model);
const journal = load("../../app/_lib/journalStorage", "app/_lib/journalStorage.ts");
load("../../app/utils/toast", "app/utils/toast.ts").onToast(value => toasts.push(value));
const { useAskJournal } = load("action", "components/ask/AskJournalAction.tsx");

const reply = { id: "1734029400001", role: "assistant", text: "Gravity is weaker on the Moon. 🌙\nYou jump higher." };
const noteId = "ask-nova-" + reply.id;
const key = model.journalStorageKey;
const snapshot = owner => JSON.parse(disk.get(key(owner)) || '{"notes":[],"pending":[]}');
function Bubble({ owner, message, enabled }) {
  const action = useAskJournal(owner, enabled);
  return action(message, true);
}

test("Ask Nova response → My Journal", async t => {
  let view;
  await act(async () => { view = create(null); });
  t.after(() => act(async () => { view.unmount(); }));
  async function show(owner, message = reply, enabled = true) {
    session = owner;
    await act(async () => {
      view.update(React.createElement(Bubble, { key: owner ?? "guest", owner, message, enabled }));
    });
  }
  const button = () => view.root.findByType("Pressable");
  const label = () => button().findAllByType("Text").flatMap(node => node.children).join("");
  function canAdd() {
    assert.equal(button().props.accessibilityRole, "button");
    assert.ok(!button().props.disabled);
    assert.equal(label(), "Add to Journal");
    assert.equal(button().props.accessibilityLabel, label());
  }
  function saved() {
    assert.equal(label(), "Saved to Journal");
    assert.equal(button().props.accessibilityState.disabled, true);
    assert.ok(button().props.disabled);
  }
  async function tap(count = 1) {
    const press = button().props.onPress;
    await act(async () => { for (let i = 0; i < count; i++) void press(); });
  }

  await t.test("hides the action on greetings, prompts, notices, blank and Archive messages", async () => {
    for (const attrs of [
      { role: "user" }, { role: "system" }, { id: "sys1" }, { id: "intro-encouraging-6" },
      { id: "" }, { id: "1/2" }, { id: "a".repeat(81) },
      { text: "  \n " }, { novaIntrusion: true }, { archiveArtifact: true }, { archiveFramed: true },
    ]) {
      await show(null, { ...reply, ...attrs });
      assert.equal(view.toJSON(), null, JSON.stringify(attrs));
    }
    await show(null, reply, false);
    assert.equal(view.toJSON(), null);
    assert.equal(writes.length, 0);
  });

  await t.test("rapid taps make one guest note with just the answer, no network or draft writes", async () => {
    await show(null);
    canAdd();
    await tap(3);
    saved();
    const { notes, pending } = snapshot(null);
    assert.equal(notes.length, 1);
    assert.equal(notes[0].id, noteId);
    assert.equal(notes[0].title, "Ask Nova response");
    assert.equal(notes[0].subject, "Ask Nova");
    assert.equal(notes[0].body, reply.text);
    assert.deepEqual(pending, []);
    assert.deepEqual(writes, [key(null)]);
    assert.deepEqual(calls, []);
    assert.equal(toasts.length, 1);
    assert.match(toasts[0], /on this device/i);
  });

  await t.test("hydration respects edits and deletion makes the answer addable again", async () => {
    await show("other");
    canAdd();
    const [original] = snapshot(null).notes;
    await act(async () => {
      await journal.saveJournalNote(null, { ...original, body: "My edited note", pinned: true }, { expected: original });
    });
    canAdd();
    await show(null);
    saved();
    const [edited] = snapshot(null).notes;
    assert.equal(edited.body, "My edited note");
    assert.ok(edited.pinned);
    await act(async () => { await journal.deleteJournalNote(null, noteId, edited); });
    canAdd();
    await tap();
    saved();
    assert.equal(snapshot(null).notes[0].body, reply.text);
  });

  await t.test("failed local write permits retry and Unicode survives the Journal limit", async () => {
    const body = "a".repeat(59999) + "🌙";
    await show(null, { ...reply, id: "1734029400002", text: body + "z" });
    canAdd();
    beforeWrite = () => { throw new Error("device storage full"); };
    await tap();
    assert.equal(snapshot(null).notes.length, 1);
    assert.equal(label(), "Try adding again");
    assert.ok(!button().props.disabled);
    await tap();
    saved();
    assert.equal(snapshot(null).notes.length, 2);
    assert.equal(snapshot(null).notes[0].body, body);
  });

  await t.test("offline signed-in save is queued only for its owner", async () => {
    await show("student-a");
    canAdd();
    await tap(2);
    saved();
    const state = snapshot("student-a");
    assert.equal(state.notes.length, 1);
    assert.equal(state.pending.length, 1);
    assert.equal(state.pending[0].id, noteId);
    assert.equal(state.pending[0].op, "save");
    const rpc = calls.filter(c => c.name === "nova_apply_journal_mutation");
    assert.equal(rpc.length, 1);
    assert.equal(rpc[0].payload.p_owner, "student-a");
    assert.equal(rpc[0].payload.p_note.body, reply.text);
    assert.match(toasts.at(-1), /sync will retry/i);
    await show("student-b");
    canAdd();
    assert.ok(!disk.has(key("student-b")));
    await show("student-a");
    saved();
  });

  await t.test("a copy awaiting review remains protected until the user resolves it", async () => {
    const owner = "student-review";
    const note = snapshot("student-a").notes[0];
    disk.set(key(owner), JSON.stringify({
      notes: [], pending: [], reviews: [{ id: noteId, op: "save", key: "review1", note }],
    }));
    await show(owner);
    assert.equal(label(), "Review in Journal");
    assert.ok(button().props.disabled);
    await act(async () => { await journal.resolveJournalReview(owner, "review1", "dismiss"); });
    canAdd();
  });

  await t.test("a delayed write cannot reach a different account or toast after switching", async () => {
    await show("student-b");
    const gate = Promise.withResolvers();
    beforeWrite = () => gate.promise;
    await tap();
    assert.ok(button().props.disabled);
    assert.equal(button().props.accessibilityState.busy, true);
    await show("student-c");
    canAdd();
    const before = toasts.length;
    await act(async () => {
      gate.resolve();
      await journal.loadJournalLocal("student-b");
    });
    canAdd();
    assert.equal(toasts.length, before);
    assert.ok(!disk.has(key("student-c")));
    assert.equal(snapshot("student-b").notes[0].body, reply.text);
    assert.equal(calls.filter(c => c.name === "nova_apply_journal_mutation").length, 1);
  });
});
