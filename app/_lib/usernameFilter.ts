// Strict filter for usernames and other public display names.
//
// The blocked words, the Scunthorpe allowlist, and the default staff names
// all live in shared/username_filter_words.json. server/username_filter.py
// loads that same file. Keep the two normalizers in step: the parity test
// compares them.
//
// There is no proper-name exemption. A name that is a blocked word is
// rejected even when it is also a real name. The allowlist only covers
// innocent words that happen to contain a blocked substring.
//
// Staff names are rejected only when the whole normalized name is that
// word. Set EXPO_PUBLIC_USERNAME_STAFF_NAMES to a comma-separated list to
// replace the default. An empty value turns the staff rule off.

import wordList from "../../shared/username_filter_words.json";

export const USERNAME_REJECTED_MESSAGE =
  "That name isn't allowed. Please pick a different one.";

type WordList = {
  staff: string[];
  blocked: string[];
  allow: string[];
};

const WORDS = wordList as WordList;

const CONFUSABLES: Record<string, string> = {
  а: "a",
  ɑ: "a",
  α: "a",
  ά: "a",
  ａ: "a",
  е: "e",
  ε: "e",
  ё: "e",
  і: "i",
  ι: "i",
  ї: "i",
  ⅰ: "i",
  ℹ: "i",
  о: "o",
  ο: "o",
  ө: "o",
  ᴏ: "o",
  σ: "o",
  р: "p",
  ρ: "p",
  с: "c",
  ϲ: "c",
  у: "y",
  х: "x",
  χ: "x",
  ѕ: "s",
  һ: "h",
  н: "h",
  к: "k",
  κ: "k",
  м: "m",
  т: "t",
  τ: "t",
  в: "b",
  ј: "j",
  ɡ: "g",
  ℓ: "l",
  ƒ: "f",
  ո: "n",
  զ: "q",
  υ: "u",
  ν: "v",
};

const MULTI_CONFUSABLES: ReadonlyArray<readonly [string, string]> = [
  ["æ", "ae"],
  ["œ", "oe"],
  ["ß", "ss"],
  ["ø", "o"],
  ["ł", "l"],
  ["đ", "d"],
  ["ð", "d"],
  ["þ", "p"],
  ["ŋ", "ng"],
];

const AMBIGUOUS = new Set("1!|¡∣ǀ│");
const LEET: Record<string, string> = {
  "0": "o",
  "@": "a",
  "4": "a",
  "3": "e",
  "€": "e",
  "5": "s",
  $: "s",
  "7": "t",
  "+": "t",
  "8": "b",
};
const SEPARATORS = new Set(" \t\n\r_-.'`’‘·•\u00a0\u200b\u200c\u200d\ufeff,/\\".split(""));
const MAX_AMBIGUOUS = 8;
const MAX_WILDCARDS = 2;

export type UsernameInspection = {
  allowed: boolean;
  message: string | null;
  rule: "staff" | "blocked" | null;
  term: string | null;
};

function digraphs(text: string): string {
  let current = text;
  let previous = "";
  while (previous !== current) {
    previous = current;
    current = current.replace(/ph/g, "f").replace(/ck/g, "k");
  }
  return current;
}

function collapse(text: string): string {
  return text.replace(/(.)\1+/g, "$1");
}

function runPattern(text: string): RegExp {
  let source = "";
  let index = 0;
  while (index < text.length) {
    let end = index + 1;
    while (end < text.length && text[end] === text[index]) end += 1;
    source += `${text[index].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}{${end - index},}`;
    index = end;
  }
  return new RegExp(source);
}

function fold(text: string): string {
  let folded = String(text || "").normalize("NFKC").toLowerCase().normalize("NFKD");
  folded = folded.replace(/[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/g, "");
  for (const [source, target] of MULTI_CONFUSABLES) {
    folded = folded.split(source).join(target);
  }
  let mapped = "";
  for (const ch of folded) mapped += CONFUSABLES[ch] ?? ch;
  return mapped;
}

function tokenize(foldedText: string): string[] {
  const tokens: string[] = [];
  for (const ch of foldedText) {
    if (AMBIGUOUS.has(ch)) {
      tokens.push("~");
      continue;
    }
    if (LEET[ch]) {
      tokens.push(LEET[ch]);
      continue;
    }
    if (ch >= "a" && ch <= "z") {
      tokens.push(ch);
      continue;
    }
    if (SEPARATORS.has(ch) || (ch >= "0" && ch <= "9")) continue;
    const code = ch.codePointAt(0) ?? 0;
    if (code < 128 && ch !== "*" && ch !== "#") continue;
    tokens.push("*");
  }
  return tokens;
}

function lettersOnly(text: string): string {
  let letters = "";
  for (const token of tokenize(fold(text))) {
    if (token === "~" || token === "*") continue;
    letters += token;
  }
  return letters;
}

function capAmbiguous(tokens: string[]): string[] {
  let kept = 0;
  return tokens.map((token) => {
    if (token !== "~") return token;
    kept += 1;
    return kept <= MAX_AMBIGUOUS ? "~" : "i";
  });
}

function expand(tokens: string[], fillWildcards: boolean): string[] {
  const wildcards = tokens.filter((token) => token === "*").length;
  const ambiguous = tokens.filter((token) => token === "~").length;
  const source = ambiguous > MAX_AMBIGUOUS ? capAmbiguous(tokens) : tokens;
  const expandWild = fillWildcards && wildcards > 0 && wildcards <= MAX_WILDCARDS;

  const walk = (input: string[], index: number, fill: boolean, prefix: string, out: string[]) => {
    if (index === input.length) {
      out.push(prefix);
      return;
    }
    const token = input[index];
    if (token === "~") {
      walk(input, index + 1, fill, `${prefix}i`, out);
      walk(input, index + 1, fill, `${prefix}l`, out);
      return;
    }
    if (token === "*") {
      if (!fill) {
        walk(input, index + 1, fill, prefix, out);
        return;
      }
      for (const letter of "abcdefghijklmnopqrstuvwxyz") {
        walk(input, index + 1, fill, prefix + letter, out);
      }
      return;
    }
    walk(input, index + 1, fill, prefix + token, out);
  };

  const collect = (input: string[], fill: boolean) => {
    const out: string[] = [];
    walk(input, 0, fill, "", out);
    return out;
  };

  if (expandWild) {
    const stripped = expand(
      source.filter((token) => token !== "*"),
      false
    );
    return [...new Set([...stripped, ...collect(source, true)])];
  }
  return [...new Set(collect(source, false))];
}

function candidatesFor(name: string): string[] {
  return expand(tokenize(fold(name)), true).map(digraphs);
}

function compileTerms(terms: readonly string[]): Array<[string, RegExp]> {
  const compiled: Array<[string, RegExp]> = [];
  const seen = new Set<string>();
  for (const raw of terms) {
    const term = String(raw || "").trim().toLowerCase();
    if (!term) continue;
    const normalized = digraphs(lettersOnly(term));
    if (normalized.length < 3 || seen.has(normalized)) continue;
    seen.add(normalized);
    compiled.push([term, runPattern(normalized)]);
  }
  compiled.sort((a, b) => b[0].length - a[0].length || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return compiled;
}

const BLOCKED = compileTerms(WORDS.blocked);
const ALLOW = compileTerms(WORDS.allow);

export function resolveStaffNames(override?: readonly string[] | null): string[] {
  if (override) {
    return override.map((item) => String(item).trim().toLowerCase()).filter(Boolean);
  }
  const raw =
    typeof process !== "undefined" && process.env
      ? process.env.EXPO_PUBLIC_USERNAME_STAFF_NAMES
      : undefined;
  if (raw == null) return WORDS.staff.map((item) => item.toLowerCase());
  return raw.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
}

function masked(text: string, allowTerms: Array<[string, RegExp]>): string {
  const chars = text.split("");
  for (const [, pattern] of allowTerms) {
    for (const match of text.matchAll(new RegExp(pattern.source, "g"))) {
      const start = match.index ?? 0;
      for (let index = start; index < start + match[0].length; index += 1) {
        chars[index] = " ";
      }
    }
  }
  return chars.join("");
}

function blockedHit(text: string): string | null {
  const hidden = masked(text, ALLOW);
  for (const [term, pattern] of BLOCKED) {
    if (pattern.test(hidden)) return term;
  }
  return null;
}

export function inspectUsername(
  name: string,
  staffNames?: readonly string[] | null
): UsernameInspection {
  const names = candidatesFor(name);
  if (!names.length) {
    return { allowed: true, message: null, rule: null, term: null };
  }

  const staffTargets = new Map<string, string>();
  for (const item of resolveStaffNames(staffNames)) {
    staffTargets.set(collapse(digraphs(lettersOnly(item))), item);
  }
  for (const candidate of names) {
    const term = staffTargets.get(collapse(candidate));
    if (term) {
      return {
        allowed: false,
        message: USERNAME_REJECTED_MESSAGE,
        rule: "staff",
        term,
      };
    }
  }

  for (const candidate of names) {
    const term = blockedHit(candidate);
    if (term) {
      return {
        allowed: false,
        message: USERNAME_REJECTED_MESSAGE,
        rule: "blocked",
        term,
      };
    }
  }
  return { allowed: true, message: null, rule: null, term: null };
}

export function isUsernameAllowed(
  name: string,
  staffNames?: readonly string[] | null
): boolean {
  return inspectUsername(name, staffNames).allowed;
}

export function usernameRejection(
  name: string,
  staffNames?: readonly string[] | null
): string | null {
  return inspectUsername(name, staffNames).message;
}
