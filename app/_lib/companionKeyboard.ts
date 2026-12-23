/**
 * Temporary companion placement while the keyboard is open.
 * `lift` is how far to move the saved position up. Scale and opacity
 * are visual only; the saved place is not rewritten.
 */
export function companionKeyboardShift(input: {
  y: number;
  height: number;
  screenHeight: number;
  keyboardHeight: number;
  composerClearance: number;
}): { lift: number; scale: number; opacity: number } {
  const keyboardHeight = Number.isFinite(input.keyboardHeight) ? input.keyboardHeight : 0;
  if (keyboardHeight <= 0) return { lift: 0, scale: 1, opacity: 1 };
  const y = Number.isFinite(input.y) ? input.y : 0;
  const height = Number.isFinite(input.height) && input.height > 0 ? input.height : 0;
  const screenHeight = Number.isFinite(input.screenHeight) ? input.screenHeight : 0;
  const clearance = Number.isFinite(input.composerClearance) ? input.composerClearance : 0;
  const bottom = y + height;
  const limit = screenHeight - keyboardHeight - clearance;
  const overlap = bottom - limit;
  return {
    lift: overlap > 8 ? overlap + 16 : 0,
    scale: 0.62,
    opacity: 0.38,
  };
}
