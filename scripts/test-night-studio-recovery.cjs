"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const React = require("react");
const { act, create } = require("react-test-renderer");
const ts = require("typescript");

global.IS_REACT_ACT_ENVIRONMENT = true;
const screen = fs.readFileSync(path.join(__dirname, "../app/night-studio.tsx"), "utf8");
const palette = { border: "#284761", card: "#0E2034" };

function Activity({ onSolved }) {
  const [draft, setDraft] = React.useState("");
  return React.createElement("activity", { onSolved, draft, setDraft });
}

function component(name, next) {
  const start = screen.indexOf(`function ${name}(`);
  const end = screen.indexOf(`function ${next}(`, start);
  assert.ok(start >= 0 && end > start, `the real ${name} component is available`);
  const code = ts.transpileModule(screen.slice(start, end) + `\nexport { ${name} };`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const out = {};
  const bindings = {
    React, useState: React.useState, useEffect: React.useEffect, useRef: React.useRef, useCallback: React.useCallback,
    View: "View", Text: "Text", Pressable: "Pressable", styles: { answer: {} }, useStudioPalette: () => palette,
    Dial: Activity, Order: Activity, Switches: Activity, Hands: Activity, Stops: "stops",
  };
  new Function("exports", "require", ...Object.keys(bindings), code)(out, require, ...Object.values(bindings));
  return out[name];
}

const Bench = component("Bench", "Dial");
const Paint = component("Paint", "Books");

test("the real finish handler reports a failed save and permits confirmation on retry", async () => {
  const start = screen.indexOf("  async function finish(");
  const end = screen.indexOf("  async function claim(", start);
  assert.ok(start >= 0 && end > start);
  const code = ts.transpileModule(screen.slice(start, end) + "\nexport { finish };", {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  let journalCalls = 0;
  let progressWrites = 0;
  let resets = 0;
  let unlocks = 0;
  const notices = [];
  const done = [];
  const bindings = {
    save: { done }, owner: "reader", key: "reader-studio", active: { current: true },
    lock: () => true, unlock: () => { unlocks += 1; },
    buildJournalCopy: () => ({ id: "night-studio-photo-1" }),
    saveJournalCopy: async () => {
      if (++journalCalls === 1) throw new Error("fixture storage unavailable");
      return { syncFailed: false };
    },
    updateStudio: async (_key, update) => {
      progressWrites += 1;
      return update({ done, paid: [], tonight: [] });
    },
    recordPractice: async () => {}, setSave: () => {}, setStatus: notice => notices.push(notice),
    setAttempt: () => { resets += 1; },
  };
  const out = {};
  new Function("exports", ...Object.keys(bindings), code)(out, ...Object.values(bindings));
  const lesson = { id: "photo-1", title: "Light", lesson: "A small triangle of light." };
  assert.equal(await out.finish(lesson), false);
  assert.equal(progressWrites, 0);
  assert.equal(resets, 0, "a failed save must not remount the activity and discard its draft");
  assert.match(notices[0], /retry saving/);
  assert.equal(await out.finish(lesson), true);
  assert.equal(progressWrites, 1);
  assert.equal(unlocks, 2);
});

test("failed lesson save can retry without losing the activity draft", async (t) => {
  let resolveSave;
  let saves = 0;
  let tree;
  const save = () => {
    saves += 1;
    return new Promise(resolve => { resolveSave = resolve; });
  };
  const props = { challenge: { id: "writing-1", kind: "bespoke" }, done: false, onSolved: save };
  await act(async () => { tree = create(React.createElement(Bench, props)); });
  t.after(() => act(async () => tree.unmount()));
  const activity = () => tree.root.findByType("activity").props;
  await act(async () => activity().setDraft("A person opens the studio door."));
  const solved = activity().onSolved;
  await act(async () => { void solved(); void solved(); });
  assert.equal(saves, 1, "duplicate completion while saving is ignored");
  assert.equal(activity().onSolved, solved, "save state does not restart automatic completion effects");
  await act(async () => resolveSave(false));
  assert.equal(activity().draft, "A person opens the studio door.");
  const retry = tree.root.findByProps({ accessibilityLabel: "Retry lesson save" });
  await act(async () => retry.props.onPress());
  assert.equal(saves, 2);
  await act(async () => resolveSave(true));
  assert.equal(tree.root.findAllByProps({ accessibilityLabel: "Retry lesson save" }).length, 0);
  assert.equal(activity().draft, "A person opens the studio door.");
  await act(async () => activity().onSolved());
  assert.equal(saves, 2, "a confirmed lesson is not saved twice");
});

test("rejected save recovers and settling a save after unmount is harmless", async () => {
  let attempts = 0;
  let resolveSave;
  let tree;
  const props = {
    challenge: { id: "photo-1", kind: "bespoke" }, done: false,
    onSolved: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("fixture storage failure");
      return new Promise(resolve => { resolveSave = resolve; });
    },
  };
  await act(async () => { tree = create(React.createElement(Bench, props)); });
  await act(async () => tree.root.findByType("activity").props.onSolved());
  const retry = tree.root.findByProps({ accessibilityLabel: "Retry lesson save" });
  await act(async () => retry.props.onPress());
  assert.equal(attempts, 2);
  await act(async () => tree.unmount());
  await act(async () => resolveSave(false));
});

test("painting teaches the order of light, middle, and shadow", async (t) => {
  let finishes = 0;
  let tree;
  await act(async () => { tree = create(React.createElement(Paint, { onSolved: () => { finishes += 1; } })); });
  t.after(() => act(async () => tree.unmount()));
  const choose = async (index, value) => act(async () => tree.root.findAllByType("stops")[index].props.onChange(value));
  await choose(0, 0.08);
  await choose(2, 0.96);
  assert.equal(finishes, 0, "three different values in reverse order do not complete the lesson");
  await choose(0, 0.52);
  await choose(2, 0.38);
  assert.equal(finishes, 0, "the light and middle still need visible separation");
  await choose(0, 0.96);
  await choose(2, 0.08);
  assert.equal(finishes, 1);
});
