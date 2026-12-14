import { readFileSync } from "node:fs";
import { isHardBlocked } from "../app/_lib/childSafetyText.ts";

const expected = JSON.parse(readFileSync(process.argv[2], "utf8")) as Record<string, boolean>;
const diff: Array<[string, boolean, boolean]> = [];
for (const [word, want] of Object.entries(expected)) {
  const got = isHardBlocked(word);
  if (got !== want) diff.push([word, want, got]);
}
process.stdout.write(JSON.stringify({ checked: Object.keys(expected).length, count: diff.length, diff: diff.slice(0, 30) }));
