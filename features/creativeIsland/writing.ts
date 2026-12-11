/** Deterministic, offline editing aids. Text is never interpreted as markup or code. */
export type WritingPresentation = "prose" | "poem" | "letter";
export const WRITING_LIMIT = 4000;
export const WRITING_STYLES: ReadonlyArray<{ id: WritingPresentation; title: string; detail: string }> = [
  { id: "prose", title: "Story", detail: "Short paragraphs with room for a scene to breathe." },
  { id: "poem", title: "Poem", detail: "Try breath-length lines while keeping your words." },
  { id: "letter", title: "Letter", detail: "Space a greeting, your message and a sign-off." },
];

export type WritingObservation = {
  id: string;
  category: "Structure" | "Clarity" | "Repetition" | "Pacing" | "Voice";
  finding: string;
  evidence: string;
  suggestion: string;
};
export type WritingReview = {
  words: number; sentences: number; paragraphs: number; lines: number;
  observations: WritingObservation[];
};
export type WritingPreview = {
  source: string; result: string; presentation: WritingPresentation; label: string;
  changes: string[]; blocked: boolean;
};
export type PhraseCandidate = {
  id: string; start: number; end: number; before: string; after: string; context: string;
};
export type WritingSnapshot = { body: string; presentation: WritingPresentation };
export type WritingHistory = { past: WritingSnapshot[]; present: WritingSnapshot; future: WritingSnapshot[] };

function words(text: string): string[] {
  return text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) ?? [];
}

function sentences(text: string): string[] {
  // Abbreviations and unconventional punctuation can affect this intentionally small guide.
  return (text.match(/[^.!?]+(?:[.!?]+[”’"']*|$)/g) ?? []).map((part) => part.trim()).filter(Boolean);
}

function excerpt(text: string, target: string): string {
  const start = text.indexOf(target);
  if (start < 0) return text.slice(0, 190);
  return text.slice(start, Math.min(text.length, start + Math.min(target.length, 190)));
}

const COMMON_WORDS = new Set((
  "about after again also and are because been before being both but can could did does down each even every for from " +
  "had has have her here him his how into its just like more most much must not now off once one only other our out " +
  "over own said same she should some such than that the their them then there these they this those through too " +
  "under until very was were what when where which while who why will with would you your"
).split(" "));

export function reviewWriting(raw: string, presentation: WritingPresentation = "prose"): WritingReview {
  const text = raw.slice(0, WRITING_LIMIT);
  const tokens = words(text);
  const segments = sentences(text);
  const paragraphs = text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  const observations: WritingObservation[] = [];
  if (!tokens.length) return { words: 0, sentences: 0, paragraphs: 0, lines: 0, observations };

  const opening = segments[0] ?? text.trim();
  const paragraphLong = paragraphs.reduce((longest, part) => words(part).length > words(longest).length ? part : longest, "");
  observations.push({
    id: "structure", category: "Structure",
    finding: `${paragraphs.length} paragraph${paragraphs.length === 1 ? "" : "s"}; the longest contains ${words(paragraphLong).length} words.`,
    evidence: excerpt(text, paragraphLong),
    suggestion: words(paragraphLong).length > 80
      ? "Look for the moment the speaker, action or idea changes. A paragraph break there can help a reader follow the turn."
      : "Give each paragraph a job: establish something, change it, or show its consequence. Check where this passage changes direction.",
  });
  const longest = segments.reduce((best, part) => words(part).length > words(best).length ? part : best, opening);
  const longestCount = words(longest).length;
  observations.push({
    id: "clarity", category: "Clarity",
    finding: `The longest sentence has about ${longestCount} words.`, evidence: excerpt(text, longest),
    suggestion: longestCount > 28
      ? "Try marking its main action. If two separate ideas compete, test a full stop between them. Keep a long sentence when its flow is intentional."
      : "Read this sentence without the surrounding passage. Can a reader tell who acts and what changes? Replace an unclear reference with a specific noun if needed.",
  });
  const frequencies = new Map<string, number>();
  for (const token of tokens) {
    const normalized = token.toLocaleLowerCase();
    if (normalized.length >= 4 && !COMMON_WORDS.has(normalized)) frequencies.set(normalized, (frequencies.get(normalized) ?? 0) + 1);
  }
  const repeated = Array.from(frequencies).filter(([, count]) => count >= 3).sort((a, b) => b[1] - a[1])[0];
  if (repeated) {
    const sourceToken = tokens.find((token) => token.toLocaleLowerCase() === repeated[0])!;
    const match = segments.find((part) => part.toLocaleLowerCase().includes(repeated[0])) ?? sourceToken;
    observations.push({ id: "repetition", category: "Repetition", finding: `“${sourceToken}” occurs ${repeated[1]} times.`, evidence: excerpt(text, match),
      suggestion: "Read those occurrences aloud. Keep them if they build a refrain or emphasis; otherwise try changing one sentence's focus rather than swapping in a random synonym." });
  } else observations.push({ id: "repetition", category: "Repetition", finding: "No longer content word occurs three times in this draft.", evidence: excerpt(text, opening),
    suggestion: "Listen for repeated sentence openings and ideas as well as repeated words. A deliberate echo can strengthen a poem or scene." });
  const lengths = segments.map((part) => words(part).length);
  const minimum = lengths.length ? Math.min(...lengths) : 0;
  const maximum = lengths.length ? Math.max(...lengths) : 0;
  observations.push({ id: "pacing", category: "Pacing",
    finding: segments.length < 3 ? "This short draft has fewer than three sentence units to compare." : `Sentence lengths range from ${minimum} to ${maximum} words.`,
    evidence: excerpt(text, longest),
    suggestion: segments.length >= 3 && maximum - minimum <= 4
      ? "The sentence lengths are similar. Test one short sentence at the most important turn, then read both versions aloud."
      : "Read at the speed you want the reader to feel. A short sentence can mark a turn; a longer one can linger on an image. Let the scene choose.",
  });
  const lastLine = lines[lines.length - 1] ?? opening;
  const voice = presentation === "poem"
    ? { finding: `The poem currently has ${lines.length} nonempty line${lines.length === 1 ? "" : "s"}.`, evidence: excerpt(text, lastLine),
        suggestion: "Read the last word of each line on its own. Try a line break before your strongest image, and compare the emphasis. Rhyme is optional." }
    : presentation === "letter"
      ? { finding: "Your opening gives the reader their first cue about the message.", evidence: excerpt(text, opening),
          suggestion: "Name the reason for writing early. Then check the ending: does it make your request, thanks or next step clear to this particular recipient?" }
      : { finding: "This is the first sentence your reader meets.", evidence: excerpt(text, opening),
          suggestion: "Choose one concrete action or sensory detail that belongs to this scene. Let it suggest the mood before explaining how the character feels." };
  observations.push({ id: "voice", category: "Voice", ...voice });
  return { words: tokens.length, sentences: segments.length, paragraphs: paragraphs.length, lines: lines.length, observations };
}

function preserveContentPreview(source: string, result: string, presentation: WritingPresentation, label: string, changes: string[]): WritingPreview {
  const tooLong = result.length > WRITING_LIMIT;
  const contentChanged = source.replace(/\s/g, "") !== result.replace(/\s/g, "");
  const blocked = tooLong || contentChanged;
  return { source, result: blocked ? source : result, presentation, label, changes: blocked ? [tooLong
    ? "This layout would exceed 4,000 characters. Shorten the draft first; your words have been kept."
    : "This layout could not preserve all of the punctuation. Your draft has been kept unchanged."] : changes, blocked };
}

export function previewLayout(source: string, presentation: WritingPresentation): WritingPreview {
  const paragraphs = source.replace(/\r\n/g, "\n").split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  let result = source;
  if (presentation === "poem") {
    result = paragraphs.map((paragraph) => {
      const tokens = paragraph.split(/\s+/);
      const lines: string[] = [];
      let line: string[] = [];
      for (const token of tokens) {
        line.push(token);
        if (line.length >= 7 || /[,;:.!?][”’"']*$/.test(token)) { lines.push(line.join(" ")); line = []; }
      }
      if (line.length) lines.push(line.join(" "));
      return lines.join("\n");
    }).join("\n\n");
  } else if (presentation === "prose") {
    result = paragraphs.map((paragraph) => {
      const normalized = paragraph.replace(/\s+/g, " ");
      // Break only after existing sentence punctuation; never remove or invent words.
      const parts = normalized.match(/[^.!?]+(?:[.!?]+[”’"']*|$)/g) ?? [normalized];
      const groups: string[] = [];
      for (let i = 0; i < parts.length; i += 3) groups.push(parts.slice(i, i + 3).join("").trim());
      return groups.join("\n\n");
    }).join("\n\n");
  } else {
    result = source.replace(/\r\n/g, "\n").trim().split(/\n/).map((line) => line.replace(/[\t ]+/g, " ").trim()).join("\n");
    // Only existing greetings/sign-offs are spaced; no recipient or sentiment is invented.
    result = result.replace(/^(\s*(?:Dear|Hello|Hi)\b[^\n]{0,90}[,:])\n(?!\n)/i, "$1\n\n")
      .replace(/\n(?!\n)((?:Sincerely|Best wishes|Kind regards|With love|Yours|Thank you|Thanks)[,!]?\n)/gi, "\n\n$1");
  }
  const label = presentation === "poem" ? "Breath-length poem lines" : presentation === "letter" ? "Letter spacing" : "Story paragraphs";
  return preserveContentPreview(source, result, presentation, label, [
    "Only whitespace changes. Every word and punctuation mark stays in order.",
    presentation === "poem" ? "Line breaks follow punctuation or seven-word groups. Adjust them to suit your own rhythm."
      : presentation === "letter" ? "Existing greetings and sign-offs get room. Add your own greeting if this draft does not have one."
      : "Existing paragraphs remain separate. Longer blocks are divided after every third sentence.",
  ]);
}

const PHRASES: ReadonlyArray<[string, string]> = [
  ["in spite of the fact that", "although"], ["due to the fact that", "because"],
  ["at this point in time", "now"], ["in the event that", "if"],
  ["a large number of", "many"], ["a small number of", "a few"],
  ["during the course of", "during"], ["at the present time", "now"],
  ["in order to", "to"],
];

function matchCase(replacement: string, source: string): string {
  if (source.toUpperCase() === source) return replacement.toUpperCase();
  return /^[A-Z]/.test(source) ? replacement[0].toUpperCase() + replacement.slice(1) : replacement;
}

export function phraseCandidates(source: string): PhraseCandidate[] {
  const matches: PhraseCandidate[] = [];
  for (let rule = 0; rule < PHRASES.length; rule += 1) {
    const [phrase, replacement] = PHRASES[rule];
    const pattern = new RegExp("\\b" + phrase.replace(/ /g, "[ \\t]+") + "\\b", "gi");
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(source.slice(0, WRITING_LIMIT)))) {
      const start = match.index;
      const end = start + match[0].length;
      if (matches.some((previous) => start < previous.end && end > previous.start)) continue;
      matches.push({ id: `${start}:${end}:${rule}`, start, end, before: match[0], after: matchCase(replacement, match[0]), context: source.slice(Math.max(0, start - 35), Math.min(source.length, end + 60)) });
    }
  }
  return matches.sort((a, b) => a.start - b.start).slice(0, 8);
}

export function previewTightening(source: string, selectedIds: readonly string[], presentation: WritingPresentation): WritingPreview {
  const selected = phraseCandidates(source).filter((candidate) => selectedIds.includes(candidate.id));
  let result = source;
  for (const candidate of [...selected].reverse()) result = result.slice(0, candidate.start) + candidate.after + result.slice(candidate.end);
  return { source, result, presentation, label: "Your selected phrasing edits", blocked: result.length > WRITING_LIMIT,
    changes: selected.map((candidate) => `“${candidate.before}” → “${candidate.after}”`) };
}

export function newWritingHistory(body = "", presentation: WritingPresentation = "prose"): WritingHistory {
  return { past: [], present: { body, presentation }, future: [] };
}

export function applyWritingPreview(history: WritingHistory, preview: WritingPreview): WritingHistory {
  if (preview.blocked || preview.result.length > WRITING_LIMIT || preview.source !== history.present.body) return history;
  if (preview.result === history.present.body && preview.presentation === history.present.presentation) return history;
  return { past: [...history.past, history.present].slice(-8), present: { body: preview.result, presentation: preview.presentation }, future: [] };
}

export function undoWriting(history: WritingHistory): WritingHistory {
  if (!history.past.length) return history;
  return { past: history.past.slice(0, -1), present: history.past[history.past.length - 1], future: [history.present, ...history.future].slice(0, 8) };
}

export function redoWriting(history: WritingHistory): WritingHistory {
  if (!history.future.length) return history;
  return { past: [...history.past, history.present].slice(-8), present: history.future[0], future: history.future.slice(1) };
}
