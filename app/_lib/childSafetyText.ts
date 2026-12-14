/**
 * On-device screen for saved Ask history.
 * The blocked list is an exact set of whole tokens, generated from the server.
 * Do not edit childSafetyData.json by hand.
 */
import data from "./childSafetyData.json" with { type: "json" };

const variants = new Set(data.variants);
const phrases = data.phrases;
const squeezeExempt = new Set(data.squeezeExempt);
const contextWords = new Set(data.contextWords);
const benignContext = new Set(data.benignContext);

const confusable = new Map<string, string>();
for (const [hex, letter] of Object.entries(data.confusables)) {
  confusable.set(String.fromCodePoint(parseInt(hex, 16)), letter);
}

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
  for (const char of cleaned) {
    next += confusable.get(char) ?? char;
  }
  return next;
}

function tokensOf(text: string): string[] {
  return text.match(/[a-z0-9*$@!]+/g) ?? [];
}

function maskTokens(text: string): string[] {
  return (text.match(/[a-z0-9*$@!#_]+/g) ?? []).filter((token) => token.includes("#") || token.includes("_"));
}

function shortenRun(token: string, keep: number): string {
  return token.replace(/(.)\1{2,}/g, (run) => run[0].repeat(keep));
}

function tokenForms(token: string): string[] {
  const forms = [token];
  if (token.endsWith("!") && !token.endsWith("!!")) {
    const trimmed = token.slice(0, -1);
    if (trimmed) forms.push(trimmed);
  }
  return forms;
}

function tokenListed(token: string): boolean {
  const limited = token.length > 48 ? token.slice(0, 48) : token;
  for (const form of tokenForms(limited)) {
    if (variants.has(form)) return true;
    if (squeezeExempt.has(form) || !/(.)\1{2,}/.test(form)) continue;
    if (variants.has(shortenRun(form, 1)) || variants.has(shortenRun(form, 2))) return true;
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
          if (variants.has(tokens.slice(start, stop).join(""))) return true;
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
  if (tokens.some((token) => tokenListed(token))) return true;
  return maskTokens(prepared).some((token) => tokenListed(token.length > 48 ? token.slice(0, 48) : token));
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
