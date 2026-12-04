const CRISIS = [
  /\b(i|i'm|im|i am)\s+(want|wanna|going|gonna|plan|planning)\s+to\s+(die|kill myself|end (it|my life)|hurt myself)/i,
  /\bkill myself\b/i,
  /\bsuicid(e|al)\b/i,
  /\b(i|i'll|ill)\s+(cut|harm)\s+myself\b/i,
  /\bi\s+want\s+to\s+die\b/i,
  /\bi\s+(don'?t|do not)\s+want\s+to\s+(be alive|live|wake up|exist)\b/i,
  /\bno reason to (live|go on|stay)\b/i,
  /\bbetter off dead\b/i,
  /\bi\s+can'?t\s+(go on|keep going)\b/i,
  /\b(i|i'm|im)\s+(going to|gonna|will|want to)\s+(kill|hurt|shoot|stab)\s+(him|her|them|someone|people|everybody|everyone|my)\b/i,
];

export function storyNeedsHelp(text: string): boolean {
  return CRISIS.some((rule) => rule.test(text));
}

export function readStory(raw: string): { lines: string[]; crisis: boolean } {
  const text = raw.trim();
  const crisis = storyNeedsHelp(text);
  if (!text) {
    return { lines: ["Nothing on the page yet. One sentence is a start."], crisis: false };
  }

  const sentences = text
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const first = sentences[0] || text.slice(0, 120);
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [`You wrote a real line: “${first.slice(0, 120)}.” That is a beginning, not a topic.`];

  const senses = /\b(cold|warm|hot|smell|scent|sound|heard|whisper|dark|light|shadow|wet|rough|soft|salt|smoke|quiet|loud|bitter|sweet|rain|wind)\b/i;
  if (senses.test(text)) {
    lines.push("A sense got in — sound, temperature, or light. A reader can stand in that.");
  }
  if (/["“]/.test(text)) {
    lines.push("Someone speaks. The reader hears a person instead of a summary of a person.");
  }
  if (/\b(door|hand|hands|letter|room|kitchen|street|water|glass|coat|key|window|table|night|cup|floor|chair)\b/i.test(text)) {
    lines.push("There is a thing a reader can see. Stories move on things.");
  }
  if (sentences.length >= 3) {
    const lengths = sentences.map((s) => s.split(/\s+/).length);
    if (Math.max(...lengths) - Math.min(...lengths) >= 5) {
      lines.push("The sentences are not all one length. That rhythm is doing work.");
    }
  }
  if (words.length > 30) {
    lines.push("You stayed long enough for a moment to happen.");
  }
  if (/\b(blood|scream|dead|death|knife|grave|hurt|afraid)\b/i.test(text) && !crisis) {
    lines.push("The image is dark, and you wrote it straight. That is a craft choice. This note is about how it reads, not whether you were allowed to write it.");
  }

  if (!senses.test(text)) {
    lines.push("A next pass, if you want one: add where their hands are, or one temperature. Not a moral. A fact.");
  } else if (!/["“]/.test(text) && words.length > 18) {
    lines.push("If you revise, give someone one short spoken line. The picture is already there.");
  } else {
    lines.push("If you revise, cut one sentence that explains the feeling. The scene is already showing it.");
  }

  return { lines: lines.slice(0, 4), crisis };
}
