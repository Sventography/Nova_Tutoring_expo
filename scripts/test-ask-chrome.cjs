"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(relative) {
  const source = fs.readFileSync(path.join(__dirname, "..", relative), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function("exports", "module", "require", js)(mod.exports, mod, (name) => {
    if (name === "react") return {};
    if (name === "@react-native-async-storage/async-storage") return { default: {} };
    if (name === "@supabase/supabase-js") return {};
    if (name.endsWith("/eligibility")) return { isEligible: () => false };
    if (name.endsWith("/ask")) return { BACKEND_URL: "https://example.test" };
    throw new Error("unexpected import " + name);
  });
  return mod.exports;
}

const privacy = load("app/_lib/askPrivacy.ts");
const shift = load("app/_lib/companionKeyboard.ts").companionKeyboardShift;
const notice = privacy.ASK_PRIVACY_NOTICE;

assert.match(notice, /^Optional online tutoring sends your question/);
assert.match(notice, /withdraw permission for future requests here\.$/);
assert.equal(notice.includes("Nova\u2019s server"), true);

const offer = privacy.askConsentCard({
  granted: false, eligible: true, checked: true, failure: "", hasAccount: true,
});
assert.equal(offer.kind, "offer");
assert.equal(offer.line, privacy.ASK_CONSENT_LINE);
assert.equal(offer.line.split("\n").length, 1);

const ineligible = privacy.askConsentCard({
  granted: false, eligible: false, checked: true, failure: "ineligible", hasAccount: true,
});
assert.equal(ineligible.kind, "plain");
assert.match(ineligible.line, /isn't turned on for this account/);
assert.equal("action" in ineligible, false);

const guest = privacy.askConsentCard({
  granted: false, eligible: false, checked: true, failure: "", hasAccount: false,
});
assert.equal(guest.kind, "plain");
assert.match(guest.line, /eligible account/);

const waiting = privacy.askConsentCard({
  granted: false, eligible: false, checked: false, failure: "", hasAccount: true,
});
assert.equal(waiting.kind, "plain");
assert.match(waiting.line, /Checking whether online tutoring/);

assert.equal(privacy.askConsentCard({
  granted: true, eligible: true, checked: true, failure: "", hasAccount: true,
}).kind, "hidden");

const parked = shift({ y: 40, height: 80, screenHeight: 844, keyboardHeight: 320, composerClearance: 72 });
assert.equal(parked.lift, 0);
assert.equal(parked.scale, 0.62);
assert.ok(parked.opacity < 1);

const covering = shift({ y: 640, height: 160, screenHeight: 844, keyboardHeight: 330, composerClearance: 72 });
assert.ok(covering.lift > 160, "companion moves above the keyboard and composer");
assert.equal(shift({ y: 640, height: 160, screenHeight: 844, keyboardHeight: 0, composerClearance: 72 }).lift, 0);
assert.equal(shift({ y: 640, height: 160, screenHeight: 844, keyboardHeight: 0, composerClearance: 72 }).scale, 1);

const ask = fs.readFileSync(path.join(__dirname, "..", "app/(tabs)/ask.tsx"), "utf8");
const dock = fs.readFileSync(path.join(__dirname, "..", "app/components/CompanionDock.tsx"), "utf8");
assert.ok(ask.includes('setPrivacySheet("consent")'));
assert.ok(ask.includes('privacy.change("PUT")'));
assert.ok(ask.includes("ASK_PRIVACY_NOTICE"));
assert.equal(ask.includes("Online tutoring is on."), false);
const composer = ask.slice(ask.indexOf('accessibilityLabel={recording'), ask.indexOf('accessibilityLabel="Send message"'));
assert.equal(composer.includes("Answers stay as text"), false);
assert.ok(ask.includes("keyboardWillShow"));
assert.ok(ask.includes("flex: 1"));
assert.ok(dock.includes("companionKeyboardShift"));
assert.equal(dock.includes("remember(") && dock.slice(dock.indexOf("keyboardWillShow"), dock.indexOf("keyboardWillHide")).includes("remember("), false);

console.log("PASS: Ask consent card, collapsed chrome, and keyboard companion shift.");
