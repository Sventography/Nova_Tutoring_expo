/**
 * Local screen for Ask history when it is shown again.
 * The server applies the same rules before a new reply is saved.
 * Kept in sync with server/child_safety.py for disguised words and school phrases.
 */

const ALWAYS_BLOCK = [
  "asshole", "dumbass", "jackass", "badass", "smartass", "bitch", "btch", "bullshit",
  "cunt", "cnt", "dickhead", "faggot", "fuck", "fck", "fuk", "fuq", "fvck", "phuck",
  "fucking", "fucker", "motherfucker", "goddamn", "nigger", "nigga", "porn", "prn",
  "shit", "sht", "shyt", "slut", "whore", "wtf", "stfu", "lmfao", "omfg", "gtfo", "ffs",
  "mierda", "joder", "puta", "puto", "cono", "cabron", "maricon", "pendejo",
  "scheisse", "fotze", "arschloch", "ficken", "fick", "putain", "merde", "salope",
  "connard", "encule", "porra", "merda", "caralho", "foder", "buceta",
];

const CONTEXT_WORDS = ["ass", "bastard", "cock", "crap", "damn", "dick", "hell", "pussy", "tit", "tits"];

const ALLOWLIST = [
  "william the bastard", "pussy willows", "pussy willow", "dante's hell",
  "moby-dick", "moby dick", "blue tits", "blue tit", "hell creek",
];

const GUARDS: Record<string, string[]> = {
  hell: ["dante", "inferno", "creek", "greek", "myth", "hades", "underworld"],
  dick: ["moby"],
  pussy: ["willow"],
  tit: ["blue"],
  tits: ["blue"],
  bastard: ["william", "conqueror"],
  cock: ["rooster", "hen", "crow"],
};

const SELF_HARM = ["kill myself", "killing myself", "hurt myself", "end my life", "want to die", "wanna die", "kms"];

const CONFUSABLES: Record<string, string> = {
  "\u0430": "a", "\u0435": "e", "\u043e": "o", "\u0440": "p", "\u0441": "c", "\u0443": "y",
  "\u0445": "x", "\u0456": "i", "\u0455": "s", "0": "o", "1": "i", "3": "e", "4": "a",
  "5": "s", "7": "t", "@": "a", "$": "s",
};

export const SELF_HARM_REPLY =
  "You matter. Please tell a trusted adult right now. In the US, call or text 988. If this is an emergency, call 911.";

export const MASKED_HISTORY = "This message was hidden to keep the chat safe for kids.";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalize(text: string): string {
  let cleaned = text.normalize("NFKC").normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  cleaned = cleaned.replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, "");
  cleaned = cleaned.replace(/[\u2018\u2019`]/g, "'").replace(/ß/g, "ss").toLowerCase();
  return Array.from(cleaned, (char) => CONFUSABLES[char] ?? char).join("");
}

function prepared(text: string): string {
  let value = normalize(text).replace(/(.)\1{2,}/g, "$1");
  value = value.replace(/(^|[^a-z0-9])((?:[a-z0-9][^a-z0-9]{1,4}){2,}[a-z0-9])(?=$|[^a-z0-9])/g, (full, lead: string, raw: string) => {
    const pieces = raw.match(/[a-z0-9]+/g) ?? [];
    if (pieces.length >= 3 && pieces.every((piece) => piece.length === 1)) {
      return `${lead} ${pieces.join("")} `;
    }
    return full;
  });
  return value.replace(/([a-z0-9])[*#_.!]+(?=[a-z0-9])/g, "$1").replace(/(.)\1{2,}/g, "$1");
}

function starBlocked(text: string): boolean {
  const joined = normalize(text).replace(/(.)\1{2,}/g, "$1");
  const tokens = joined.match(/[a-z0-9*#!]+/g) ?? [];
  for (const token of tokens) {
    if (![...token].some((char) => "*#!".includes(char))) continue;
    if ([...token].filter((char) => /[a-z0-9]/.test(char)).length < 2) continue;
    const pattern = new RegExp(`^${[...token].map((char) => ("*#!".includes(char) ? "." : escapeRegExp(char))).join("")}$`);
    if (ALWAYS_BLOCK.some((word) => !word.includes(" ") && pattern.test(word))) return true;
  }
  return false;
}

function matchesAny(text: string, words: string[]): boolean {
  return words.some((word) => new RegExp(`\\b${escapeRegExp(word)}\\b`, "i").test(text));
}

function withoutPhrases(text: string): string {
  return ALLOWLIST.reduce(
    (current, phrase) => current.replace(new RegExp(`\\b${escapeRegExp(phrase)}\\b`, "gi"), " "),
    text,
  );
}

function withoutGuards(text: string): string {
  let masked = text;
  for (const [term, guards] of Object.entries(GUARDS)) {
    if (guards.some((guard) => new RegExp(`\\b${guard}\\b`, "i").test(masked))) {
      masked = masked.replace(new RegExp(`\\b${escapeRegExp(term)}\\b`, "gi"), " ");
    }
  }
  return masked;
}

export function questionIsBlocked(text: string): boolean {
  const ready = prepared(text);
  return starBlocked(text) || matchesAny(ready, ALWAYS_BLOCK) || matchesAny(ready, SELF_HARM);
}

export function replyIsBlocked(text: string): boolean {
  const ready = prepared(text);
  if (starBlocked(text) || matchesAny(ready, ALWAYS_BLOCK) || matchesAny(ready, SELF_HARM)) return true;
  return matchesAny(withoutGuards(withoutPhrases(ready)), CONTEXT_WORDS);
}

export function maskShownAskText(role: string, text: string): string {
  const value = text ?? "";
  if (!value.trim()) return value;
  const ready = prepared(value);
  if (matchesAny(ready, SELF_HARM)) return SELF_HARM_REPLY;
  const blocked = role === "user" ? questionIsBlocked(value) : replyIsBlocked(value);
  return blocked ? MASKED_HISTORY : value;
}
