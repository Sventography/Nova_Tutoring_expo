export type Position = { x: number; depth: number };
export type Setup = {
  key: Position;
  height: number;
  brightness: number;
  fill: Position | null;
  reflector: boolean;
  /** Rim / back light. Absent or null leaves the original portrait math unchanged. */
  back: Position | null;
  /** 0 keeps hard shadows. Higher values ease the contrast. */
  softness: number;
};

export const SETUP_KEY = "@nova/discover/lighting-setup/v1";
export const DEFAULT: Setup = {
  key: { x: 0, depth: 0.72 }, height: 20, brightness: 75, fill: null, reflector: false, back: null, softness: 0,
};
export const BUTTERFLY: Setup = {
  ...DEFAULT, key: { x: 0, depth: 0.9 }, height: 55, brightness: 80,
};
export const SPLIT: Setup = {
  ...DEFAULT, key: { x: -0.95, depth: 0.4 }, height: 15, brightness: 90,
};
export const LOOP: Setup = {
  ...DEFAULT, key: { x: -0.4, depth: 0.78 }, height: 30, brightness: 85,
};
export const REMBRANDT: Setup = {
  ...DEFAULT, key: { x: -0.65, depth: 0.65 }, height: 35, brightness: 90,
};
// The ad’s key is 60° camera right and 30° above the eyes.
export const AD_SETUP: Setup = {
  ...DEFAULT, key: { x: Math.sqrt(3) * 0.45, depth: 0.45 }, height: 30,
  brightness: 90, softness: 45, fill: { x: -0.9 * Math.tan(Math.PI / 12), depth: 0.9 },
};
export const FILL_START: Position = { x: 0.75, depth: 0.58 };

export function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function moveLight(from: Position, dx: number, dy: number, width: number, height: number): Position {
  return {
    x: clamp(from.x + 2 * dx / width, -1, 1),
    depth: clamp(from.depth + 0.68 * dy / height, 0.32, 1),
  };
}

export function dragPortrait(start: Setup, dx: number, dy: number, span: number) {
  const size = Math.max(1, span);
  return {
    key: { ...start.key, x: clamp(start.key.x + 2 * dx / size, -1, 1) },
    height: Math.round(clamp(start.height - 65 * dy / size, 0, 65)),
  };
}

export function decodeSetup(raw: string): Setup {
  const saved = JSON.parse(raw);
  const inRange = (value: unknown, min: number, max: number): value is number =>
    typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
  const position = (p: Position | null) =>
    p && inRange(p.x, -1, 1) && inRange(p.depth, 0.32, 1);
  const back = saved.back == null ? null : saved.back;
  const softness = saved.softness == null ? 0 : saved.softness;
  if (saved?.version !== 1 || !position(saved.key) ||
    !inRange(saved.height, 0, 65) || !inRange(saved.brightness, 0, 100) ||
    (saved.fill !== null && !position(saved.fill)) || typeof saved.reflector !== "boolean" ||
    (back !== null && !position(back)) || !inRange(softness, 0, 100)) {
    throw new Error("Invalid saved lighting setup");
  }
  return {
    key: { x: saved.key.x, depth: saved.key.depth },
    height: saved.height,
    brightness: saved.brightness,
    fill: saved.fill && { x: saved.fill.x, depth: saved.fill.depth },
    reflector: saved.reflector,
    back: back && { x: back.x, depth: back.depth },
    softness,
  };
}

export type LightingPattern = "Rembrandt" | "butterfly" | "split" | "loop" | "your own mix";

/** Name the familiar portrait pattern, if the key light is close to one. */
export function lightingPattern(setup: Setup): LightingPattern {
  const angle = Math.abs(Math.atan2(setup.key.x, setup.key.depth) * 180 / Math.PI);
  if (angle < 12 && setup.height >= 45) return "butterfly";
  if (angle >= 65 && setup.height < 30) return "split";
  if (Math.abs(angle - 45) <= 12 && Math.abs(setup.height - 35) <= 12 && setup.brightness >= 70) return "Rembrandt";
  if (angle >= 25 && angle <= 40 && setup.height >= 20 && setup.height <= 45) return "loop";
  return "your own mix";
}

export function lighting(setup: Setup) {
  const { key, height, brightness, fill, reflector } = setup;
  const angle = Math.atan2(key.x, key.depth);
  const side = Math.sin(angle);
  const elevation = height * Math.PI / 180;
  const keyPower = brightness / 100 * 0.85 / (0.43 + key.x ** 2 + key.depth ** 2);
  const fillPower = fill ? 0.21 / (0.45 + fill.x ** 2 + fill.depth ** 2) : 0;
  const fillSide = fill ? Math.sin(Math.atan2(fill.x, fill.depth)) : 0;
  const back = setup.back;
  const backPower = back ? 0.28 / (0.5 + back.x ** 2 + back.depth ** 2) : 0;
  const backSide = back ? Math.sin(Math.atan2(back.x, back.depth)) : 0;
  const bounce = reflector ? Math.min(0.19, keyPower * 0.19) : 0;
  const softness = clamp(setup.softness ?? 0, 0, 100) / 100;
  const shade = (normalX: number, normalY: number) => {
    const hard = clamp(0.16 + bounce + keyPower * Math.max(0,
      Math.cos(elevation) * (normalX * side + 0.63 * Math.cos(angle)) + normalY * Math.sin(elevation)) +
      fillPower * (0.69 + normalX * fillSide), 0, 1);
    // Softness eases contrast. Zero softness returns the original hard value.
    return softness === 0 ? hard : clamp(hard * (1 - softness * 0.45) + 0.42 * softness, 0, 1);
  };
  const rim = backPower === 0 ? 0 : clamp(backPower * (0.4 + Math.abs(backSide)), 0, 0.85);
  // Estimate the pattern for accessibility and older saved setups.
  // The patch tapers away with angle and height, including mirrored lighting.
  const triangle = Math.max(0, 1 - Math.abs(Math.abs(angle) * 180 / Math.PI - 45) / 19) *
    Math.max(0, 1 - Math.abs(height - 35) / 22) * Math.min(1, keyPower * 1.65);
  const farFill = fillPower * (0.69 - Math.sign(side) * 0.6 * fillSide);
  return {
    left: shade(-0.72, 0.14),
    right: shade(0.72, 0.14),
    forehead: shade(0, 0.50),
    neck: shade(0, -0.58),
    side,
    noseX: -side * 42,
    noseY: 7 + Math.sin(elevation) * 36,
    shadow: clamp((Math.abs(side) * 0.76 + height / 300) * keyPower - bounce - farFill, 0, 0.72),
    triangle,
    rim,
  };
}
