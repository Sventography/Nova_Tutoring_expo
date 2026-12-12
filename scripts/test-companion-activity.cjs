'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

function load(file, imports) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  const events = imports.events;
  vm.runInNewContext(output, { exports, require(name) {
    if (name === 'react-native') return { DeviceEventEmitter: { emit: (event, payload) => events.push([event, payload]) } };
    throw Error('unexpected ' + name);
  } }, { filename: file });
  return exports;
}

const events = [];
const activity = load('app/_lib/companionActivity.ts', { events });
activity.emitCompanionActivity({ activity: 'quiz', summary: activity.quizFinishSummary(100), award: true });
activity.emitCompanionActivity({ activity: 'ask', summary: 'Ask Nova answered.', award: true });
assert.equal(events[0][0], 'companion:activity');
assert.equal(events[0][1].summary, 'Quiz finished with a perfect score.');
assert.equal(events[1][1].activity, 'ask');
const practice = activity.similarPracticeQuestion([
  { question: 'One', choices: ['a'], answer: 'a' },
  { question: 'Two', choices: ['b', 'c'], answer: 'b' },
], { question: 'One', choices: ['a'], answer: 'a' });
assert.equal(practice.prompt, 'Two');
assert.equal(practice.answer, 'b');
assert.equal(activity.similarPracticeQuestion([{ question: 'Only', choices: ['a'], answer: 'a' }], { question: 'Only' }), null);

const layout = fs.readFileSync(path.join(__dirname, '../app/(tabs)/_layout.tsx'), 'utf8');
assert.ok(layout.includes('payload.award !== false'), 'signed-in activity lines must be able to opt out of points without dropping the line');
assert.ok(layout.includes('payload.summary'));
for (const file of ['app/(tabs)/quiz/[topic].tsx', 'app/(tabs)/ask.tsx', 'app/(tabs)/brainteasers.tsx', 'app/expeditions.tsx', 'app/components/LearningAdventure.tsx']) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  assert.ok(source.includes('emitCompanionActivity'), file + ' tells the equipped companion about real study');
}
const quests = fs.readFileSync(path.join(__dirname, '../app/context/DailyQuestsContext.tsx'), 'utf8');
assert.ok(quests.includes('companion:activity'));
console.log('PASS companion activity reaches quiz, Ask, riddles, quests, expeditions, and adventures');
