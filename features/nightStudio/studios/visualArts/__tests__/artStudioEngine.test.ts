import {
  buildArtworkCritiquePrompt,
  gradeMediumQuiz,
  harmonyHues,
  harmonySwatches,
  hueDistance,
  scoreComposition,
  scoreGoldenSpiral,
  valueOrderIsValid,
  valueScale,
  wrapHue,
} from "../artStudioEngine";

describe("artStudioEngine color harmony hue math", () => {
  it("wraps hues onto the 0–360 wheel", () => {
    expect(wrapHue(0)).toBe(0);
    expect(wrapHue(360)).toBe(0);
    expect(wrapHue(-30)).toBe(330);
    expect(wrapHue(390)).toBe(30);
  });

  it("measures shortest hue distance", () => {
    expect(hueDistance(10, 350)).toBe(20);
    expect(hueDistance(0, 180)).toBe(180);
  });

  it("builds complementary, analogous, triadic, split-complementary, and tetradic hues", () => {
    expect(harmonyHues(30, "complementary")).toEqual([30, 210]);
    expect(harmonyHues(30, "analogous")).toEqual([0, 30, 60]);
    expect(harmonyHues(0, "triadic")).toEqual([0, 120, 240]);
    expect(harmonyHues(0, "splitComplementary")).toEqual([0, 150, 210]);
    expect(harmonyHues(10, "tetradic")).toEqual([10, 100, 190, 280]);
  });

  it("returns live swatches with hex values", () => {
    const swatches = harmonySwatches({ h: 40, s: 70, l: 50 }, "triadic");
    expect(swatches).toHaveLength(3);
    expect(swatches[0].hex).toMatch(/^#[0-9A-F]{6}$/);
    expect(hueDistance(swatches[0].h, swatches[1].h)).toBe(120);
  });
});

describe("artStudioEngine rule-of-thirds focal scoring", () => {
  it("scores a power-point focal and third-line horizon higher than a dead-center layout", () => {
    const strong = scoreComposition({ x: 1 / 3, y: 1 / 3 }, 1 / 3);
    const weak = scoreComposition({ x: 0.5, y: 0.5 }, 0.5);
    expect(strong.thirds).toBeGreaterThan(90);
    expect(strong.overall).toBeGreaterThan(weak.overall);
    expect(weak.critique.toLowerCase()).toMatch(/center/);
  });

  it("penalizes a subject jammed against the edge", () => {
    const edge = scoreComposition({ x: 0.02, y: 0.5 }, 0.33);
    expect(edge.balance).toBeLessThan(70);
    expect(edge.critique.toLowerCase()).toMatch(/edge/);
  });

  it("scores a focal near the golden spiral", () => {
    expect(scoreGoldenSpiral({ x: 0.62, y: 0.5 })).toBeGreaterThan(40);
  });
});

describe("artStudioEngine value/lighting scale", () => {
  it("keeps the five-step value order for every light direction", () => {
    for (const direction of ["left", "right", "top", "front", "rim"] as const) {
      const scale = valueScale(direction);
      expect(valueOrderIsValid(scale)).toBe(true);
      expect(scale.highlight.value).toBeGreaterThan(scale.midtone.value);
      expect(scale.castShadow.value).toBeLessThan(scale.coreShadow.value);
    }
  });

  it("grades medium quizzes and builds a critique prompt", () => {
    const graded = gradeMediumQuiz({
      "oil-fat": 1,
      "acrylic-dry": 1,
      "water-white": 1,
      "charcoal-edge": 1,
    });
    expect(graded.score).toBe(4);
    const prompt = buildArtworkCritiquePrompt({
      title: "Harbor",
      rubric: { composition: 4, value: 3, color: 5 },
      compositionNote: "Low horizon",
      medium: "oil",
    });
    expect(prompt).toMatch(/Harbor/);
    expect(prompt).toMatch(/Oil/);
  });
});
