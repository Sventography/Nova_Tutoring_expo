export type WritingLesson = {
  title: string;
  activity: string;
  insight: string;
};

export type WritingNotes = {
  praise: string;
  suggestion: string;
};

function words(value: string): string[] {
  return value.toLowerCase().match(/[a-z][a-z'-]{3,}/g) ?? [];
}

function sentences(value: string): string[] {
  return value
    .split(/[\n.!?]+/)
    .map((part) => part.trim())
    .filter((part) => part.split(/\s+/).length >= 4);
}

function examples(value: string): string[] {
  return sentences(value).filter((part) => !/^(the )?theme\b/i.test(part));
}

function wantsTwo(activity: string): boolean {
  return /\b(two|2)\b/i.test(activity) && /\b(plot|story|version|sentence|perspective|payoff|example)s?\b/i.test(activity);
}

function themeWord(activity: string): string | undefined {
  const match = activity.match(/\b(?:about|of|for)\s+([a-z][a-z'-]{3,})/i);
  return match?.[1]?.toLowerCase();
}

/**
 * Local notes on a piece of writing. Checks the activity's own criteria
 * (a second example, a named theme, length, and lesson words) and returns
 * one encouragement plus one next step. It does not call a model.
 */
export function writingFeedback(entry: string, lesson: WritingLesson): WritingNotes {
  const text = entry.replace(/\s+/g, " ").trim();
  const count = text ? text.split(/\s+/).length : 0;
  if (count < 8) {
    return {
      praise: "You started. That is the hard part.",
      suggestion: "Write at least a couple of sentences so there is something to respond to.",
    };
  }

  const pieces = examples(text);
  const lower = text.toLowerCase();
  const theme = themeWord(lesson.activity);
  const namedTheme = !!theme && lower.includes(theme);
  const twoAsked = wantsTwo(lesson.activity);
  const hasTwo = pieces.length >= 2;
  const lessonWords = [...new Set(words(`${lesson.insight} ${lesson.activity}`))]
    .filter((word) => !["this", "that", "with", "from", "your", "what", "when", "they", "them", "into", "about", "through"].includes(word));
  const used = lessonWords.filter((word) => lower.includes(word)).slice(0, 3);

  const praises: string[] = [];
  if (namedTheme && theme) praises.push(`You named the theme “${theme}.”`);
  if (twoAsked && hasTwo) praises.push("You gave two separate examples, which is what this activity asks for.");
  else if (!twoAsked && pieces.length >= 1) praises.push(`You put the idea in your own words: “${pieces[0].slice(0, 80)}.”`);
  if (used.length) praises.push(`You used lesson language (${used.join(", ")}).`);
  if (count >= 25 && praises.length < 2) praises.push("You wrote enough to see how you are thinking.");
  if (!praises.length) praises.push("You wrote something of your own, and that is worth keeping.");

  let suggestion: string;
  if (twoAsked && !hasTwo) {
    suggestion = theme
      ? `Add a second plot that also shows ${theme}, different from the one you already wrote.`
      : "Add a second example so the two can be compared.";
  } else if (theme && !namedTheme) {
    suggestion = `Name the theme “${theme}” in the writing so a reader can see it.`;
  } else if (count < 20) {
    suggestion = "Add one more sentence about what changes for the people in the story.";
  } else if (used.length === 0) {
    suggestion = "Borrow one word from the lesson and show what it looks like in your example.";
  } else {
    suggestion = "Read it once aloud and cut any sentence that does not change the idea.";
  }

  return { praise: praises.slice(0, 2).join(" "), suggestion };
}
