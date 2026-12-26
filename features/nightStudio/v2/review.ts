export type LessonReviewQuestion = {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
};
export type Attempt = { seed: number; answers: Record<string, number> };
export function freshAttempt(): Attempt {
  return { seed: Math.floor(Math.random() * 0x100000000), answers: {} };
}

// Restore the same choices after a restart, keep the original answer index for grading.
export function optionOrder(question: { id: string; options: readonly string[] }, seed: number) {
  let state = seed;
  for (const c of question.id) state = Math.imul(state ^ c.charCodeAt(0), 16777619) >>> 0;
  const positions = question.options.map((_, i) => i);
  for (let i = positions.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((state / 4294967296) * (i + 1));
    [positions[i], positions[j]] = [positions[j], positions[i]];
  }
  return positions;
}
export function answerOnce(attempt: Attempt, id: string, index: number) {
  if (attempt.answers[id] !== undefined) return attempt;
  return { ...attempt, answers: { ...attempt.answers, [id]: index } };
}
