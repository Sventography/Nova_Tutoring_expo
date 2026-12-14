import { readFileSync } from "node:fs";
import { inspectUsername } from "../../app/_lib/usernameFilter.ts";

const names = JSON.parse(readFileSync(0, "utf8")) as string[];
for (const name of names) {
  const info = inspectUsername(name);
  process.stdout.write(
    JSON.stringify([name, info.allowed, info.rule, info.term]) + "\n"
  );
}
