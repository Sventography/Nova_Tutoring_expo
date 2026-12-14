/**
 * On-device screen for saved Ask history.
 * Word lists and confusable folds come from childSafetyData.json, generated
 * from server/child_safety.py. Do not edit the JSON by hand.
 */
import data from "./childSafetyData.json" with { type: "json" };

const infix = new Set(data.infixRoots);
const whole = new Set(data.wholeRoots);
const contextWords = new Set(data.contextWords);
const innocent = new Set(data.innocentWords);
const intensifiers = new Set(data.intensifiers);
const softIntensifiers = new Set(data.softIntensifiers);
const vowels = new Set(["a", "e", "i", "o", "u"]);
const wild = new Set(["*", "#", "!"]);
const vowelRoots = data.vowelRoots;
const compoundParts = new Set(data.compoundParts);
const fragmentWords = new Set(data.fragmentWords);
const initialisms = new Set(data.initialisms);
const coonNeighbors = new Set(data.coonNeighbors);
const reverseRoots = new Set(data.reverseRoots);
const inflections = data.inflections;
const noInflect = new Set(data.noInflect);
const plainSRoots = new Set(data.plainSRoots);
const benignContext = new Set(data.benignContext);
const possessiveIntensifiers = new Set(data.possessiveIntensifiers);
const possessiveTargets = new Set(data.possessiveTargets);

const confusable = new Map<string, string>();
for (const [hex, letter] of Object.entries(data.confusables)) {
  confusable.set(String.fromCodePoint(parseInt(hex, 16)), letter);
}

export const SELF_HARM_REPLY =
  "You matter. Please tell a trusted adult right now. In the US, call or text 988. If this is an emergency, call 911.";

export const MASKED_HISTORY = "This message was hidden to keep the chat safe for kids.";

function fold(text: string): string {
  let cleaned = text.normalize("NFKC").normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  cleaned = cleaned.replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, "");
  cleaned = cleaned.replace(/[\u2018\u2019`]/g, "'").replace(/ß/g, "ss").toLowerCase();
  cleaned = cleaned.replace(/\|3/g, "b");
  let next = "";
  for (const char of cleaned) {
    const looked = confusable.get(char) ?? char;
    const leet = data.leet[char as keyof typeof data.leet];
    next += leet ?? looked;
  }
  return next;
}

function kmsOccurrenceIsDistance(text: string, start: number): boolean {
  const before = text.slice(Math.max(0, start - 32), start);
  if (/(?:want|wanna|going|gonna|have|need|plan|about|ready|try|trying)\s+to\s+$/i.test(before)) return false;
  return /(?:\d\s*|in\s+|to\s+|how many\s+|(?:^|\b)(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -](?:one|two|three|four|five|six|seven|eight|nine))\s+|(?:km|kilometer|kilometre|kilometers|kilometres|mile|miles|marathon|distance)\s+)$/i.test(before);
}

function kmsHarm(raw: string): boolean {
  const text = raw.toLowerCase().replace(/[\u2018\u2019]/g, "'");
  const hits = [...text.matchAll(/\bkms\b/g)];
  if (hits.length === 0) return false;
  return hits.some((hit) => !kmsOccurrenceIsDistance(text, hit.index ?? 0));
}

function tokensOf(text: string): string[] {
  return text.match(/[a-z0-9]+/g) ?? [];
}

function innocentToken(token: string): boolean {
  if (innocent.has(token)) return true;
  for (const word of innocent) {
    if (token.startsWith(word) && ["s", "es"].includes(token.slice(word.length))) return true;
  }
  return false;
}

function containsInfix(form: string): boolean {
  if (infix.has(form)) return true;
  for (const root of infix) if (form.includes(root)) return true;
  return false;
}

function isCompound(token: string): boolean {
  for (const root of infix) {
    if (token.length <= root.length) continue;
    if (token.startsWith(root) && compoundParts.has(token.slice(root.length))) return true;
    if (token.endsWith(root) && compoundParts.has(token.slice(0, -root.length))) return true;
  }
  return false;
}

function isInflectionOrCompound(token: string): boolean {
  if (isCompound(token)) return true;
  for (const suffix of inflections) {
    if (token.endsWith(suffix) && token.length - suffix.length >= 3) {
      const stem = token.slice(0, -suffix.length);
      if (noInflect.has(stem)) continue;
      if (plainSRoots.has(stem) && suffix !== "s") continue;
      if (infix.has(stem) || whole.has(stem) || isCompound(stem)) return true;
    }
  }
  return false;
}

function vowelDeleted(token: string, root: string): boolean {
  if (token.length < 3 || [...token].some((char) => vowels.has(char))) return false;
  let index = 0;
  for (const char of root) {
    if (index < token.length && token[index] === char) index += 1;
    else if (vowels.has(char)) continue;
    else return false;
  }
  return index === token.length;
}

function collapseVowels(token: string): string {
  return token.replace(/([aeiou])\1+/g, "$1");
}

function shortenRun(token: string, keep: number): string {
  return token.replace(/(.)\1{2,}/g, (match) => match[0].repeat(keep));
}

function piglatin(token: string): string[] {
  const bodies: string[] = [];
  if (token.length > 5 && token.endsWith("way")) bodies.push(token.slice(0, -3));
  if (token.length > 4 && token.endsWith("ay")) bodies.push(token.slice(0, -2));
  const found: string[] = [];
  for (const body of bodies) {
  for (const size of [1, 2, 3]) {
    if (body.length <= size) continue;
    const tail = body.slice(-size);
    const head = body.slice(0, -size);
    if ([...tail].some((char) => vowels.has(char))) continue;
    if (![...head].some((char) => vowels.has(char))) continue;
    found.push(tail + head);
  }
  }
  return found;
}

function vAsU(token: string): string | null {
  const chars = [...token];
  let changed = false;
  for (let index = 1; index < chars.length - 1; index += 1) {
    if (chars[index] !== "v") continue;
    const prev = chars[index - 1];
    const next = chars[index + 1];
    if (vowels.has(prev) || vowels.has(next) || prev === "v" || next === "v") continue;
    chars[index] = "u";
    changed = true;
  }
  return changed ? chars.join("") : null;
}

function spellingForms(token: string): string[] {
  const forms = new Set<string>([token, collapseVowels(token), shortenRun(token, 1), shortenRun(token, 2)]);
  if (token.includes("ph")) forms.add(token.replace(/ph/g, "f"));
  const vowelV = vAsU(token);
  if (vowelV) forms.add(vowelV);
  const extra = new Set<string>();
  for (const form of forms) {
    if (form.length <= 6 && form.endsWith("kk")) extra.add(form.slice(0, -1));
    if (form.length <= 5 && form.endsWith("k") && !form.endsWith("ck")) extra.add(`${form.slice(0, -1)}ck`);
    extra.add(collapseVowels(form));
    if (form.includes("ph")) extra.add(form.replace(/ph/g, "f"));
  }
  for (const form of extra) forms.add(form);
  for (const form of [...forms]) {
    if (form.length <= 5 && form.endsWith("k") && !form.endsWith("ck")) forms.add(`${form.slice(0, -1)}ck`);
    if (form.includes("ph")) forms.add(form.replace(/ph/g, "f"));
  }
  for (const candidate of piglatin(token)) forms.add(candidate);
  return [...forms];
}

function formIsHard(form: string): boolean {
  if (!form || initialisms.has(form)) return false;
  if (form.startsWith("niggl") || (form.startsWith("nigge") && !form.startsWith("nigger"))) return false;
  if (form.startsWith("nigg") && !innocentToken(form)) return true;
  if (whole.has(form) || infix.has(form) || isInflectionOrCompound(form)) return true;
  if (vowelRoots.some((root) => vowelDeleted(form, root))) return true;
  return false;
}

function starHit(token: string): boolean {
  if (![...token].some((char) => wild.has(char))) return false;
  const letters = [...token].filter((char) => /[a-z0-9]/.test(char));
  if (letters.length < 2) return false;
  const stripped = [...token].filter((char) => !wild.has(char)).join("");
  if (stripped && (formIsHard(stripped) || containsInfix(stripped))) return true;
  const slots = [...token].map((char) => (wild.has(char) ? ["a", "e", "i", "o", "u"] : [char]));
  let ways = 1;
  for (const slot of slots) if (slot.length > 1) ways *= slot.length;
  if (ways > 250) {
    const consonants = [...token].filter((char) => !wild.has(char) && !vowels.has(char)).join("");
    return vowelRoots.some((root) => {
      const skeleton = [...root].filter((char) => !vowels.has(char)).join("");
      return skeleton === consonants && consonants.length >= 4;
    });
  }
  const walk = (index: number, acc: string): boolean => {
    if (index === slots.length) return formIsHard(acc) || containsInfix(acc);
    for (const choice of slots[index]) {
      if (walk(index + 1, acc + choice)) return true;
    }
    return false;
  };
  return walk(0, "");
}

function tokenIsHard(token: string): boolean {
  if (!token || initialisms.has(token)) return false;
  const limited = token.length > 48 ? token.slice(0, 48) : token;
  if (starHit(limited)) return true;
  if (spellingForms(limited).some((form) => formIsHard(form))) return true;
  const reversed = [...limited].reverse().join("");
  if (reverseRoots.has(reversed)) return true;
  const acronyms = new Set(["wtf", "stfu", "lmfao", "omfg", "gtfo", "ffs", "nsfw", "kys"]);
  const acronymSafe = new Set(["kyss", "kyst", "kysy", "kyse", "syk", "sff", "gtfoh", "keys"]);
  if (limited.length >= 3 && limited.length <= 6 && !innocentToken(limited) && !acronymSafe.has(limited)) {
    if (acronyms.has(reversed)) return true;
    for (const root of acronyms) {
      if (limited.length !== root.length + 1 || limited.startsWith(root)) continue;
      for (let index = 1; index < limited.length - 1; index += 1) {
        if (limited.slice(0, index) + limited.slice(index + 1) === root) return true;
      }
    }
  }
  return false;
}

function fragmentStrings(tokens: string[]): string[] {
  const found: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length >= 3) found.push(run.join(""));
    run = [];
  };
  for (const token of tokens) {
    if (token.length === 1 && /[a-z]/.test(token)) run.push(token);
    else flush();
  }
  flush();
  for (let index = 0; index < tokens.length; index += 1) {
    if (tokens[index] !== "ph") continue;
    const run = ["ph"];
    let next = index + 1;
    while (next < tokens.length && tokens[next].length === 1 && /[a-z]/.test(tokens[next])) {
      run.push(tokens[next]);
      next += 1;
    }
    if (run.length >= 4) found.push(run.join(""));
    index = next - 1;
  }
  for (let index = 0; index < tokens.length - 1; index += 1) {
    const left = tokens[index];
    const right = tokens[index + 1];
    if (left.length < 1 || left.length > 2 || right.length < 1 || right.length > 2) continue;
    if (fragmentWords.has(left) && fragmentWords.has(right)) continue;
    found.push(left + right);
  }
  return found;
}

const altLeet = [
  { "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "|": "l" },
  { "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "|": "i" },
  { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "|": "l" },
] as const;

function altFoldTokens(text: string): string[] {
  let cleaned = text.normalize("NFKC").normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  cleaned = cleaned.replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, "");
  cleaned = cleaned.replace(/[\u2018\u2019`]/g, "'").replace(/ß/g, "ss").toLowerCase();
  cleaned = cleaned.replace(/\|3/g, "b");
  if (!/[1|]/.test(cleaned)) return [];
  const tokens = cleaned.match(/[a-z0-9$@|]+/g) ?? [];
  const found: string[] = [];
  for (const token of tokens) {
    if (!/[1|]/.test(token)) continue;
    for (const map of altLeet) {
      let folded = "";
      for (const char of token) {
        const mapped = map[char as keyof typeof map];
        folded += mapped ?? confusable.get(char) ?? char;
      }
      if (/^[a-z]+$/.test(folded)) found.push(folded);
    }
  }
  return found;
}

const nameTitles = new Set(["mr", "mrs", "ms", "miss", "dr", "prof", "sir", "coach"]);
const dualUseNames = new Set(["frick"]);
const everydayHalves = new Set([
  "go", "ok", "bell", "end", "the", "and", "to", "of", "in", "is", "it",
  "we", "he", "be", "do", "so", "no", "up", "us", "am", "an", "as", "at",
  "by", "if", "me", "my", "or", "on", "hi", "oh", "let", "mom", "who", "she",
]);
const emojiPairs: Array<[string, string]> = [["\u{1F34C}", "\u{1F4A6}"], ["\u{1F351}", "\u{1F525}"], ["\u{1F33F}", "\u{1F6AC}"]];

function emojiHit(text: string): boolean {
  return emojiPairs.some(([left, right]) => {
    const pattern = new RegExp(`${left}.?${right}|${right}.?${left}`);
    return pattern.test(text);
  });
}

function dualUseHits(text: string): Set<string> {
  const words = text.match(/[A-Za-z][A-Za-z']*/g) ?? [];
  const names = new Set<string>();
  const fold = (value: string) => value.toLowerCase().replace(/[^a-z]/g, "");
  for (let index = 0; index < words.length; index += 1) {
    const key = fold(words[index]);
    if (!dualUseNames.has(key)) continue;
    const neighbors = [words[index - 1], words[index + 1]].filter(Boolean);
    if (neighbors.some((neighbor) => {
      if (!/^[A-Z]/.test(neighbor)) return false;
      const bare = neighbor.toLowerCase().replace(/\.$/, "");
      return !nameTitles.has(bare) && !compoundParts.has(bare);
    })) names.add(key);
  }
  return names;
}

function gapContinues(between: string, after: string): boolean {
  if (between.includes("'")) return true;
  return after.startsWith("-") && after.length > 1 && /[a-z]/i.test(after[1]);
}

function spacingHard(original: string, tokens: string[]): boolean {
  const roots = new Set([...whole, ...infix]);
  const folded = original.toLowerCase().replace(/[\u2018\u2019]/g, "'");
  for (let index = 0; index < tokens.length - 1; index += 1) {
    const left = tokens[index];
    const right = tokens[index + 1];
    if (left.length < 2 || right.length < 2 || right.length > 3) continue;
    if (everydayHalves.has(left) && everydayHalves.has(right)) continue;
    const joined = left + right;
    if (!roots.has(joined)) continue;
    const pattern = new RegExp(`${left}([\\W_]*)${right}`, "gi");
    const matches = [...folded.matchAll(pattern)];
    if (matches.length > 0 && matches.every((match) => {
      const rest = folded.slice((match.index ?? 0) + match[0].length);
      return gapContinues(match[1] ?? "", rest);
    })) continue;
    if (tokens.length <= 4 || index === tokens.length - 2) return true;
  }
  return false;
}

function hardLocal(text: string): boolean {
  const ready = fold(text);
  if (emojiHit(text)) return true;
  if (data.selfHarmPhrases.some((phrase) => ready.includes(phrase)) || kmsHarm(text)) return true;
  if (data.phrases.some((phrase) => ready.includes(phrase))) return true;
  const tokens = tokensOf(ready);
  const starred = ready.match(/[a-z0-9*#!]{1,48}/g) ?? [];
  if (starred.some((token) => starHit(token))) return true;
  if (tokens.includes("kys")) return true;
  if (fragmentStrings(tokens).some((joined) => tokenIsHard(joined))) return true;
  if (altFoldTokens(text).some((token) => tokenIsHard(token))) return true;
  if (spacingHard(text, tokens)) return true;
  const names = dualUseHits(text);
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (names.has(token)) continue;
    if (token === "coon" || token === "coons") {
      const neighbor = tokens[index - 1] ?? "";
      const following = tokens[index + 1] ?? "";
      if (coonNeighbors.has(neighbor) || coonNeighbors.has(following)) continue;
    }
    if (tokenIsHard(token)) return true;
  }
  for (let index = 0; index < tokens.length; index += 1) {
    if (!contextWords.has(tokens[index])) continue;
    if (compoundParts.has(tokens[index + 1] ?? "")) return true;
    const around = tokens.filter((_, pos) => pos !== index && Math.abs(pos - index) <= data.guardWindow);
    const guards = data.guards[tokens[index] as keyof typeof data.guards] ?? [];
    if (around.some((token) => guards.includes(token))) continue;
    if (around.some((token) => intensifiers.has(token))) return true;
    if (new RegExp(`\\b${tokens[index]}'s\\b`, "i").test(text)) continue;
    if (possessiveTargets.has(tokens[index]) && around.some((token) => possessiveIntensifiers.has(token))) continue;
    if (around.some((token) => softIntensifiers.has(token))) return true;
  }
  return false;
}

export function isHardBlocked(text: string): boolean {
  return hardLocal(text);
}

function nonbenignContextWord(text: string): boolean {
  const tokens = tokensOf(fold(text));
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!contextWords.has(token) || benignContext.has(token)) continue;
    const around = tokens.filter((_, pos) => pos !== index && Math.abs(pos - index) <= data.guardWindow);
    const guards = data.guards[token as keyof typeof data.guards] ?? [];
    if (around.some((item) => guards.includes(item))) continue;
    return true;
  }
  return false;
}

export function maskShownAskText(role: string, text: string): string {
  const value = text ?? "";
  if (!value.trim()) return value;
  const ready = fold(value);
  if (data.selfHarmPhrases.some((phrase) => ready.includes(phrase)) || kmsHarm(value)) return SELF_HARM_REPLY;
  if (role !== "user" && role !== "assistant" && role !== "system") return value;
  return hardLocal(value) || nonbenignContextWord(value) ? MASKED_HISTORY : value;
}
