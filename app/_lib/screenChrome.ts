/** Space between the status bar / Dynamic Island and a custom top control. */
export const TOP_CONTROL_GAP = 12;

/** iOS minimum tap target for a back or close control. */
export const BACK_TAP_TARGET = 44;

/**
 * Top padding for a full-screen route whose own header replaces the tab bar.
 * `minimum` keeps the screen's existing content padding when there is no inset
 * (web, or a device without a notch).
 */
export function topSafePadding(insetTop: number, minimum = 0): number {
  const inset = Number.isFinite(insetTop) ? Math.max(0, insetTop) : 0;
  const floor = Number.isFinite(minimum) ? Math.max(0, minimum) : 0;
  return Math.max(floor, inset + TOP_CONTROL_GAP);
}
