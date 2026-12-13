/**
 * On-device screen for saved Ask history.
 * Word lists and confusable folds come from childSafetyData.json, generated
 * from server/child_safety.py. Do not edit the JSON by hand.
 */
import data from "./childSafetyData.json";

const infix = new Set(data.infixRoots);
const whole = new Set(data.wholeRoots);
const contextWords = new Set(data.contextWords);
const innocent = new Set(data.innocentWords);
const intensifiers = new Set(data.intensifiers);
const softIntensifiers = new Set(data.softIntensifiers);
const vowels = new Set(["a", "e", "i", "o", "u"]);
const wild = new Set(["*", "#", "!"]);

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
  let next = "";
  for (const char of cleaned) {
    next += data.leet[char as keyof typeof data.leet] ?? confusable.get(char) ?? char;
  }
  return next;
}

function prepared(text: string): string {
  const folded = fold(text);
  return folded.replace(/(^|[^a-z0-9])((?:[a-z0-9][^a-z0-9]+){2,}[a-z0-9])(?=$|[^a-z0-9])/g, (full, lead: string, raw: string) => {
    const pieces = raw.match(/[a-z0-9]+/g) ?? [];
    if (pieces.length >= 3 && pieces.every((piece) => piece.length === 1)) return `${lead} ${pieces.join("")} `;
    return full;
  });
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

function containsRoot(form: string): boolean {
  if (whole.has(form) || infix.has(form)) return true;
  for (const root of infix) if (form.includes(root)) return true;
  return false;
}

function rootHit(token: string): boolean {
  if (!token || innocentToken(token)) return false;
  const forms = new Set<string>([token, token.split("").reverse().join("")]);
  if (token.includes("ph")) forms.add(token.replace(/ph/g, "f"));
  if (token.endsWith("k") && !token.endsWith("ck")) forms.add(`${token.slice(0, -1)}ck`);
  for (const form of forms) {
    if (innocentToken(form)) continue;
    if (containsRoot(form)) return true;
  }
  return false;
}

function kmsHarm(text: string): boolean {
  if (!/\bkms\b/.test(text)) return false;
  if (/\d\s*kms\b/.test(text)) return false;
  if (/\b(?:how many|marathon|kilometer|kilometre|distance|miles|mile|hour|race)\b/.test(text)) return false;
  return true;
}

function hardLocal(text: string): boolean {
  const ready = prepared(text);
  if (data.selfHarmPhrases.some((phrase) => ready.includes(phrase)) || kmsHarm(ready)) return true;
  if (data.phrases.some((phrase) => ready.includes(phrase))) return true;
  const tokens = tokensOf(ready);
  if (tokens.includes("kys")) return true;
  for (const token of tokens) if (rootHit(token)) return true;
  for (let index = 0; index < tokens.length; index += 1) {
    if (!contextWords.has(tokens[index])) continue;
    const around = tokens.filter((_, pos) => pos !== index && Math.abs(pos - index) <= data.guardWindow);
    const guards = data.guards[tokens[index] as keyof typeof data.guards] ?? [];
    if (around.some((token) => guards.includes(token))) continue;
    if (around.some((token) => intensifiers.has(token) || softIntensifiers.has(token))) return true;
  }
  return false;
}

export function maskShownAskText(role: string, text: string): string {
  const value = text ?? "";
  if (!value.trim()) return value;
  const ready = prepared(value);
  if (data.selfHarmPhrases.some((phrase) => ready.includes(phrase)) || kmsHarm(ready)) return SELF_HARM_REPLY;
  if (role !== "user" && role !== "assistant" && role !== "system") return value;
  return hardLocal(value) ? MASKED_HISTORY : value;
}
