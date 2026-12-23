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
