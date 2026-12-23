/** Pure screenwriting & creative-writing craft math. No React Native imports. */

export type BeatFrameworkId = "threeAct" | "saveTheCat" | "heroJourney" | "shortFilm5";
export type ScreenplayElement =
  | "slugline"
  | "action"
  | "character"
  | "parenthetical"
  | "dialogue"
  | "transition";

export type Beat = {
  id: string;
  name: string;
  act: 1 | 2 | 3;
  weight: number;
  prompt: string;
};

export type FormattedLine = {
  raw: string;
  element: ScreenplayElement;
  formatted: string;
};

export function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export const BEAT_FRAMEWORKS: Record<BeatFrameworkId, { name: string; beats: Beat[] }> = {
  threeAct: {
    name: "3-Act",
    beats: [
      { id: "setup", name: "Setup", act: 1, weight: 1, prompt: "Show the ordinary world and the want." },
      { id: "inciting", name: "Inciting Incident", act: 1, weight: 1.2, prompt: "Break the ordinary world." },
      { id: "lock", name: "Lock-in / Plot Point 1", act: 1, weight: 1.1, prompt: "The hero cannot go back." },
      { id: "rising", name: "Rising Action", act: 2, weight: 1.4, prompt: "Complications escalate the cost." },
      { id: "midpoint", name: "Midpoint", act: 2, weight: 1.3, prompt: "A reversal raises the stakes." },
      { id: "crisis", name: "Crisis", act: 2, weight: 1.2, prompt: "The plan fails." },
      { id: "climax", name: "Climax", act: 3, weight: 1.5, prompt: "The final confrontation." },
      { id: "resolution", name: "Resolution", act: 3, weight: 0.8, prompt: "Show the new ordinary." },
    ],
  },
  saveTheCat: {
    name: "Save the Cat 15-Beat",
    beats: [
      { id: "opening", name: "Opening Image", act: 1, weight: 0.6, prompt: "A snapshot of the before." },
      { id: "theme", name: "Theme Stated", act: 1, weight: 0.5, prompt: "Someone names the lesson." },
      { id: "setup", name: "Set-Up", act: 1, weight: 1, prompt: "World, want, flaw." },
      { id: "catalyst", name: "Catalyst", act: 1, weight: 1, prompt: "The knock on the door." },
      { id: "debate", name: "Debate", act: 1, weight: 0.8, prompt: "Should they go?" },
      { id: "break2", name: "Break into Two", act: 1, weight: 1, prompt: "They choose the adventure." },
      { id: "bstory", name: "B Story", act: 2, weight: 0.7, prompt: "The relationship that carries the theme." },
      { id: "fun", name: "Fun and Games", act: 2, weight: 1.3, prompt: "The promise of the premise." },
      { id: "midpoint", name: "Midpoint", act: 2, weight: 1.1, prompt: "False victory or false defeat." },
      { id: "bad", name: "Bad Guys Close In", act: 2, weight: 1.1, prompt: "Pressure mounts." },
      { id: "alllost", name: "All Is Lost", act: 2, weight: 1, prompt: "The whiff of death." },
      { id: "dark", name: "Dark Night of the Soul", act: 2, weight: 0.9, prompt: "The hero sits with the flaw." },
      { id: "break3", name: "Break into Three", act: 3, weight: 0.9, prompt: "A new plan, informed by the theme." },
      { id: "finale", name: "Finale", act: 3, weight: 1.4, prompt: "Prove the change." },
      { id: "finalimage", name: "Final Image", act: 3, weight: 0.6, prompt: "The after snapshot." },
    ],
  },
  heroJourney: {
    name: "Hero's Journey",
    beats: [
      { id: "ordinary", name: "Ordinary World", act: 1, weight: 0.9, prompt: "Life before the call." },
      { id: "call", name: "Call to Adventure", act: 1, weight: 1, prompt: "The invitation or threat." },
      { id: "refuse", name: "Refusal", act: 1, weight: 0.7, prompt: "Fear of the unknown." },
      { id: "mentor", name: "Meeting the Mentor", act: 1, weight: 0.8, prompt: "A gift, map, or warning." },
      { id: "threshold", name: "Crossing the Threshold", act: 1, weight: 1, prompt: "Leave the known world." },
      { id: "tests", name: "Tests, Allies, Enemies", act: 2, weight: 1.3, prompt: "Learn the new rules." },
      { id: "approach", name: "Approach", act: 2, weight: 1, prompt: "Prepare for the ordeal." },
      { id: "ordeal", name: "Ordeal", act: 2, weight: 1.4, prompt: "Death and rebirth." },
      { id: "reward", name: "Reward", act: 2, weight: 0.9, prompt: "Seize the sword." },
      { id: "road", name: "The Road Back", act: 3, weight: 1, prompt: "The chase home." },
      { id: "resurrection", name: "Resurrection", act: 3, weight: 1.3, prompt: "A final test with the elixir." },
      { id: "return", name: "Return with the Elixir", act: 3, weight: 0.8, prompt: "Share what changed." },
    ],
  },
  shortFilm5: {
    name: "Short Film 5-Beat",
    beats: [
      { id: "hook", name: "Hook", act: 1, weight: 1, prompt: "A question in the first images." },
      { id: "turn", name: "Turn", act: 1, weight: 1.1, prompt: "The situation tilts." },
      { id: "pressure", name: "Pressure", act: 2, weight: 1.3, prompt: "The cost becomes visible." },
      { id: "choice", name: "Choice", act: 3, weight: 1.4, prompt: "The protagonist acts from the flaw or the need." },
      { id: "sting", name: "Sting / Aftertaste", act: 3, weight: 0.8, prompt: "One last image that recolors the opening." },
    ],
  },
};

export function beatsFor(framework: BeatFrameworkId) {
  return BEAT_FRAMEWORKS[framework].beats.map((beat) => ({ ...beat }));
}

export type BeatOrderMap = Record<BeatFrameworkId, Beat[]>;

export const BEAT_FRAMEWORK_IDS: BeatFrameworkId[] = ["threeAct", "saveTheCat", "heroJourney", "shortFilm5"];

export function defaultBeatOrders(): BeatOrderMap {
  return {
    threeAct: beatsFor("threeAct"),
    saveTheCat: beatsFor("saveTheCat"),
    heroJourney: beatsFor("heroJourney"),
    shortFilm5: beatsFor("shortFilm5"),
  };
}

export function rememberBeatOrder(orders: BeatOrderMap, framework: BeatFrameworkId, beats: Beat[]): BeatOrderMap {
  return { ...orders, [framework]: beats.map((beat) => ({ ...beat })) };
}

export function resetFrameworkBeats(orders: BeatOrderMap, framework: BeatFrameworkId): BeatOrderMap {
  return { ...orders, [framework]: beatsFor(framework) };
}

export function actBalanceShares(actWeights: [number, number, number]) {
  const total = actWeights[0] + actWeights[1] + actWeights[2] || 1;
  return {
    beginning: Math.round((actWeights[0] / total) * 100),
    middle: Math.round((actWeights[1] / total) * 100),
    end: Math.round((actWeights[2] / total) * 100),
  };
}

export function shuffledBeats(framework: BeatFrameworkId, seed = 5): Beat[] {
  const beats = beatsFor(framework);
  let state = Math.max(1, Math.floor(seed));
  for (let i = beats.length - 1; i > 0; i -= 1) {
    state = (state * 16807) % 2147483647;
    const j = state % (i + 1);
    [beats[i], beats[j]] = [beats[j], beats[i]];
  }
  if (beats.every((beat, index) => beat.id === BEAT_FRAMEWORKS[framework].beats[index].id)) {
    return moveBeat(beats, 0, beats.length - 1);
  }
  return beats;
}

export function beatOrderIsCorrect(framework: BeatFrameworkId, beats: readonly Beat[]) {
  const expected = BEAT_FRAMEWORKS[framework].beats;
  return beats.length === expected.length && beats.every((beat, index) => beat.id === expected[index].id);
}

export function moveBeat<T>(beats: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= beats.length || to >= beats.length || from === to) {
    return beats.slice();
  }
  const next = beats.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export type PacingReport = {
  score: number;
  actWeights: [number, number, number];
  climaxIndex: number;
  notes: string[];
};

export function pacingBalance(beats: Beat[]): PacingReport {
  const notes: string[] = [];
  if (beats.length === 0) {
    return { score: 0, actWeights: [0, 0, 0], climaxIndex: -1, notes: ["Add beats before judging pace."] };
  }
  const actWeights: [number, number, number] = [0, 0, 0];
  beats.forEach((beat) => {
    actWeights[beat.act - 1] += beat.weight;
  });
  const total = actWeights[0] + actWeights[1] + actWeights[2] || 1;
  const shares = actWeights.map((w) => w / total) as [number, number, number];
  const climaxIndex = beats.findIndex((beat) => /climax|finale|ordeal|choice|resurrection/i.test(beat.name));
  const climaxPos = climaxIndex < 0 ? 0.75 : climaxIndex / Math.max(1, beats.length - 1);

  let score = 100;
  if (shares[1] < 0.38) {
    score -= 18;
    notes.push("Act II is thin. Give the middle more complications before the climax.");
  }
  if (shares[0] > 0.38) {
    score -= 14;
    notes.push("Act I is heavy. Get to the lock-in sooner.");
  }
  if (climaxPos < 0.62) {
    score -= 20;
    notes.push("The climax is arriving early. Let pressure accumulate.");
  }
  if (climaxPos > 0.92) {
    score -= 10;
    notes.push("The climax is jammed against the last beat. Leave a little air for the aftertaste.");
  }
  const orderBreaks = beats.filter((beat, i) => i > 0 && beat.act < beats[i - 1].act).length;
  if (orderBreaks > 0) {
    score -= orderBreaks * 12;
    notes.push("A later act beat is sitting before an earlier act. Restore the spine unless the scramble is a deliberate experiment.");
  }
  if (notes.length === 0) notes.push("Pacing is balanced: setup, long middle, late climax.");
  return { score: clamp(Math.round(score), 0, 100), actWeights, climaxIndex, notes };
}

const SLUGLINE = /^(INT\.|EXT\.|INT\/EXT\.|I\/E\.)\s+\S+/i;
const TRANSITION = /^(CUT TO:|FADE IN:|FADE OUT\.|FADE TO BLACK\.|DISSOLVE TO:|SMASH CUT TO:|MATCH CUT TO:)$/i;
const CHARACTER = /^[A-Z0-9][A-Z0-9 .'\-]{0,38}(\s*\(.*\))?$/;
const PAREN = /^\(.*\)$/;

export function parseScreenplayLine(line: string, previous: ScreenplayElement | null): ScreenplayElement {
  const text = line.trim();
  if (!text) return "action";
  if (SLUGLINE.test(text)) return "slugline";
  if (TRANSITION.test(text) || / TO:$/.test(text.toUpperCase()) && text === text.toUpperCase()) return "transition";
  if (PAREN.test(text)) return "parenthetical";
  if (previous === "character" || previous === "parenthetical") return "dialogue";
  if (CHARACTER.test(text) && text === text.toUpperCase() && !text.endsWith(".")) return "character";
  return "action";
}

export function formatScreenplayElement(element: ScreenplayElement, text: string) {
  const trimmed = text.trim();
  switch (element) {
    case "slugline": {
      const upper = trimmed.toUpperCase().replace(/\s+/g, " ");
      if (/^(INT\.|EXT\.|INT\/EXT\.|I\/E\.)/.test(upper)) return upper;
      return `INT. ${upper}`;
    }
    case "character":
      return trimmed.toUpperCase();
    case "parenthetical": {
      const inner = trimmed.replace(/^\(/, "").replace(/\)$/, "").trim().toLowerCase();
      return `(${inner})`;
    }
    case "dialogue":
      return trimmed;
    case "transition": {
      const upper = trimmed.toUpperCase();
      return upper.endsWith(":") || upper.endsWith(".") ? upper : `${upper}:`;
    }
    case "action":
    default:
      return trimmed;
  }
}

export function formatScreenplay(raw: string): FormattedLine[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const out: FormattedLine[] = [];
  let previous: ScreenplayElement | null = null;
  for (const line of lines) {
    if (!line.trim()) {
      previous = previous === "dialogue" || previous === "parenthetical" ? previous : null;
      continue;
    }
    const element = parseScreenplayLine(line, previous);
    out.push({ raw: line, element, formatted: formatScreenplayElement(element, line) });
    previous = element;
  }
  return out;
}

/** Industry rule of thumb: ~55 lines per page, ~1 minute per page. */
export function estimateRuntime(lines: FormattedLine[]) {
  const spoken = lines.length;
  const pages = Math.max(spoken === 0 ? 0 : 1 / 8, spoken / 55);
  const minutes = pages;
  return {
    lines: spoken,
    pages: Number(pages.toFixed(2)),
    minutes: Number(minutes.toFixed(2)),
    label: spoken === 0 ? "0 pages · 0 min" : `${pages.toFixed(1)} pages · ~${Math.max(1, Math.round(minutes))} min`,
  };
}

export function dialogueToActionRatio(lines: FormattedLine[]) {
  const dialogue = lines.filter((line) => line.element === "dialogue" || line.element === "parenthetical").length;
  const action = lines.filter((line) => line.element === "action" || line.element === "slugline").length;
  const total = dialogue + action;
  const ratio = total === 0 ? 0 : dialogue / total;
  let note = "A healthy mix of picture and talk.";
  if (ratio > 0.62) note = "Dialogue-heavy. Put some of the argument into behavior and objects.";
  if (ratio < 0.22 && total > 0) note = "Action-heavy. Give the scene a spoken turn so the relationship can change.";
  return { dialogue, action, ratio: Number(ratio.toFixed(3)), note };
}

const PASSIVE = /\b(am|is|are|was|were|be|been|being)\s+\w+ed\b/i;
const ON_THE_NOSE = /\b(i feel|i am angry|i'm angry|i am sad|i'm sad|as you know|the truth is|i love you because)\b/i;

export function detectPassiveVoice(text: string) {
  return PASSIVE.test(text);
}

export function detectOnTheNose(text: string) {
  return ON_THE_NOSE.test(text);
}

export function craftSuggestions(lines: FormattedLine[]) {
  const tips: string[] = [];
  const runtime = estimateRuntime(lines);
  const ratio = dialogueToActionRatio(lines);
  if (!lines.some((line) => line.element === "slugline")) {
    tips.push("Open with a slugline so the reader knows INT./EXT., place, and time.");
  }
  if (ratio.ratio > 0.62) tips.push(ratio.note);
  const passive = lines.filter((line) => line.element === "action" && detectPassiveVoice(line.formatted));
  if (passive.length) tips.push("Action lines work harder in active voice: “Mara slams the ledger,” not “the ledger is slammed.”");
  const nose = lines.filter((line) => line.element === "dialogue" && detectOnTheNose(line.formatted));
  if (nose.length) tips.push("On-the-nose dialogue names the feeling. Let the character dodge, joke, or change the subject.");
  if (runtime.pages > 0 && runtime.pages < 0.4) tips.push("This is still a fragment. A short scene usually wants a turn, not just an entrance.");
  if (tips.length === 0) tips.push("Format is clean. Read the scene aloud and cut any line that only repeats the picture.");
  return tips;
}

export type CharacterArc = {
  name: string;
  want: string;
  need: string;
  flaw: string;
  ghost: string;
  start: string;
  end: string;
};

export function characterArcScore(arc: CharacterArc) {
  const fields = [arc.name, arc.want, arc.need, arc.flaw, arc.ghost, arc.start, arc.end];
  const filled = fields.filter((field) => field.trim().length >= 3).length;
  const notes: string[] = [];
  if (!arc.want.trim() || !arc.need.trim()) notes.push("Name both the want (goal) and the need (truth).");
  else if (arc.want.trim().toLowerCase() === arc.need.trim().toLowerCase()) {
    notes.push("Want and need are the same sentence. Drama lives in the gap between them.");
  } else notes.push("Want and need are distinct. Keep testing whether the plot serves the need.");
  if (!arc.flaw.trim()) notes.push("Give the fatal flaw a behavior, not just an adjective.");
  if (!arc.ghost.trim()) notes.push("The ghost is the wound that taught the flaw. A specific memory beats a vague tragedy.");
  if (arc.start.trim() && arc.end.trim() && arc.start.trim().toLowerCase() === arc.end.trim().toLowerCase()) {
    notes.push("Start and end states match. Show what the climax costs or changes.");
  }
  const distinct = arc.want.trim() && arc.need.trim() && arc.want.trim().toLowerCase() !== arc.need.trim().toLowerCase() ? 12 : 0;
  const changed = arc.start.trim() && arc.end.trim() && arc.start.trim().toLowerCase() !== arc.end.trim().toLowerCase() ? 10 : 0;
  return { filled, total: fields.length, score: clamp(Math.round((filled / fields.length) * 78 + distinct + changed), 0, 100), notes };
}

export const CLEAN_LINE_NOTE = "Clean. Keep the voice specific.";

export function lineByLineFeedback(lines: FormattedLine[]) {
  return lines.map((line, index) => {
    const notes: string[] = [];
    if (line.element === "slugline" && !/ - (DAY|NIGHT|DAWN|DUSK|CONTINUOUS|LATER|MORNING|EVENING)/.test(line.formatted)) {
      notes.push("Add a time of day after a hyphen, e.g. INT. STUDIO - NIGHT.");
    }
    if (line.element === "action" && detectPassiveVoice(line.formatted)) {
      notes.push("Passive action hides the actor. Put the character in the verb.");
    }
    if (line.element === "action" && line.formatted.split(/\s+/).length > 40) {
      notes.push("This action block is long. Break it into camera-sized beats.");
    }
    if (line.element === "dialogue" && detectOnTheNose(line.formatted)) {
      notes.push("This line states the feeling. Try subtext.");
    }
    if (line.element === "dialogue" && line.formatted.length > 180) {
      notes.push("Long speech. Give the other character a chance to interrupt.");
    }
    if (line.element === "parenthetical" && line.formatted.length > 28) {
      notes.push("Parentheticals should be a wink, not a second script.");
    }
    if (notes.length === 0) notes.push(CLEAN_LINE_NOTE);
    return { index, element: line.element, text: line.formatted, notes };
  });
}

export function suggestedLineTips(lines: FormattedLine[]) {
  return lineByLineFeedback(lines).filter((item) => item.notes.some((note) => note !== CLEAN_LINE_NOTE));
}

export const SCREENPLAY_ELEMENT_LABELS: Record<ScreenplayElement, string> = {
  slugline: "Scene heading",
  action: "Action",
  character: "Character",
  parenthetical: "Actor note ( )",
  dialogue: "Dialogue",
  transition: "Transition",
};

export const SCREENPLAY_ELEMENT_HINTS: Record<ScreenplayElement, string> = {
  slugline: "Where and when the scene happens, like INT. STUDIO - NIGHT.",
  action: "What we see: a short picture of the moment.",
  character: "Who is speaking, in capital letters.",
  parenthetical: "A tiny acting note in parentheses, like (quiet).",
  dialogue: "The words the character says out loud.",
  transition: "How we leave the scene, like CUT TO:.",
};

export function buildCraftFeedbackPrompt(raw: string, arc: CharacterArc) {
  return [
    "You are a Night Studio screenwriting mentor. Give line-aware craft notes in 6 short sentences.",
    "Cover sluglines, dialogue subtext, and whether the scene pressures the character's need.",
    `Character: ${arc.name || "unnamed"} wants ${arc.want || "?"} but needs ${arc.need || "?"}.`,
    "Scene:",
    raw.slice(0, 1800),
  ].join("\n");
}
