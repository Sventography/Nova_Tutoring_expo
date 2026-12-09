export type WritingLesson = { insight: string };

/**
 * Friendly, on-device response to a short piece of writing.
 * It quotes what the learner wrote and points at the lesson.
 * It does not call a model and does not assign a grade.
 */
export function writingFeedback(entry: string, lesson: WritingLesson): string {
  const text = entry.replace(/\s+/g, " ").trim();
  if (text.length < 20) {
    return "That's a start. Add another sentence about what you noticed.";
  }
  const sentence = text.split(/[.!?]/).map((part) => part.trim()).find((part) => part.length > 12) ?? text;
  const echo = sentence.length > 90 ? `${sentence.slice(0, 87)}…` : sentence;
  const idea = lesson.insight.split(/[.!?]/).map((part) => part.trim()).find(Boolean) ?? lesson.insight.trim();
  return `You wrote: “${echo}” The lesson adds this: ${idea}`;
}
