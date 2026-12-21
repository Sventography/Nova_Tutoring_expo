import { NIGHT_GOLD_TEXT_PAIRS, contrastRatio, palettePassesWcagAa } from "./palette";

describe("Night Studio Black & Gold contrast", () => {
  test("every text/surface pair meets WCAG AA 4.5:1", () => {
    for (const pair of NIGHT_GOLD_TEXT_PAIRS) {
      const ratio = contrastRatio(pair.foreground, pair.background);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
    expect(palettePassesWcagAa()).toBe(true);
  });
});
