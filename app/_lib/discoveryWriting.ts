export type WritingLesson = {
  id?: string;
  interest?: string;
  title: string;
  activity: string;
  insight: string;
  hook?: string;
};

export type WritingNotes = { praise: string; suggestion: string };

function shadowFeedback(text: string): WritingNotes {
  const answer = text.toLowerCase().replace(/[’]/g, "'").replace(/[.!]+$/, "").trim();
  const unsure = /not sure|unsure|don't know|do not know|no idea|can't tell|\?/.test(answer);
  const larger = /\b(bigger|larger|taller|longer|grow(?:s|ing)?|increase(?:s)?|expand(?:s)?)\b/.test(answer);
  const smaller = /\b(smaller|shorter|shrink(?:s|ing)?|decrease(?:s)?|tinier)\b/.test(answer);
  const same = /\b(same|unchanged|no change|won't change|doesn't change)\b/.test(answer);
  const clarify = {
    praise: "Let’s focus on the shadow. Keep the lamp and wall still.",
    suggestion: "When the bunny moves toward the lamp, do the rays reach farther apart on the wall or closer together? You can try it before deciding.",
  };
  // Reflect a prediction, never award correctness from a word match. Avoid
  // interpreting negated, reversed, mixed or unrelated statements as predictions.
  if (unsure || !answer) return {
    praise: "It’s fine to try the experiment first.",
    suggestion: "Move toward the lamp one tap at a time. Watch the gap between the tips of the shadow’s ears and the bottom of its feet.",
  };
  if (Number(larger) + Number(smaller) + Number(same) !== 1 ||
      /\b(away|farther|further|towards? (?:the )?wall|closer to (?:the )?wall)\b/.test(answer) ||
      (!same && /\b(not|never|isn't|won't|doesn't|don't|can't|no)\b/.test(answer)) ||
      !(/\bshadow(?:'s size)? (?:will |would |should |might |gets? |becomes? |is |grows?|shrinks?|stays? )/.test(answer)
        || /\b(?:bigger|smaller|larger|shorter|taller) shadow\b/.test(answer)
        || /^(?:i think )?(?:(?:it|it'll|it will|it gets|it'll get|it will get|it should get) )?(?:much |a little )?(?:bigger|larger|smaller|shorter|grow|shrink|stay the same|same|no change|unchanged)$/.test(answer))) {
    return clarify;
  }
  if (same) return {
    praise: "You’re predicting a steady shadow size.",
    suggestion: "Watch the height reading as you move the bunny. Does the shadow stay the same height even though the cutout does?",
  };
  if (smaller) return {
    praise: "You’re predicting that the shadow will shrink.",
    suggestion: "Move the bunny toward the lamp, then toward the wall. In which direction do the rays meet closer together on the wall?",
  };
  return {
    praise: "You’re predicting that the shadow will grow.",
    suggestion: "Test that by moving the bunny toward the lamp. Can you get the shadow to twice the bunny’s height?",
  };
}

const writingPrompts: Record<string, string> = {
  "writing-dialogue": "What gesture could show the feeling that the speaker leaves out?",
  "writing-character": "What would change if the second character acted for the opposite reason?",
  "writing-tension": "What does your character stand to lose when time runs out?",
  "writing-symbol": "Which detail would give the same object a different meaning?",
  "writing-pacing": "Read it aloud. Which pause changes when you shorten a sentence?",
  "writing-setting": "What would the same conversation sound like in a quieter place?",
  "writing-revision": "Which detail would you miss most if you cut it?",
  "writing-pov": "What could the other person know that this narrator misses?",
  "writing-payoff": "Which early detail makes the ending feel earned?",
};

const prompts: Record<string, string> = {
  "art-depth": "Switch between None and Strong. Which ridge loses the most contrast?",
  "art-color": "What happens to the gray centers when you swap their backgrounds?",
  "film-light": "Which side of the face is in shadow when you move the key light to your right?",
  "music-mood": "Which note changes when you switch from C major to C minor?",
  "space-gravity": "What stays the same on each jump, and what changes with gravity?",
  "math-scale": "How many copies of the first square fit in the doubled square?",
  "math-chance": "How many independent coin flips does each sequence take?",
  "science-ice": "What would happen to the water at the surface if the ice sank?",
};

/** Local reflections are prompts, not grades. No minimum length or online request. */
export function writingFeedback(entry: string, lesson: WritingLesson): WritingNotes {
  const text = entry.replace(/\s+/g, " ").trim();
  if (lesson.id === "science-shadow") return shadowFeedback(text);
  if (!text) return { praise: "You can skip this part.", suggestion: lesson.activity };
  const unsure = /\b(not sure|unsure|don['’]t know|do not know|no idea|can['’]t tell)\b/i.test(text);
  const praise = unsure
    ? "It’s fine to compare the examples before deciding."
    : lesson.interest === "writing"
      ? "Read your draft aloud once."
      : "Try checking your idea against the activity.";
  if (lesson.id === "writing-theme" || (!lesson.id && lesson.activity === "Invent two different plots about patience.")) {
    const pieces = entry.split(/[\n.!?]+/).map(part => part.trim())
      .filter(part => part && !/^(?:the )?theme\b|^both\b/i.test(part));
    const theme = /\bpatience\b/i.test(text) ? "You named patience as the theme. " : "";
    return pieces.length >= 2
      ? { praise: theme + "Compare your two separate examples.", suggestion: "Which choice in each plot shows patience?" }
      : { praise: theme || praise, suggestion: "What second plot could show patience in a different way?" };
  }
  if (lesson.interest === "writing") return {
    praise, suggestion: writingPrompts[lesson.id ?? ""] ?? lesson.activity,
  };
  return {
    praise,
    suggestion: prompts[lesson.id ?? ""] ??
      ((lesson.hook ?? lesson.insight) + " Which part of the example helps explain that?"),
  };
}
