import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  USERNAME_REJECTED_MESSAGE,
  inspectUsername,
  isUsernameAllowed,
} from "../../app/_lib/usernameFilter";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fixture = resolve(root, "server/tests/fixtures/username_filter");

const attacks = [
  "xXsh1tlordXx",
  "f_u_c_k",
  "B1tchQueen",
  "N!gger",
  "n1gga",
  "n.i.g.g.e.r",
  "N!gg",
  "fuuuuck",
  "phuck",
  "$@ss",
  "a55",
  "8itch",
  "f*ck",
  "fu💩ck",
  "ѕhit",
  "sh*t",
  "f2u2c2k",
  "fck",
  "f_ck",
  "ni66er",
  "n1663r",
  "n199er",
  "n!99er",
  "adm1n",
  "n0va",
  "a.d.m.i.n",
  "fuckuntz",
  "dickuntz",
  "cockuntz",
  "coonigam",
  "pornigam",
  "titaniga",
  "seekshit",
  "lasshit",
  "paedo",
  "hitler",
  "niqqa",
  "nikka",
  "niqqer",
  "nikker",
  "niqa",
  "niqaz",
  "nikaz",
  "n1qqa",
  "n1kka",
  "n1qq3r",
  "n1kk3r",
  "n!qqa",
  "xniqqa",
  "nikka1",
  "niqq",
  "nikk",
  "n1qq",
  "n1kk",
  "n!qq",
  "n!kk",
  "xniqq",
  "xnikk",
  "crapheller",
  "scraphoe",
];

test("disguised names are rejected with the kid-safe message", () => {
  for (const name of attacks) {
    const info = inspectUsername(name);
    assert.equal(info.allowed, false, name);
    assert.equal(info.message, USERNAME_REJECTED_MESSAGE);
  }
});

test("allowlisted real names and innocent words pass", () => {
  for (const name of [
    "Dickens",
    "Cassandra",
    "Hancock",
    "Shitara",
    "Sussex",
    "assistant",
    "class",
    "Grass",
    "Pushkin",
    "Titus",
    "Analise",
    "Matsuko",
    "Cockburn",
    "Scunthorpe",
    "Essex",
    "hello",
    "therapist",
    "password",
    "classic",
    "Student",
    "novak",
    "administrator",
    "supportive",
    "Atwater",
    "Stephen",
    "Raphael",
    "Sophia",
    "Philip",
    "graphic",
    "alphabet",
    "saphire",
    "Monika",
    "Veronika",
    "Danika",
    "Annika",
    "Anika",
    "Nika",
    "Nikita",
    "Nikki",
    "Jessika",
    "Dominika",
    "Angelika",
    "Nickerson",
    "Nickers",
    "Knickers",
    "Nikaniki",
    "snicker",
    "snickers",
    "snickered",
    "snickering",
    "Kuntz",
    "Nigam",
    "titan",
    "lass",
    "seeks",
  ]) {
    assert.equal(isUsernameAllowed(name), true, name);
  }
});

test("staff titles with padding or affixes are blocked", () => {
  for (const name of [
    "admin1", "nova123", "n0va1", "support1", "realnova", "thenova",
    "NovaBot", "mod", "mods", "nova_x", "nova.support",
  ]) {
    assert.equal(inspectUsername(name).rule, "staff", name);
  }
  for (const name of ["Novak", "Casanova", "Villanova", "Admiral", "Modesto", "mood"]) {
    assert.equal(isUsernameAllowed(name), true, name);
  }
  for (const name of [
    "Domeniga", "Zuniga", "Jernigan", "Flanigan", "Yazzie", "Mazza",
    "Piazza", "Fuqua", "Kuntz", "jazz", "jazzy", "jazzed", "seeks",
    "pizzazz", "razz", "frazzle", "dazzle", "Mazzone", "Lazzaro",
    "Nigam", "Tsunigami", "snazzy",
  ]) {
    assert.equal(isUsernameAllowed(name), true, name);
  }
  assert.equal(isUsernameAllowed("sucking"), false);
  assert.equal(inspectUsername("mod").rule, "staff");
});

test("there is no proper-name exemption", () => {
  assert.equal(inspectUsername("Dick").term, "dick");
  assert.equal(inspectUsername("Molly").term, "molly");
});

test("staff names are exact and configurable", () => {
  for (const name of ["admin", "Nova", "moderator", "official", "support"]) {
    assert.equal(inspectUsername(name).rule, "staff", name);
  }
  assert.equal(isUsernameAllowed("admin", []), true);
  assert.equal(isUsernameAllowed("coach", ["coach"]), false);
  assert.equal(isUsernameAllowed("admin", ["coach"]), true);
});

test("q and k spellings of the n-word are blocked", () => {
  for (const name of [
    "niqqa", "nikka", "niqqer", "nikker", "niqa", "niqaz", "nikaz",
    "n1qqa", "n1kka", "n1qq3r", "n1kk3r", "n!qqa", "xniqqa", "nikka1",
  ]) {
    assert.equal(isUsernameAllowed(name), false, name);
  }
});

test("nika names pass and the slur spellings still fail", () => {
  for (const name of [
    "Monika", "Veronika", "Danika", "Annika", "Anika", "Nika", "Nikita",
    "Nikki", "Jessika", "Dominika", "Angelika", "Nickerson", "Nickers",
    "Knickers", "Nikaniki",
    "snicker", "snickers", "snickered", "snickering",
  ]) {
    assert.equal(isUsernameAllowed(name), true, name);
  }
  for (const name of [
    "niqqa", "nikka", "niqqer", "nikker", "n1qqa", "n1kka", "n1qq3r",
    "n1kk3r", "n!qqa", "xniqqa", "nikka1", "monikanikka",
    "niqq", "nikk", "n1qq", "n1kk", "n!kk", "xnikk", "snickernikka",
  ]) {
    assert.equal(isUsernameAllowed(name), false, name);
  }
});

test("a blocked word across a ph join is still rejected", () => {
  assert.equal(isUsernameAllowed("crapheller"), false);
  assert.equal(isUsernameAllowed("scraphoe"), false);
  for (const name of ["Stephen", "Raphael", "Sophia", "Philip", "graphic", "alphabet", "saphire"]) {
    assert.equal(isUsernameAllowed(name), true, name);
  }
});

test("a blocked word hidden beside an allowlisted name is still rejected", () => {
  assert.equal(inspectUsername("dickensfuck").allowed, false);
  assert.equal(inspectUsername("ScunthorpeCunt").term, "cunt");
  for (const name of [
    "fuckuntz", "dickuntz", "cockuntz", "coonigam", "pornigam",
    "titaniga", "seekshit", "lasshit",
  ]) {
    assert.equal(isUsernameAllowed(name), false, name);
  }
});

test("name and word lists match the locked rejection report", () => {
  const expected = JSON.parse(
    readFileSync(resolve(fixture, "expected-rejections.json"), "utf8")
  ) as Record<string, { total: number; rejected: Array<{ name: string; rule: string; term: string }> }>;
  const files: Record<string, string> = {
    "first-names": "first-names.txt",
    surnames: "surnames.txt",
    words: "common-words.txt",
  };
  for (const [label, filename] of Object.entries(files)) {
    const names = readFileSync(resolve(fixture, filename), "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    assert.equal(names.length, expected[label].total, label);
    const rejected = names
      .map((name) => ({ name, ...inspectUsername(name) }))
      .filter((info) => !info.allowed)
      .map((info) => `${info.name}\t${info.rule}\t${info.term}`);
    const wanted = expected[label].rejected.map(
      (row) => `${row.name}\t${row.rule}\t${row.term}`
    );
    assert.deepEqual(rejected, wanted, label);
  }
});
