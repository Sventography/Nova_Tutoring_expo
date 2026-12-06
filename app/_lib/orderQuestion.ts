/** Pure helpers for the one drag-to-order quiz item. */

export const ORDER_STEP_COUNT = 3;

export function orderSteps(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length !== ORDER_STEP_COUNT) return null;

  const steps = value.map((step) => String(step ?? "").trim());
  if (steps.some((step) => !step)) return null;

  const keys = new Set(
    steps.map((step) => step.toLowerCase().replace(/\s+/g, " "))
  );
  if (keys.size !== ORDER_STEP_COUNT) return null;

  return steps;
}

/** Shuffled steps that are never already in the correct order. */
export function dealSteps(steps: readonly string[]): string[] {
  const copy = [...steps];

  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }

  const alreadyCorrect = copy.every((step, index) => step === steps[index]);
  if (alreadyCorrect && copy.length > 1) {
    [copy[0], copy[1]] = [copy[1], copy[0]];
  }

  return copy;
}

export function moveStep(
  order: string[],
  label: string,
  toIndex: number
): string[] {
  const from = order.indexOf(label);
  if (from < 0 || from === toIndex) return order;

  const next = [...order];
  const [item] = next.splice(from, 1);
  const clamped = Math.max(0, Math.min(next.length, toIndex));
  next.splice(clamped, 0, item);
  return next;
}

export function gradeOrder(
  steps: readonly string[],
  placed: Readonly<Record<string, number>>
): Array<"correct" | "wrong"> {
  return steps.map((step, index) =>
    placed[step] === index ? "correct" : "wrong"
  );
}
