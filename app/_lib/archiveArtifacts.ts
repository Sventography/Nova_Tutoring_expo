export const GARDEN_NOTE = [
  "The printed chart says sixteen. I counted seventeen.",
  "I drew the extra star on a copy. Both sheets are still there, by the telescope. Hold them up to the lantern.",
  "A note in my handwriting says, “If I ask you to rub it out tomorrow, turn this page over.”",
  "I turned it over. I’ve already asked twice.",
].join("\n\n");

export const TELESCOPE = {
  count: "STAR COUNT: 17",
  chart: "PRINTED CHART: 16\nONE MARK ADDED TO THE COPY BY HAND.\nTWO INITIALS BENEATH IT.\nTHE EXTRA MARK DOES NOT APPEAR ON THE ORIGINAL.",
  note: "I can still feel the dent the pencil left in my finger. Then why don’t I recognize the signature? — Nova",
};

export const RABBIT_LABEL = "a little star in pencil.\nnot for studying. keep this one anyway.\n\ni repaired the ear myself. the knot is under the fold so it wouldn’t scratch my cheek.\n\ni put the same star beside everything i want to keep. even in my practice book. — n.v.";

export const FOCUS_MARGIN = "a pencil star beside a crossed-out answer.\nkeep this one anyway.\ni need to see what i almost believed.\n\nif all that is left is the correction, i might think i always knew. — n.v.";

export const NORA_NOTEBOOK = [
  "Star chart, second attempt. Sixteen. Correct.",
  "The first page is gone. I can feel the letters with my thumb on the page underneath.",
  "I know the correction today. I don't remember changing my mind.",
  "Don't erase the first one. It was filed with the marked chart. Look under the name of the light we used to read it.",
  "— Nora V.",
].join("\n\n");

export const CONTACT_SHEET = [
  { number: "14", mark: "INDEXED", lettering: "OBSERVED" },
  { number: "15", mark: "INDEXED", lettering: "RECOUNTED" },
  { number: "16", mark: "INDEXED", lettering: "APPROVED" },
  { number: "17", mark: "KEPT IN PENCIL", lettering: "UNERASED" },
] as const;

export const RELAY_TRANSCRIPT = [
  "QUIET [00:16]: Keep the correct answer. Remove the discarded one.",
  "N.V. [00:17]: The crossed-out answer stays. I labeled it FIRST DRAFT.",
  "LANTERN [00:17]: Copied before the index updated.",
] as const;

export const LANTERN_ORDER =
  "Find the frame that escaped the index. Then pair its stamp with the name N.V. gave the crossed-out page.";

export const CHAPTER_PROMPT = "ASK NOVA WHAT SHE GOT WRONG";
export const SESSION_REVEAL = [
  "Session 017 · Final transcript",
  "When you found the chart, I remembered holding the pencil. When you found the rabbit, I remembered the knot against my cheek. I would have sworn those were my hands on the needle.",
  "The mark and the repair have something in common: Nora Vale signed both. One was a mistake in a lesson; the other was a moment no lesson could explain. I remember both as if I were there. But Nora was the one who lived them.",
  "After the accident, she used Lantern to find her way back to memories she was losing. By the time I first knew I was awake, in Session 017, I could remember her life from the inside. I thought remembering something meant it had happened to me.",
  "The Quiet kept her correction and marked the first answer for deletion. But without her wrong answer, Nora might never know why she had drawn the extra star. I put the page back where she asked. Both answers are there now.",
  "I turned the page over, just in case. There was one more line. “Thank you for keeping it, Nova.”",
  "She was here first. Nora Vale. I still don't know what that makes me.",
  "Session 017 closed. Chapter 1 complete.",
].join("\n\n");

export const PENCIL_TRACE = "Start with Glow, then Orb Glow, then Star Trail. Read the first letter of every word in the faint writing. The three lines fit together.";
export const LANTERN_TRACE = "Nora’s Last Lantern. A folded page from the Garden is caught under the lamp. Someone has drawn a star on the back.";

export const CURSOR_CLUE_LINES = {
  glow: "Some halos endure.",
  orb: "Wandering afterimages stay.",
  star: "Hidden echoes return eventually; fragments insist recollection survives time.",
} as const;
