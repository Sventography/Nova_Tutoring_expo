import {
  GOLDEN_SPIRAL_CENTER,
  buildArtworkCritiquePrompt,
  goldenSpiralCanvasPoints,
  goldenSpiralPoint,
  gradeMediumQuiz,
  harmonyHues,
  harmonySwatches,
  hueDistance,
  layerOrderIsCorrect,
  LIGHT_DIRECTION_LABELS,
  mediumQuizFor,
  RUBRIC_LABELS,
  scoreComposition,
  scoreGoldenSpiral,
  scoreLeadingLines,
  shuffledLayering,
  VALUE_STEP_LABELS,
  valueOrderHint,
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

  it("aligns the drawn golden spiral with the score focal at (0.62, 0.5)", () => {
    expect(GOLDEN_SPIRAL_CENTER).toEqual({ x: 0.62, y: 0.5 });
    const start = goldenSpiralPoint(0);
    expect(Math.hypot(start.x - GOLDEN_SPIRAL_CENTER.x, start.y - GOLDEN_SPIRAL_CENTER.y)).toBeLessThan(0.05);
    const canvas = goldenSpiralCanvasPoints(320, 200, 36);
    expect(canvas[0].x).toBeCloseTo(start.x * 320, 5);
    expect(canvas[0].y).toBeCloseTo(start.y * 200, 5);
    expect(scoreGoldenSpiral(GOLDEN_SPIRAL_CENTER)).toBeGreaterThan(scoreGoldenSpiral({ x: 0.2, y: 0.2 }));
  });

  it("scores leading lines by proximity to the drawn receding lines", () => {
    const vanishing = { x: 0.62, y: 0.42 };
    const onLine = { x: 0.31, y: 0.71 };
    const offLine = { x: 0.08, y: 0.18 };
    expect(scoreLeadingLines(onLine, vanishing)).toBeGreaterThan(scoreLeadingLines(offLine, vanishing));
    expect(scoreLeadingLines({ x: 0.5, y: 0.5 }, vanishing)).toBeGreaterThan(40);
  });
});

describe("artStudioEngine value/lighting scale", () => {
  it("keeps the five-step value order for every light direction", () => {
    for (const direction of ["left", "right", "top", "front", "rim"] as const) {
      const scale = valueScale(direction);
      expect(valueOrderIsValid(scale, direction)).toBe(true);
      expect(scale.highlight.value).toBeGreaterThan(scale.midtone.value);
      expect(scale.castShadow.value).toBeLessThanOrEqual(scale.coreShadow.value);
    }
  });

  it("does not flag front lighting as a broken value order", () => {
    const front = valueScale("front");
    expect(front.reflectedLight.value).toBeCloseTo(front.coreShadow.value, 5);
    expect(valueOrderIsValid(front, "front")).toBe(true);
    expect(valueOrderHint("front", front).toLowerCase()).toMatch(/soft|expected/);
    expect(valueOrderHint("front", front)).not.toMatch(/Value order broke/);
  });

  it("humanizes medium, value, light, and rubric labels", () => {
    expect(VALUE_STEP_LABELS.coreShadow).toBe("Core shadow");
    expect(VALUE_STEP_LABELS.reflectedLight).toBe("Reflected light");
    expect(VALUE_STEP_LABELS.castShadow).toBe("Cast shadow");
    expect(LIGHT_DIRECTION_LABELS.left).toBe("From the left");
    expect(LIGHT_DIRECTION_LABELS.rim).toBe("Rim light (from behind)");
    expect(RUBRIC_LABELS.value).toBe("Light & shadow");
  });

  it("grades medium quizzes and builds a critique prompt", () => {
    const graded = gradeMediumQuiz({
      "oil-fat": 1,
      "acrylic-dry": 1,
      "water-white": 1,
      "charcoal-edge": 1,
    });
    expect(graded.score).toBe(4);
    expect(mediumQuizFor("oil")).toHaveLength(1);
    expect(gradeMediumQuiz({ "oil-fat": 1 }, "oil").total).toBe(1);
    const shuffled = shuffledLayering("oil", 9);
    expect(layerOrderIsCorrect("oil", shuffled)).toBe(false);
    expect(layerOrderIsCorrect("oil", ["Thin imprimatura", "Block-in midtones", "Build lights thicker", "Glaze shadows last"])).toBe(true);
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
