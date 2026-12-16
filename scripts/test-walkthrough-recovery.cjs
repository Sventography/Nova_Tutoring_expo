// Run from the repository root. All requests, accounts and wallet writes are synthetic.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const loaded = new Map();
function load(file) {
  if (loaded.has(file)) return loaded.get(file);
  const out = {};
  const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  new Function("exports", "require", outputText)(out, id => load(path.join(path.dirname(file), id + ".ts")));
  loaded.set(file, out);
  return out;
}
const { creditGuestLesson, lessonReceipt } = load("features/discover/lessonReward.ts");
const { DISCOVERIES } = load("app/_lib/discoveryModel.ts");
const { createVerifiedQuiz, quizRequestError } = load("features/quiz/verifiedQuiz.ts");
const sql = fs.readFileSync("supabase/pending-review/20261216090000_discovery_lesson_rewards.sql","utf8");
assert.deepEqual([...sql.split("p_lesson_id not in (")[1].split(") then")[0].matchAll(/'([a-z0-9-]+)'/g)].map(m=>m[1]).sort(),
  DISCOVERIES.map(item=>item.id).sort());

const store = new Map();
const storage = {
  getItem: async key => store.get(key) ?? null,
  setItem: async (key, value) => { store.set(key, value); },
  removeItem: async key => { store.delete(key); },
};
async function run() {
  const id = "science-shadow";
  const receipts = await Promise.all(Array.from({ length: 12 }, () => creditGuestLesson(storage, id, () => true)));
  assert.equal(receipts.filter(r => r.status === "applied").length, 1);
  assert.equal(receipts.at(-1).balance, 5);
  assert.equal((await creditGuestLesson(storage, "music-mood", () => true)).balance, 10);
  await assert.rejects(creditGuestLesson(storage, "invalid", () => true));
  await assert.rejects(creditGuestLesson(storage, "film-sound", () => false));
  const paid = { status:"applied", lesson_id:id, balance:12, coins_awarded:2 };
  assert.equal(lessonReceipt(paid, id).coins_awarded, 2);
  for (const change of [{ balance: 1 },{ status:"duplicate" },{ coins_awarded: 6 },{ lesson_id:"music-mood" }]) {
    assert.throws(() => lessonReceipt({ ...paid, ...change }, id));
  }
  const owner = "fixture";
  const key = "@nova/verified-quiz/v1/" + owner;
  const uid = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  let counter = 0, status = 400;
  const q = { status:"question", topic_id:"math", total:20, step:1, correct_count:0,
    question_id:uid(40), attempt_id:uid(50), prompt:"2+2?", choices:["4","3","6","7"] };
  const calls = [];
  const client = createVerifiedQuiz({ owner, store:storage, current:()=>true, newId:()=>uid(++counter),
    request:async (route, body) => {
      calls.push({route,body});
      if (status !== 200) throw quizRequestError(status, route);
      if (route === "answer") return { status:"duplicate", correct:true, balance:9, coins_awarded:0, next:{ ...q, step:2 }};
      return q;
    }});
  store.set(key, JSON.stringify({ topic:"Math lesson", request:"bad" }));
  await assert.rejects(client.resume("math"), /fresh request/);
  assert.equal(store.has(key), false);
  status = 503;
  await assert.rejects(client.resume("math"));
  assert.notEqual(calls[0].body.request_id, calls[1].body.request_id);
  status = 200;
  await client.resume("math");
  assert.deepEqual(calls[1], calls[2]);
  status = 400;
  await assert.rejects(client.answer(q, 1));
  assert.equal(JSON.parse(store.get(key)).pending.choice, 1);
  status = 200;
  assert.equal((await client.resume("math")).receipt.coins_awarded, 0);
  assert.deepEqual(calls[3], calls[4]);
  assert.equal(JSON.parse(store.get(key)).pending, undefined);
  console.log("PASS all lesson IDs, guest double taps, partial credits, owner switch and quiz request recovery");
}
run().catch(error => { console.error(error); process.exitCode=1; });
