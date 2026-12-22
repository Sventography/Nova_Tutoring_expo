import {
  CONTRAST_AA,
  VISUAL_ARTS_THEME,
  WAVE2_CONTRAST_PAIRS,
  contrastRatio,
  meetsWcagAa,
} from "../theme";

describe("Wave 2 WCAG AA contrast tokens", () => {
  it("keeps every painted text pair at or above 4.5:1", () => {
    for (const pair of WAVE2_CONTRAST_PAIRS) {
      const ratio = contrastRatio(pair.fg, pair.bg);
      expect(ratio).toBeGreaterThanOrEqual(CONTRAST_AA);
      expect(meetsWcagAa(pair.fg, pair.bg)).toBe(true);
    }
  });

  it("uses the signature Black & Gold tokens", () => {
    expect(VISUAL_ARTS_THEME.bg).toBe("#09090B");
    expect(VISUAL_ARTS_THEME.surface).toBe("#141418");
    expect(VISUAL_ARTS_THEME.border).toBe("#1F1F26");
    expect(VISUAL_ARTS_THEME.gold).toBe("#D4AF37");
    expect(VISUAL_ARTS_THEME.goldBright).toBe("#F5D77F");
    expect(VISUAL_ARTS_THEME.text).toBe("#F8F7F4");
    expect(VISUAL_ARTS_THEME.muted).toBe("#B8B3A6");
  });

  it("does not treat ivory-on-gold as body text", () => {
    expect(contrastRatio(VISUAL_ARTS_THEME.text, VISUAL_ARTS_THEME.gold)).toBeLessThan(CONTRAST_AA);
    expect(contrastRatio(VISUAL_ARTS_THEME.ink, VISUAL_ARTS_THEME.gold)).toBeGreaterThanOrEqual(CONTRAST_AA);
  });
});
