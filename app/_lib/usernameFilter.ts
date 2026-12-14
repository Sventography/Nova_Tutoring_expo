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
// Staff names are rejected when a separator-delimited part is that word
// (nova_x, nova.support), including a plural s (mods), digits, or a short
// affix. A longer name that only contains the letters (Novak, Modesto)
// stays allowed. Set EXPO_PUBLIC_USERNAME_STAFF_NAMES to a comma-separated
// list to replace the default. An empty value turns the staff rule off.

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

function applyRepeated(text: string, pattern: RegExp, replacement: string): string {
  let current = text;
  let previous = "";
  while (previous !== current) {
    previous = current;
    current = current.replace(pattern, replacement);
  }
  return current;
}

function phOnly(text: string): string {
  return applyRepeated(text, /ph/g, "f");
}

function ckOnly(text: string): string {
  return applyRepeated(text, /ck/g, "k");
}

function digraphs(text: string): string {
  return ckOnly(phOnly(text));
}

function collapse(text: string): string {
  return text.replace(/(.)\1+/g, "$1");
}

function runPattern(text: string, exact = false): RegExp {
  let source = "";
  let index = 0;
  while (index < text.length) {
    let end = index + 1;
    while (end < text.length && text[end] === text[index]) end += 1;
    const count = end - index;
    const quantifier = exact ? `{${count}}` : `{${count},}?`;
    source += `${text[index].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${quantifier}`;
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
    if (ch === "6") {
      tokens.push("^");
      continue;
    }
    if (ch === "9") {
      tokens.push("g");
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
    if (token === "~" || token === "^" || token === "*") continue;
    letters += token;
  }
  return letters;
}

function capMarker(tokens: string[], marker: string, limit: number, fallback: string): string[] {
  let kept = 0;
  return tokens.map((token) => {
    if (token !== marker) return token;
    kept += 1;
    return kept <= limit ? marker : fallback;
  });
}

function expand(tokens: string[], fillWildcards: boolean): string[] {
  const wildcards = tokens.filter((token) => token === "*").length;
  let source = tokens;
  if (source.filter((token) => token === "~").length > MAX_AMBIGUOUS) {
    source = capMarker(source, "~", MAX_AMBIGUOUS, "i");
  }
  if (source.filter((token) => token === "^").length > MAX_AMBIGUOUS) {
    source = capMarker(source, "^", MAX_AMBIGUOUS, "g");
  }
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
    if (token === "^") {
      walk(input, index + 1, fill, `${prefix}g`, out);
      walk(input, index + 1, fill, `${prefix}b`, out);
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

function boundaryForm(text: string): string {
  if (!text.includes("ph")) return text;
  const spans: Array<[number, number]> = [];
  for (const [, pattern] of BLOCKED) {
    spans.push(...tightSpans(matchSpans(text, pattern)));
  }
  let out = "";
  for (let index = 0; index < text.length; ) {
    if (text.startsWith("ph", index)) {
      const onBoundary =
        spans.some(([, end]) => end === index + 1) ||
        spans.some(([start, end]) => start === index + 1 && end === text.length);
      out += onBoundary ? "ph" : "f";
      index += 2;
      continue;
    }
    out += text[index];
    index += 1;
  }
  return out;
}

function candidatesFor(name: string): string[] {
  const found: string[] = [];
  for (const item of expand(tokenize(fold(name)), true)) {
    const boundary = boundaryForm(item);
    found.push(boundary);
    const preCk = phOnly(item);
    if (preCk !== boundary) found.push(preCk);
    const postCk = ckOnly(preCk);
    if (postCk !== preCk && postCk !== boundary) found.push(postCk);
  }
  return [...new Set(found)];
}

const STAFF_AFFIXES = ["official", "staff", "team", "real", "bot", "the", "hq"];

function staffCore(name: string): string {
  const pieces: Array<[string, string]> = [];
  for (const ch of fold(name)) {
    if (SEPARATORS.has(ch)) continue;
    const code = ch.codePointAt(0) ?? 0;
    if (code < 32 || (code >= 0x200b && code <= 0x200d) || code === 0xfeff) continue;
    if (ch === "0") {
      pieces.push(["D", "o"]);
      continue;
    }
    if ((ch >= "0" && ch <= "9") || AMBIGUOUS.has(ch)) {
      const mapped: Record<string, string> = {
        "1": "i",
        "!": "i",
        "|": "i",
        "¡": "i",
        "∣": "i",
        "ǀ": "i",
        "│": "i",
        "2": "",
        "3": "e",
        "4": "a",
        "5": "s",
        "6": "g",
        "7": "t",
        "8": "b",
        "9": "g",
      };
      pieces.push(["D", mapped[ch] ?? ""]);
      continue;
    }
    if (LEET[ch]) {
      pieces.push(["L", LEET[ch]]);
      continue;
    }
    if (ch >= "a" && ch <= "z") pieces.push(["L", ch]);
  }
  while (pieces.length && pieces[0][0] === "D") pieces.shift();
  while (pieces.length && pieces[pieces.length - 1][0] === "D") pieces.pop();
  let letters = pieces.map(([, value]) => value).join("");
  let changed = true;
  while (changed && letters) {
    changed = false;
    for (const affix of STAFF_AFFIXES) {
      if (letters.startsWith(affix) && letters.length > affix.length) {
        letters = letters.slice(affix.length);
        changed = true;
        break;
      }
      if (letters.endsWith(affix) && letters.length > affix.length) {
        letters = letters.slice(0, -affix.length);
        changed = true;
        break;
      }
    }
  }
  return letters;
}

function isFormatOrSpace(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  if (code < 32 || code === 0xfeff || (code >= 0x200b && code <= 0x200d)) return true;
  return /\p{Cf}|\p{Cc}|\p{Z}/u.test(ch);
}

function staffSegments(name: string): string[] {
  const parts: string[] = [];
  let buf = "";
  const flush = () => {
    if (buf) {
      parts.push(buf);
      buf = "";
    }
  };
  for (const ch of fold(name)) {
    if (SEPARATORS.has(ch) || isFormatOrSpace(ch)) {
      flush();
      continue;
    }
    if (ch === "0") {
      buf += "o";
      continue;
    }
    if ((ch >= "0" && ch <= "9") || AMBIGUOUS.has(ch)) {
      const mapped: Record<string, string> = {
        "1": "i",
        "!": "i",
        "|": "i",
        "¡": "i",
        "∣": "i",
        "ǀ": "i",
        "│": "i",
        "2": "",
        "3": "e",
        "4": "a",
        "5": "s",
        "6": "g",
        "7": "t",
        "8": "b",
        "9": "g",
      };
      buf += mapped[ch] ?? "";
      continue;
    }
    if (LEET[ch]) {
      buf += LEET[ch];
      continue;
    }
    if (ch >= "a" && ch <= "z") {
      buf += ch;
      continue;
    }
    if (/\p{P}/u.test(ch)) flush();
  }
  flush();
  return parts;
}

function staffMatch(name: string, selected: readonly string[]): string | null {
  const selectedSet = new Set(selected);
  for (const part of staffSegments(name)) {
    if (selectedSet.has(part)) return part;
    const stem = part.replace(/s+$/, "");
    if (stem && stem !== part && selectedSet.has(stem)) return stem;
  }
  const core = staffCore(name);
  for (const item of selected) {
    if (core === item) return item;
    const extra = core.slice(item.length);
    if (core.startsWith(item) && extra && [...extra].every((ch) => ch === item[item.length - 1])) {
      return item;
    }
  }
  return null;
}

function normalizedForms(term: string): string[] {
  const letters = lettersOnly(term);
  if (letters.length < 3) return [];
  const forms = [phOnly(letters)];
  const folded = ckOnly(forms[0]);
  if (folded.length >= 3 && folded !== forms[0]) forms.push(folded);
  return forms.filter((form) => form.length >= 3);
}

function compileTerms(terms: readonly string[], exactTerms?: ReadonlySet<string>): Array<[string, RegExp]> {
  const compiled: Array<[string, RegExp]> = [];
  const seen = new Set<string>();
  for (const raw of terms) {
    const term = String(raw || "").trim().toLowerCase();
    if (!term) continue;
    const letters = lettersOnly(term);
    if (letters.length < 3) continue;
    const forms = [phOnly(letters)];
    const folded = ckOnly(forms[0]);
    if (folded.length >= 3 && folded !== forms[0]) forms.push(folded);
    for (const normalized of forms) {
      if (normalized.length < 3 || seen.has(normalized)) continue;
      seen.add(normalized);
      compiled.push([term, runPattern(normalized, exactTerms?.has(term) ?? false)]);
    }
  }
  compiled.sort((a, b) => b[0].length - a[0].length || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return compiled;
}

const BLOCKED_FORMS = new Set(WORDS.blocked.flatMap((term) => normalizedForms(term)));
const EXACT_ALLOW = new Set(
  WORDS.allow.flatMap((term) => normalizedForms(term)).filter((form) => BLOCKED_FORMS.has(form)),
);
const BLOCKED = compileTerms(WORDS.blocked);
const ALLOW = compileTerms(
  WORDS.allow.filter((term) => !normalizedForms(term).some((form) => BLOCKED_FORMS.has(form))),
  new Set(["nikaniki"]),
);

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

function matchSpans(text: string, pattern: RegExp): Array<[number, number]> {
  const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
  const re = new RegExp(pattern.source, flags);
  const found: Array<[number, number]> = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    if (match[0].length === 0) {
      re.lastIndex += 1;
      continue;
    }
    found.push([match.index, match.index + match[0].length]);
    re.lastIndex = match.index + 1;
  }
  return found;
}

function tightSpans(spans: Array<[number, number]>): Array<[number, number]> {
  return spans.filter(
    ([start, end]) =>
      !spans.some(
        ([otherStart, otherEnd]) =>
          (otherStart !== start || otherEnd !== end) && start <= otherStart && otherEnd <= end,
      ),
  );
}

function spansOverlap(left: [number, number], right: [number, number]): boolean {
  return left[0] < right[1] && right[0] < left[1];
}

function spanContains(outer: [number, number], inner: [number, number]): boolean {
  return outer[0] <= inner[0] && inner[1] <= outer[1];
}

function blockedHit(text: string): string | null {
  const blocked: Array<[number, number, string]> = [];
  for (const [term, pattern] of BLOCKED) {
    for (const [start, end] of tightSpans(matchSpans(text, pattern))) {
      blocked.push([start, end, term]);
    }
  }
  if (!blocked.length) return null;
  const allowed: Array<[number, number]> = [];
  for (const [, pattern] of ALLOW) {
    allowed.push(...tightSpans(matchSpans(text, pattern)));
  }
  const valid: Array<[number, number]> = [];
  allowed.forEach((span, index) => {
    const blockedOk = blocked.every(
      ([start, end]) => !spansOverlap(span, [start, end]) || spanContains(span, [start, end]),
    );
    const allowOk = allowed.every((other, otherIndex) => {
      if (otherIndex === index) return true;
      return !spansOverlap(span, other) || spanContains(span, other) || spanContains(other, span);
    });
    if (blockedOk && allowOk) valid.push(span);
  });
  for (const [start, end, term] of blocked) {
    if (!valid.some((span) => spanContains(span, [start, end]))) return term;
  }
  return null;
}

export function inspectUsername(
  name: string,
  staffNames?: readonly string[] | null
): UsernameInspection {
  const selectedStaff = resolveStaffNames(staffNames);
  const staffTargets = new Map<string, string>();
  for (const item of selectedStaff) {
    if (lettersOnly(item).length >= 4) {
      staffTargets.set(collapse(digraphs(lettersOnly(item))), item);
    }
  }
  const staffTerm = staffMatch(name, selectedStaff);
  if (staffTerm) {
    return {
      allowed: false,
      message: USERNAME_REJECTED_MESSAGE,
      rule: "staff",
      term: staffTerm,
    };
  }

  const names = candidatesFor(name);
  if (!names.length) {
    return { allowed: true, message: null, rule: null, term: null };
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
    if (EXACT_ALLOW.has(candidate)) continue;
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
