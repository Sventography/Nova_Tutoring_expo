const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  try {
    return origResolve.call(this, request, parent, isMain, options);
  } catch (error) {
    if (!parent || error.code !== "MODULE_NOT_FOUND" || !request.startsWith(".")) throw error;
    const base = path.resolve(path.dirname(parent.filename), request);
    for (const candidate of [`${base}.ts`, `${base}.tsx`]) {
      if (fs.existsSync(candidate)) return candidate;
    }
    throw error;
  }
};

Module._extensions[".ts"] = function (module, filename) {
  const source = fs.readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  }).outputText;
  module._compile(output, filename);
};

const { buildQuiz } = require("../app/_lib/quiz.ts");
const { dealSteps, gradeOrder, moveStep } = require("../app/_lib/orderQuestion.ts");

const topics = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../app/_lib/topics-data.json"), "utf8")
).topics;

const earth = topics.find((topic) => topic.id === "earth-science");
assert.equal(earth.cards.length, 20);
const water = earth.cards.find((card) => card.question === "Water cycle");
assert.equal(water.type, "order");
assert.deepEqual(water.steps, ["Evaporation", "Condensation", "Precipitation"]);
assert.equal(water.answer, "Evaporation, condensation, precipitation, runoff");

for (let run = 0; run < 25; run += 1) {
  const quiz = buildQuiz(earth.cards, 20);
  assert.equal(quiz.length, 20);
  const orderItems = quiz.filter((item) => item.type === "order");
  assert.equal(orderItems.length, 1);
  assert.equal(orderItems[0].question, "Water cycle");
  assert.deepEqual(orderItems[0].steps, water.steps);
  assert.ok(orderItems[0].choices.includes(orderItems[0].answer));
  assert.equal(orderItems[0].choices.length, 4);
  const multipleChoice = quiz.filter((item) => item.type !== "order");
  assert.equal(multipleChoice.length, 19);
  for (const item of multipleChoice) {
    assert.equal(item.steps, undefined);
    assert.equal(item.choices.length, 4);
    assert.ok(item.choices.includes(item.answer));
  }
}

for (const topic of topics) {
  if (topic.id === "earth-science") continue;
  const quiz = buildQuiz(topic.cards, 20);
  assert.ok(
    quiz.every((item) => item.type !== "order" && item.steps === undefined),
    topic.id
  );
}

const deck = [
  ...Array.from({ length: 24 }, (_, index) => ({
    question: `Question ${index}`,
    answer: `Answer ${index}`,
  })),
  {
    question: "Water cycle",
    answer: water.answer,
    type: "order",
    steps: water.steps,
  },
];
for (let run = 0; run < 20; run += 1) {
  const quiz = buildQuiz(deck, 20);
  assert.equal(quiz.length, 20);
  assert.equal(quiz.filter((item) => item.type === "order").length, 1);
  assert.equal(quiz.filter((item) => item.question === "Water cycle").length, 1);
}

const ignored = buildQuiz(
  [
    { question: "Broken order", answer: "Still a choice", type: "order", steps: ["Only one"] },
    { question: "A", answer: "1" },
    { question: "B", answer: "2" },
    { question: "C", answer: "3" },
  ],
  4
);
assert.ok(ignored.every((item) => item.type !== "order"));
assert.equal(
  ignored.find((item) => item.question === "Broken order").answer,
  "Still a choice"
);

const steps = ["Evaporation", "Condensation", "Precipitation"];
for (let run = 0; run < 40; run += 1) {
  const dealt = dealSteps(steps);
  assert.equal(dealt.length, 3);
  assert.notDeepEqual(dealt, steps);
  assert.deepEqual([...dealt].sort(), [...steps].sort());
}

assert.deepEqual(moveStep(["A", "B", "C"], "A", 2), ["B", "C", "A"]);
assert.deepEqual(moveStep(["A", "B", "C"], "C", 0), ["C", "A", "B"]);
assert.deepEqual(moveStep(["A", "B", "C"], "B", 1), ["A", "B", "C"]);
const same = ["A", "B", "C"];
assert.equal(moveStep(same, "B", 1), same);

assert.deepEqual(
  gradeOrder(steps, { Evaporation: 0, Condensation: 2, Precipitation: 1 }),
  ["correct", "wrong", "wrong"]
);
assert.deepEqual(
  gradeOrder(steps, { Evaporation: 0, Condensation: 1, Precipitation: 2 }),
  ["correct", "correct", "correct"]
);

console.log("order question: one Earth Science item, other quizzes unchanged");
