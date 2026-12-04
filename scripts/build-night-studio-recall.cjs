const fs = require("node:fs");
const path = require("node:path");
const { CHALLENGES, nightRecall } = require("../app/_lib/nightCatalog.ts");
const rules = Object.fromEntries(CHALLENGES.map(lesson => {
  const choices = nightRecall(lesson);
  if (new Set(choices).size !== 3 || !choices.includes(lesson.lesson)) throw Error(lesson.id);
  return [lesson.id, choices.indexOf(lesson.lesson)];
}));
const output = JSON.stringify(rules, null, 2) + "\n";
const target = path.join(__dirname, "../server/night_studio_recall.json");
if (process.argv.includes("--check")) {
  if (fs.readFileSync(target, "utf8") !== output) throw Error("Night Studio catalog differs from server grading.");
} else fs.writeFileSync(target, output);
