"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../features/quiz/verifiedQuiz.ts"), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const exportsObj = {};
vm.runInNewContext(code, { exports: exportsObj, Error, Set, Number, JSON });
const { kidSafeQuizMessage, quizRequestError } = exportsObj;

assert.equal(
  kidSafeQuizMessage(quizRequestError(0, "answer"), "Answer could not save. Retry the saved quiz."),
  "The quiz service is unavailable. Retry to resume where you left off."
);
assert.equal(
  kidSafeQuizMessage(new Error("Failed to fetch"), "Answer could not save. Retry the saved quiz."),
  "Answer could not save. Retry the saved quiz."
);
assert.equal(
  kidSafeQuizMessage(new Error("The signed-in account changed."), "Quiz could not load. Retry to resume."),
  "This quiz belongs to a different sign-in. Open Quiz again."
);
assert.equal(
  kidSafeQuizMessage(new Error("Unexpected token < in JSON"), "Quiz could not load. Retry to resume."),
  "Quiz could not load. Retry to resume."
);

const quiz = fs.readFileSync(path.join(__dirname, "../app/(tabs)/quiz/[topic].tsx"), "utf8");
assert.match(quiz, /kidSafeQuizMessage/);
assert.match(quiz, /Nova lost this question\. Retry to resume\./);
assert.match(quiz, /answered\.current = false;\s*setLocked\(false\);/);
assert.doesNotMatch(quiz, /setVerifiedError\(error instanceof Error \? error\.message/);
assert.doesNotMatch(quiz, /setVerifiedError\(error\.message\)/);

console.log("PASS: verified quiz unlocks after a failed answer and hides raw transport errors");

for (const status of [0, 400, 401, 403, 404, 429, 503]) {
  const friendly = quizRequestError(status, "start");
  assert.equal(kidSafeQuizMessage(friendly, "Retry"), friendly.message);
  assert.equal(kidSafeQuizMessage(Error(friendly.message + " <trace>"), "Retry"), "Retry");
}
for (const raw of ["Nova HTTP 500", "Quiz could not parse token", "Sign in: <html>", "The quiz service: ECONNRESET"]) {
  assert.equal(kidSafeQuizMessage(Error(raw), "Retry"), "Retry");
}
for (const msg of ["This question has changed. Retry to load the current question.",
  "This quiz session has ended. Retry to start a new one.",
  "An answer is still waiting for confirmation. Retry your saved quiz first."]) {
  assert.equal(kidSafeQuizMessage(Error(msg), "Retry"), msg);
}

// Exercise the actual screen handler, including exits before any awards.
const file = ts.createSourceFile("quiz.tsx", quiz, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let pick;
function visit(node) {
  if (ts.isFunctionDeclaration(node) && node.name?.text === "onPick") pick = node.getText(file);
  ts.forEachChild(node, visit);
}
visit(file);
assert.ok(pick);
const handler = ts.transpileModule(pick, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

async function checkPick(mode) {
  const answered = { current: false }, active = { current: true };
  let locked = false, selected = null, message = "", reloads = 0, calls = 0;
  const scope = {
    owner: "reader", active, answered, locked, idx: 0, kidSafeQuizMessage,
    current: { choices: ["A", "B"] }, quizLive: { current: true },
    verifiedQuestion: { current: mode === "missing" ? null : {} },
    setSelected: value => { selected = value; }, setLocked: value => { locked = value; },
    setVerifiedError: value => { message = value; },
    verifiedSession: { answer: async (_q, choice) => {
      ++calls;
      assert.equal(choice, 2);
      if (mode === "stale") return { next: { status: "question", step: 5 } };
      if (mode === "unmounted") active.current = false;
      throw Error("Nova HTTP 500");
    } },
    loadVerified: async () => { ++reloads; assert.equal(selected, null); },
  };
  const onPick = new Function(...Object.keys(scope), handler + "\nreturn onPick;")(...Object.values(scope));
  await onPick(1);
  assert.equal(calls, mode === "missing" ? 0 : 1);
  assert.equal(reloads, mode === "stale" ? 1 : 0);
  assert.equal(locked, !active.current);
  assert.equal(answered.current, !active.current);
  assert.equal(selected, active.current ? null : 1);
  assert.equal(message, mode === "missing" ? "Nova lost this question. Retry to resume." :
    mode === "failed" ? "Answer could not save. Retry the saved quiz." : "");
}
Promise.all(["missing", "stale", "failed", "unmounted"].map(checkPick))
  .then(() => console.log("PASS: missing, rejected, out-of-sequence and unmounted quiz answers"))
  .catch(error => { console.error(error); process.exitCode = 1; });
