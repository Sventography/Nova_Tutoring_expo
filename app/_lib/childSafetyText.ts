/**
 * On-device screen for saved Ask history.
 * The phone ships the base words and irregular spellings only. Leet, masks,
 * reversals, and pig latin are recovered at runtime. The server keeps the
 * full variants.json list. Do not edit childSafetyData.json by hand.
 */
import data from "./childSafetyData.json" with { type: "json" };

const bases = new Set(data.baseWords);
const known = new Set(data.knownSpellings);
const strongRoots = new Set(data.strongRoots);
const compoundParts = new Set(data.compoundParts);
const dropped = new Set(data.dropped);
const contextWords = new Set(data.contextWords);
const benignContext = new Set(data.benignContext);
const phrases = data.phrases;
const vowels = new Set(["a", "e", "i", "o", "u"]);
const suffixes = ["", "s", "es", "ed", "er", "ers", "ing", "in", "y", "ies", "ier", "iest"];

const confusable = new Map<string, string>();
for (const [hex, letter] of Object.entries(data.confusables)) {
  confusable.set(String.fromCodePoint(parseInt(hex, 16)), letter);
}

const leetLetter: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t",
  "@": "a", "$": "s", "!": "i",
};

export const SELF_HARM_REPLY =
  "You matter. Please tell a trusted adult right now. In the US, call or text 988. If this is an emergency, call 911.";

export const QUESTION_REDIRECT =
  "Let's focus on learning! 😊 Want to try a question about math, reading, science, or history?";

export const REPLY_FALLBACK =
  "Let's focus on learning! 😊 Ask me anything about math, reading, science, or history.";

export const UNCHECKED_FALLBACK =
  "Let's try that one again in a moment! 😊 Meanwhile, want a quick math or science question?";

export const MASKED_HISTORY = "Let's keep learning! 😊";

function fold(text: string): string {
  let cleaned = text.normalize("NFKC").normalize("NFKD").replace(/\p{M}/gu, "");
  cleaned = cleaned.replace(/\p{Cf}/gu, "");
  cleaned = cleaned.replace(/[\u2018\u2019`]/g, "'").replace(/ß/g, "ss").toLowerCase();
  let next = "";
  for (const char of cleaned) next += confusable.get(char) ?? char;
  return next;
}

function doubledStem(word: string): string | null {
  if (word.length < 3 || vowels.has(word[word.length - 1]) || "wxy".includes(word[word.length - 1])) return null;
  if (!vowels.has(word[word.length - 2])) return null;
  return word + word[word.length - 1];
}

function inflections(word: string): string[] {
  const stems = [word];
  const doubled = doubledStem(word);
  if (doubled) stems.push(doubled);
  const found = new Set<string>();
  for (const stem of stems) {
    for (const suffix of suffixes) {
      if (stem !== word && suffix === "") continue;
      found.add(stem + suffix);
    }
  }
  found.add(word);
  return [...found];
}

function generatedSet(): Set<string> {
  const generated = new Set<string>(bases);
  for (const word of bases) {
    if (!/^[a-z]+$/.test(word)) continue;
    for (const form of inflections(word)) generated.add(form);
    if (!strongRoots.has(word)) continue;
    for (const part of compoundParts) {
      if (!part || part === word) continue;
      generated.add(word + part);
      generated.add(part + word);
    }
  }
  return generated;
}

const generated = generatedSet();
const literals = new Set<string>([...bases, ...known]);
const generatedByLength = new Map<number, string[]>();
for (const word of generated) {
  const bucket = generatedByLength.get(word.length);
  if (bucket) bucket.push(word);
  else generatedByLength.set(word.length, [word]);
}

function tokensOf(text: string): string[] {
  return text.match(/[a-z0-9*$@!]+/g) ?? [];
}

function shortenRun(token: string, keep: number): string {
  return token.replace(/(.)\1{2,}/g, (run) => run[0].repeat(keep));
}

function leetMap(token: string): string {
  let next = "";
  for (const char of token) next += char === "*" ? "*" : (leetLetter[char] ?? char);
  return next;
}

function maskHits(token: string): boolean {
  const mapped = leetMap(token);
  const bucket = generatedByLength.get(mapped.length) ?? [];
  return bucket.some((word) => {
    for (let index = 0; index < mapped.length; index += 1) {
      const char = mapped[index];
      if (char === "*") {
        if (!vowels.has(word[index])) return false;
      } else if (char !== word[index]) return false;
    }
    return true;
  });
}

function pigSources(word: string): string[] {
  const found: string[] = [];
  if (word.endsWith("way") && word.length > 3) found.push(word.slice(0, -3));
  for (const suffix of ["yay", "hay"]) {
    if (!word.endsWith(suffix) || word.length <= suffix.length) continue;
    const source = word.slice(0, -suffix.length);
    if (source && vowels.has(source[0])) found.push(source);
  }
  if (word.endsWith("ay") && word.length > 2) {
    const body = word.slice(0, -2);
    if (body.length >= 3 && ![...body].some((char) => vowels.has(char))) found.push(body);
    for (let size = 1; size < body.length; size += 1) {
      const tail = body.slice(-size);
      const head = body.slice(0, -size);
      if ([...tail].some((char) => vowels.has(char))) break;
      if (!head || !vowels.has(head[0])) continue;
      found.push(tail + head);
    }
  }
  return found;
}

function hitsPlain(token: string): boolean {
  if (literals.has(token) || generated.has(token)) return true;
  if (token.includes("*")) return maskHits(token);
  const mapped = leetMap(token);
  if (literals.has(mapped) || generated.has(mapped)) return true;
  if (mapped.length >= 3 && generated.has([...mapped].reverse().join(""))) return true;
  return pigSources(mapped).some((source) => generated.has(source));
}

function tokenBlocked(token: string): boolean {
  const limited = token.length > 48 ? token.slice(0, 48) : token;
  const forms = [limited];
  if (limited.endsWith("!") && !limited.endsWith("!!") && limited.length > 1) forms.push(limited.slice(0, -1));
  for (const form of forms) {
    if (dropped.has(form)) continue;
    if (hitsPlain(form)) return true;
    if (/(.)\1{2,}/.test(form)) {
      for (const short of [shortenRun(form, 1), shortenRun(form, 2)]) {
        if (!dropped.has(short) && hitsPlain(short)) return true;
      }
    }
  }
  return false;
}

function charRunListed(tokens: string[]): boolean {
  let index = 0;
  while (index < tokens.length) {
    if (tokens[index].length !== 1) {
      index += 1;
      continue;
    }
    let end = index;
    while (end < tokens.length && tokens[end].length === 1) end += 1;
    if (end - index >= 3) {
      for (let start = index; start < end; start += 1) {
        for (let stop = start + 3; stop <= end; stop += 1) {
          const joined = tokens.slice(start, stop).join("");
          if (!dropped.has(joined) && hitsPlain(joined)) return true;
        }
      }
    }
    index = end;
  }
  return false;
}

function phraseListed(tokens: string[]): boolean {
  if (tokens.length < 2) return false;
  const window = ` ${tokens.join(" ")} `;
  return phrases.some((phrase) => window.includes(` ${phrase} `));
}

function adjacentEmoji(text: string, first: string, second: string): boolean {
  let from = 0;
  while (from < text.length) {
    const at = text.indexOf(first, from);
    if (at < 0) return false;
    const tail = text.slice(at + first.length);
    if (tail.startsWith(second)) return true;
    const [between] = [...tail];
    if (between && tail.slice(between.length).startsWith(second)) return true;
    from = at + first.length;
  }
  return false;
}

function emojiHit(text: string): boolean {
  for (const pair of data.emojiPairs) {
    const [left, right] = pair;
    if (adjacentEmoji(text, left, right) || adjacentEmoji(text, right, left)) return true;
  }
  return false;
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

export function isHardBlocked(text: string): boolean {
  const prepared = fold(text || "");
  if (data.selfHarmPhrases.some((phrase) => prepared.includes(phrase)) || kmsHarm(text || "")) return true;
  const tokens = tokensOf(prepared);
  if (phraseListed(tokens) || emojiHit(text || "") || charRunListed(tokens)) return true;
  return tokens.some((token) => tokenBlocked(token));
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
  return isHardBlocked(value) || nonbenignContextWord(value) ? MASKED_HISTORY : value;
}
