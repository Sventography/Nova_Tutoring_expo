/**
 * Every reverse and pig-latin form of a listed base word, inflection, or
 * compound must block on the device, including vowel-initial way, yay, and hay.
 * The forms are generated from the shipped base list, not from a sample.
 *
 *   node --experimental-strip-types scripts/test_listed_readings.ts
 */
import { isHardBlocked } from "../app/_lib/childSafetyText.ts";
import data from "../app/_lib/childSafetyData.json" with { type: "json" };

const vowels = new Set(["a", "e", "i", "o", "u"]);
const suffixes = ["", "s", "es", "ed", "er", "ers", "ing", "in", "y", "ies", "ier", "iest"];
const strong = new Set(data.strongRoots);

function doubledStem(word: string): string | null {
  if (word.length < 3 || vowels.has(word[word.length - 1]) || "wxy".includes(word[word.length - 1])) return null;
  if (!vowels.has(word[word.length - 2])) return null;
  return word + word[word.length - 1];
}

function inflections(word: string): string[] {
  const stems = [word];
  const doubled = doubledStem(word);
  if (doubled) stems.push(doubled);
  const found = new Set<string>([word]);
  for (const stem of stems) {
    for (const suffix of suffixes) {
      if (stem !== word && suffix === "") continue;
      found.add(stem + suffix);
    }
  }
  return [...found];
}

function pigLatin(word: string): string[] {
  if (!/^[a-z]+$/.test(word)) return [];
  if (vowels.has(word[0])) return ["way", "yay", "hay"].map((suffix) => word + suffix);
  const found = new Set<string>([word + "way"]);
  let index = 0;
  while (index < word.length && !vowels.has(word[index])) index += 1;
  if (index === 0 || index === word.length) found.add(word + "ay");
  else found.add(word.slice(index) + word.slice(0, index) + "ay");
  return [...found];
}

const plain = new Set<string>(data.baseWords);
for (const word of data.baseWords) {
  if (!/^[a-z]+$/.test(word)) continue;
  for (const form of inflections(word)) plain.add(form);
  if (!strong.has(word)) continue;
  for (const part of data.compoundParts) {
    if (!part || part === word) continue;
    plain.add(word + part);
    plain.add(part + word);
  }
}

const missedReverse: string[] = [];
const missedPig: string[] = [];
let vowelWay = 0;
for (const stem of plain) {
  if (!/^[a-z]+$/.test(stem) || stem.length < 3) continue;
  const reversed = [...stem].reverse().join("");
  if (!isHardBlocked(reversed)) missedReverse.push(reversed);
  for (const pig of pigLatin(stem)) {
    if (!isHardBlocked(pig)) missedPig.push(pig);
  }
  if (vowels.has(stem[0])) {
    vowelWay += 1;
    if (!isHardBlocked(stem + "way")) missedPig.push(stem + "way");
  }
}

if (missedReverse.length || missedPig.length || vowelWay === 0) {
  console.error(JSON.stringify({
    missedReverse: missedReverse.slice(0, 8),
    missedPig: missedPig.slice(0, 8),
    reverseMisses: missedReverse.length,
    pigMisses: missedPig.length,
    vowelWay,
  }));
  process.exit(1);
}

console.log(JSON.stringify({
  stems: plain.size,
  vowelWay,
  reverseMisses: 0,
  pigMisses: 0,
}));
