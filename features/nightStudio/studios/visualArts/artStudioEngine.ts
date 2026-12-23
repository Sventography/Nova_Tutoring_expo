/** Pure painting & drawing craft math. No React Native imports. */

import { contrastRatio, parseHex } from "./theme";

export type HarmonyKind =
  | "complementary"
  | "analogous"
  | "triadic"
  | "splitComplementary"
  | "tetradic";

export type Hsl = { h: number; s: number; l: number };
export type Rgb = { r: number; g: number; b: number };
export type Point = { x: number; y: number };
export type LightDirection = "left" | "right" | "top" | "front" | "rim";
export type ValueStep = "highlight" | "midtone" | "coreShadow" | "reflectedLight" | "castShadow";
export type MediumId = "oil" | "acrylic" | "watercolor" | "charcoal";

export const HARMONY_KINDS: HarmonyKind[] = [
  "complementary",
  "analogous",
  "triadic",
  "splitComplementary",
  "tetradic",
];

export const VALUE_STEPS: ValueStep[] = [
  "highlight",
  "midtone",
  "coreShadow",
  "reflectedLight",
  "castShadow",
];

export const LIGHT_DIRECTIONS: LightDirection[] = ["left", "right", "top", "front", "rim"];

export function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function wrapHue(hue: number) {
  const wrapped = hue % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

/** Shortest distance around the 360° wheel, 0–180. */
export function hueDistance(a: number, b: number) {
  const delta = Math.abs(wrapHue(a) - wrapHue(b));
  return Math.min(delta, 360 - delta);
}

export function harmonyHues(baseHue: number, kind: HarmonyKind): number[] {
  const h = wrapHue(baseHue);
  switch (kind) {
    case "complementary":
      return [h, wrapHue(h + 180)];
    case "analogous":
      return [wrapHue(h - 30), h, wrapHue(h + 30)];
    case "triadic":
      return [h, wrapHue(h + 120), wrapHue(h + 240)];
    case "splitComplementary":
      return [h, wrapHue(h + 150), wrapHue(h + 210)];
    case "tetradic":
      return [h, wrapHue(h + 90), wrapHue(h + 180), wrapHue(h + 270)];
  }
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hue = wrapHue(h) / 360;
  const sat = clamp(s, 0, 100) / 100;
  const lit = clamp(l, 0, 100) / 100;
  if (sat === 0) {
    const v = Math.round(lit * 255);
    return { r: v, g: v, b: v };
  }
  const q = lit < 0.5 ? lit * (1 + sat) : lit + sat - lit * sat;
  const p = 2 * lit - q;
  const hue2rgb = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return {
    r: Math.round(hue2rgb(hue + 1 / 3) * 255),
    g: Math.round(hue2rgb(hue) * 255),
    b: Math.round(hue2rgb(hue - 1 / 3) * 255),
  };
}

export function rgbToHex({ r, g, b }: Rgb) {
  const hex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`.toUpperCase();
}

export function hslToHex(hsl: Hsl) {
  return rgbToHex(hslToRgb(hsl));
}

export function hexToHsl(hex: string): Hsl | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

export type HarmonySwatch = Hsl & { hex: string; role: string };

export function harmonySwatches(base: Hsl, kind: HarmonyKind): HarmonySwatch[] {
  const hues = harmonyHues(base.h, kind);
  const roles =
    kind === "complementary"
      ? ["Base", "Complement"]
      : kind === "analogous"
        ? ["Cool neighbor", "Base", "Warm neighbor"]
        : kind === "triadic"
          ? ["Base", "Triad A", "Triad B"]
          : kind === "splitComplementary"
            ? ["Base", "Split A", "Split B"]
            : ["Base", "Tetrad A", "Complement", "Tetrad B"];
  return hues.map((h, i) => {
    const hsl = { h, s: clamp(base.s, 0, 100), l: clamp(base.l, 8, 92) };
    return { ...hsl, hex: hslToHex(hsl), role: roles[i] ?? `Swatch ${i + 1}` };
  });
}

export function swatchContrast(a: string, b: string) {
  return contrastRatio(a, b);
}

export function harmonyContrastReport(swatches: HarmonySwatch[]) {
  const pairs: Array<{ a: string; b: string; ratio: number; aa: boolean }> = [];
  for (let i = 0; i < swatches.length; i += 1) {
    for (let j = i + 1; j < swatches.length; j += 1) {
      const ratio = swatchContrast(swatches[i].hex, swatches[j].hex);
      pairs.push({
        a: swatches[i].role,
        b: swatches[j].role,
        ratio,
        aa: ratio >= 4.5,
      });
    }
  }
  return pairs;
}

export const THIRD_STOPS = [1 / 3, 2 / 3] as const;

export function powerPoints(): Point[] {
  const pts: Point[] = [];
  for (const x of THIRD_STOPS) {
    for (const y of THIRD_STOPS) pts.push({ x, y });
  }
  return pts;
}

export function nearestPowerPoint(focal: Point): Point {
  let best = powerPoints()[0];
  let bestDist = Infinity;
  for (const pt of powerPoints()) {
    const d = Math.hypot(focal.x - pt.x, focal.y - pt.y);
    if (d < bestDist) {
      best = pt;
      bestDist = d;
    }
  }
  return best;
}

export function distanceToNearestThird(value: number) {
  return Math.min(Math.abs(value - 1 / 3), Math.abs(value - 2 / 3));
}

export type CompositionScore = {
  thirds: number;
  balance: number;
  tension: number;
  horizon: number;
  overall: number;
  critique: string;
  nearestPower: Point;
};

export function scoreComposition(focal: Point, horizonY: number): CompositionScore {
  const x = clamp(focal.x, 0, 1);
  const y = clamp(focal.y, 0, 1);
  const horizon = clamp(horizonY, 0.08, 0.92);
  const nearest = nearestPowerPoint({ x, y });
  const powerDist = Math.hypot(x - nearest.x, y - nearest.y);
  const thirds = clamp(100 - powerDist * 220, 0, 100);

  const centerDist = Math.hypot(x - 0.5, y - 0.5);
  const edgeDist = Math.min(x, 1 - x, y, 1 - y);
  const balance = clamp(100 - Math.abs(x - 0.5) * 70 - (edgeDist < 0.08 ? 35 : 0), 0, 100);
  const tension = clamp(centerDist * 140 + (1 - thirds / 100) * 10, 0, 100);
  const horizonScore = clamp(100 - distanceToNearestThird(horizon) * 260 - (Math.abs(horizon - 0.5) < 0.04 ? 18 : 0), 0, 100);
  const overall = Math.round(thirds * 0.42 + balance * 0.18 + tension * 0.16 + horizonScore * 0.24);

  let critique = "The subject sits near a power point and the horizon avoids a dead-center split.";
  if (powerDist > 0.16 && centerDist < 0.08) {
    critique = "A centered subject feels stable, but it often reads as static. Slide it onto a third intersection to wake the frame.";
  } else if (edgeDist < 0.08) {
    critique = "The subject is kissing the edge. Give it breathing room unless you want deliberate unease.";
  } else if (powerDist > 0.18) {
    critique = "The focal point is floating between guides. Drag it toward the nearest rule-of-thirds intersection.";
  } else if (Math.abs(horizon - 0.5) < 0.05) {
    critique = "A centered horizon cuts the picture in half. Raise it for land, lower it for sky.";
  } else if (tension > 72 && balance < 55) {
    critique = "High tension, lower balance. That can be cinematic if the empty side has a reason — a gaze, a road, a light.";
  }

  return {
    thirds: Math.round(thirds),
    balance: Math.round(balance),
    tension: Math.round(tension),
    horizon: Math.round(horizonScore),
    overall,
    critique,
    nearestPower: nearest,
  };
}

/** Shared golden-spiral eye. OverlayCanvas and scoreGoldenSpiral both use this point. */
export const GOLDEN_SPIRAL_CENTER: Point = { x: 0.62, y: 0.5 };

export function goldenSpiralPoint(t: number, turns = 3.2): Point {
  const clamped = clamp(t, 0, 1);
  const angle = clamped * turns * Math.PI * 2;
  const radius = 0.04 + clamped * 0.46;
  return {
    x: clamp(GOLDEN_SPIRAL_CENTER.x + Math.cos(angle) * radius * 0.92, 0.04, 0.96),
    y: clamp(GOLDEN_SPIRAL_CENTER.y + Math.sin(angle) * radius, 0.04, 0.96),
  };
}

/** Canvas-space samples of the same spiral the score uses. viewBox is typically 320×200. */
export function goldenSpiralCanvasPoints(width = 320, height = 200, samples = 36): Point[] {
  return Array.from({ length: samples }, (_, i) => {
    const point = goldenSpiralPoint(i / Math.max(1, samples - 1));
    return { x: point.x * width, y: point.y * height };
  });
}

export function scoreGoldenSpiral(focal: Point) {
  let best = Infinity;
  for (let i = 0; i <= 48; i += 1) {
    const p = goldenSpiralPoint(i / 48);
    best = Math.min(best, Math.hypot(focal.x - p.x, focal.y - p.y));
  }
  return Math.round(clamp(100 - best * 240, 0, 100));
}

/** Same receding lines OverlayCanvas draws: vanishing point to the two bottom corners. */
export const LEADING_LINE_ENDS: readonly Point[] = [
  { x: 0, y: 1 },
  { x: 1, y: 1 },
];

export function distancePointToSegment(point: Point, start: Point, end: Point) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSq = dx * dx + dy * dy || 1;
  const t = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSq, 0, 1);
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

export function scoreLeadingLines(focal: Point, vanishing: Point) {
  const along = Math.hypot(focal.x - vanishing.x, focal.y - vanishing.y);
  const nearestLine = Math.min(
    ...LEADING_LINE_ENDS.map((end) => distancePointToSegment(focal, vanishing, end)),
  );
  const proximity = clamp(100 - nearestLine * 320, 0, 100);
  const spacing = along > 0.12 && along < 0.82 ? 1 : 0.5;
  const towardCenter = 1 - Math.min(1, Math.hypot(vanishing.x - 0.5, vanishing.y - 0.55) * 1.2);
  return Math.round(clamp(proximity * 0.72 * spacing + towardCenter * 28, 0, 100));
}

const VALUE_NOTES: Record<ValueStep, string> = {
  highlight: "The lightest plane facing the key. Keep it small so it stays precious.",
  midtone: "The local color of the form. Most of the drawing lives here.",
  coreShadow: "The darkest band on the form, just past the terminator. Do not paint it as a hard outline.",
  reflectedLight: "A softer lift inside the shadow from bounced light. It is never as bright as the midtone.",
  castShadow: "The shadow thrown onto the ground. Darkest near contact, softer as it travels.",
};

export function valueScale(direction: LightDirection): Record<ValueStep, { value: number; note: string }> {
  const table: Record<LightDirection, Record<ValueStep, number>> = {
    left: { highlight: 9, midtone: 6, coreShadow: 2, reflectedLight: 3.5, castShadow: 1.5 },
    right: { highlight: 9, midtone: 6, coreShadow: 2, reflectedLight: 3.5, castShadow: 1.5 },
    top: { highlight: 9.5, midtone: 6.5, coreShadow: 2.5, reflectedLight: 3, castShadow: 2 },
    front: { highlight: 8, midtone: 7, coreShadow: 5, reflectedLight: 5, castShadow: 4.2 },
    rim: { highlight: 8.5, midtone: 4.5, coreShadow: 1.5, reflectedLight: 2.5, castShadow: 1 },
  };
  const values = table[direction];
  return {
    highlight: { value: values.highlight, note: VALUE_NOTES.highlight },
    midtone: { value: values.midtone, note: VALUE_NOTES.midtone },
    coreShadow: { value: values.coreShadow, note: VALUE_NOTES.coreShadow },
    reflectedLight: { value: values.reflectedLight, note: VALUE_NOTES.reflectedLight },
    castShadow: { value: values.castShadow, note: VALUE_NOTES.castShadow },
  };
}

export function valueOrderIsValid(
  scale: Record<ValueStep, { value: number }>,
  direction?: LightDirection,
) {
  const highlightHolds = scale.highlight.value > scale.midtone.value;
  const castIsDarkest = scale.coreShadow.value >= scale.castShadow.value;
  if (direction === "front" || Math.abs(scale.reflectedLight.value - scale.coreShadow.value) <= 0.6) {
    // Front light is soft and flat: core shadow and reflected light can sit close together.
    return (
      highlightHolds &&
      scale.midtone.value >= scale.reflectedLight.value &&
      scale.reflectedLight.value >= scale.coreShadow.value - 0.05 &&
      castIsDarkest
    );
  }
  return (
    highlightHolds &&
    scale.midtone.value > scale.reflectedLight.value &&
    scale.reflectedLight.value > scale.coreShadow.value &&
    scale.coreShadow.value > scale.castShadow.value
  );
}

export function valueOrderHint(direction: LightDirection, scale: Record<ValueStep, { value: number }>) {
  if (direction === "front") {
    return valueOrderIsValid(scale, "front")
      ? "Front light is soft. The shadow stays flatter, and that is expected — not a mistake."
      : "Keep the highlight as the lightest note, even when front light softens the shadow.";
  }
  return valueOrderIsValid(scale, direction)
    ? "Value order holds: highlight, midtone, reflected light, core shadow, then cast shadow."
    : "The lightest note should stay the highlight. Relight until the shadow steps stay darker.";
}

export function lightDirectionHint(direction: LightDirection) {
  switch (direction) {
    case "left":
      return "Key from the left: highlight on the left cheek, cast shadow stretching right.";
    case "right":
      return "Key from the right: mirror the left setup. Keep reflected light on the shadow side.";
    case "top":
      return "Overhead light drops the sockets and throws a short cast shadow under the form.";
    case "front":
      return "Frontal light flattens form. Push the core shadow so the drawing does not go pancake-flat.";
    case "rim":
      return "Rim light kisses the contour. The face stays darker; the edge carries the highlight.";
  }
}

export type MediumLesson = {
  id: MediumId;
  name: string;
  layering: string[];
  drying: string;
  blending: string;
  mistake: string;
};

export const MEDIUM_LESSONS: MediumLesson[] = [
  {
    id: "oil",
    name: "Oil",
    layering: ["Thin imprimatura", "Block-in midtones", "Build lights thicker", "Glaze shadows last"],
    drying: "Fat over lean: each later layer should carry more oil so it stays flexible while it cures.",
    blending: "Blend wet-into-wet while the paint is open, then leave edges that need to stay crisp.",
    mistake: "A lean, fast-drying layer on top of a fat underpainting will crack.",
  },
  {
    id: "acrylic",
    name: "Acrylic",
    layering: ["Stain the ground", "Opaque midtones", "Dry-brush lights", "Thin glaze if needed"],
    drying: "Acrylic skins over fast. Work in passages, not the whole canvas at once.",
    blending: "Use a stay-wet palette or a mist of water. Once it tacks, stop scrubbing or you lift the film.",
    mistake: "Trying to blend a half-dry passage tears the paint and muddies the value.",
  },
  {
    id: "watercolor",
    name: "Watercolor",
    layering: ["Reserve whites", "Light wash", "Midtone shapes", "Dark accents last"],
    drying: "Work light to dark. Paper whites are the highlight — you cannot paint them back easily.",
    blending: "Wet-on-wet for soft skies, wet-on-dry for crisp edges. Tilt the board to steer the bloom.",
    mistake: "Going back into a damp wash with a thirsty brush blooms a cauliflower edge.",
  },
  {
    id: "charcoal",
    name: "Charcoal / Graphite",
    layering: ["Gesture", "Mass the shadow", "Lift lights with kneaded eraser", "Sharpen accents"],
    drying: "Dry media never 'dry', but the tooth fills. Fixative too early locks in mud.",
    blending: "Blend large masses with a stump, then redraw the darks so the form stays crisp.",
    mistake: "Smudging every edge kills the drawing. Keep a few sharp accents.",
  },
];

export function mediumById(id: MediumId) {
  return MEDIUM_LESSONS.find((lesson) => lesson.id === id) ?? MEDIUM_LESSONS[0];
}

export function mediumDisplayName(id: MediumId) {
  if (id === "charcoal") return "Charcoal";
  return mediumById(id).name;
}

export const VALUE_STEP_LABELS: Record<ValueStep, string> = {
  highlight: "Highlight",
  midtone: "Midtone",
  coreShadow: "Core shadow",
  reflectedLight: "Reflected light",
  castShadow: "Cast shadow",
};

export const LIGHT_DIRECTION_LABELS: Record<LightDirection, string> = {
  left: "From the left",
  right: "From the right",
  top: "From above",
  front: "From the front",
  rim: "Rim light (from behind)",
};

export const RUBRIC_LABELS = {
  composition: "Composition",
  value: "Light & shadow",
  color: "Color",
} as const;

export function harmonyKindLabel(kind: HarmonyKind) {
  if (kind === "splitComplementary") return "Split complementary";
  return kind[0].toUpperCase() + kind.slice(1);
}

export function contrastPlainEnglish(aa: boolean) {
  if (aa) return "These two colors are different enough in brightness for readable text.";
  return "These two colors are close in brightness, so text in one on the other would be hard to read. Great as a bold accent, not for small text.";
}

export type MediumQuizItem = {
  id: string;
  medium: MediumId;
  prompt: string;
  choices: string[];
  answer: number;
  teach: string;
};

export const MEDIUM_QUIZ: MediumQuizItem[] = [
  {
    id: "oil-fat",
    medium: "oil",
    prompt: "Which oil layer should carry more oil?",
    choices: ["The first thin wash", "Each later layer", "Only the varnish", "None — keep every layer identical"],
    answer: 1,
    teach: "Fat over lean keeps the slower, oil-rich paint on top so the film can move as it cures.",
  },
  {
    id: "acrylic-dry",
    medium: "acrylic",
    prompt: "Acrylic has tacked up. What should you do?",
    choices: ["Scrub harder to blend", "Stop and start a new passage", "Add oil medium", "Wait three days"],
    answer: 1,
    teach: "Once acrylic tacks, blending lifts the film. Finish the passage and move on.",
  },
  {
    id: "water-white",
    medium: "watercolor",
    prompt: "Where do watercolor highlights usually come from?",
    choices: ["White gouache always", "Reserved paper", "Thick oil white", "Charcoal lift"],
    answer: 1,
    teach: "Transparent watercolor keeps the paper as the light. Plan those whites before the first wash.",
  },
  {
    id: "charcoal-edge",
    medium: "charcoal",
    prompt: "After blending a charcoal shadow, what restores form?",
    choices: ["Blend every edge again", "Redraw a few sharp dark accents", "Erase the whole mass", "Spray fixative immediately"],
    answer: 1,
    teach: "Blending unifies the mass. Accents and lost-and-found edges put the drawing back in focus.",
  },
];

export function mediumQuizFor(medium: MediumId) {
  return MEDIUM_QUIZ.filter((item) => item.medium === medium);
}

export function gradeMediumQuiz(answers: Record<string, number>, medium?: MediumId) {
  const items = medium ? mediumQuizFor(medium) : MEDIUM_QUIZ;
  const results = items.map((item) => ({
    id: item.id,
    correct: answers[item.id] === item.answer,
    teach: item.teach,
  }));
  const score = results.filter((item) => item.correct).length;
  return { score, total: items.length, results };
}

export function shuffledLayering(medium: MediumId, seed = 3): string[] {
  const steps = mediumById(medium).layering.slice();
  let state = Math.max(1, Math.floor(seed));
  for (let i = steps.length - 1; i > 0; i -= 1) {
    state = (state * 16807) % 2147483647;
    const j = state % (i + 1);
    [steps[i], steps[j]] = [steps[j], steps[i]];
  }
  if (steps.every((step, index) => step === mediumById(medium).layering[index])) {
    return moveLayerStep(steps, 0, steps.length - 1);
  }
  return steps;
}

export function moveLayerStep(steps: string[], from: number, to: number) {
  if (from < 0 || to < 0 || from >= steps.length || to >= steps.length || from === to) return steps.slice();
  const next = steps.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function layerOrderIsCorrect(medium: MediumId, steps: readonly string[]) {
  const expected = mediumById(medium).layering;
  return steps.length === expected.length && steps.every((step, index) => step === expected[index]);
}

export type ArtworkRubric = {
  composition: number;
  value: number;
  color: number;
};

export function scoreArtworkRubric(rubric: ArtworkRubric) {
  const composition = clamp(Math.round(rubric.composition), 1, 5);
  const value = clamp(Math.round(rubric.value), 1, 5);
  const color = clamp(Math.round(rubric.color), 1, 5);
  const total = composition + value + color;
  const notes: string[] = [];
  if (composition <= 2) notes.push("Rebuild the focal placement before polishing detail.");
  else notes.push("Composition is holding. Check that the eye lands where you intended.");
  if (value <= 2) notes.push("Squint: if the lights and darks collapse, the color cannot save the picture.");
  else notes.push("Value structure is readable. Protect the highlight and keep reflected light quieter than the midtone.");
  if (color <= 2) notes.push("Limit the palette and pick one harmony so the temperature shifts feel intentional.");
  else notes.push("Color is supporting the form. Watch for a second accent that steals the focal point.");
  return { composition, value, color, total, max: 15, notes };
}

export function buildArtworkCritiquePrompt(input: {
  title: string;
  rubric: ArtworkRubric;
  compositionNote: string;
  medium: MediumId;
}) {
  const scored = scoreArtworkRubric(input.rubric);
  return [
    "You are a Night Studio painting mentor. Critique this student artwork in 5 short sentences.",
    "Stay specific, kind, and craft-focused. Do not invent details you cannot see.",
    `Title: ${input.title || "Untitled study"}`,
    `Medium: ${mediumById(input.medium).name}`,
    `Composition ${scored.composition}/5, value ${scored.value}/5, color ${scored.color}/5.`,
    `Student note: ${input.compositionNote || "No extra note."}`,
    "Cover focal placement, value grouping, and one color-harmony suggestion.",
  ].join("\n");
}
