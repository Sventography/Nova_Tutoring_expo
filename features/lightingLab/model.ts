export type Position = { x: number; depth: number };
export type Setup = {
  key: Position;
  height: number;
  brightness: number;
  fill: Position | null;
  reflector: boolean;
};

export const SETUP_KEY = "@nova/discover/lighting-setup/v1";
export const DEFAULT: Setup = {
  key: { x: 0, depth: 0.72 }, height: 20, brightness: 75, fill: null, reflector: false,
};
export const REMBRANDT: Setup = {
  ...DEFAULT, key: { x: -0.65, depth: 0.65 }, height: 35, brightness: 90,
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

export function decodeSetup(raw: string): Setup {
  const saved = JSON.parse(raw);
  const inRange = (value: unknown, min: number, max: number): value is number =>
    typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
  const position = (p: Position | null) =>
    p && inRange(p.x, -1, 1) && inRange(p.depth, 0.32, 1);
  if (saved?.version !== 1 || !position(saved.key) ||
    !inRange(saved.height, 0, 65) || !inRange(saved.brightness, 0, 100) ||
    (saved.fill !== null && !position(saved.fill)) || typeof saved.reflector !== "boolean") {
    throw new Error("Invalid saved lighting setup");
  }
  return {
    key: { x: saved.key.x, depth: saved.key.depth },
    height: saved.height,
    brightness: saved.brightness,
    fill: saved.fill && { x: saved.fill.x, depth: saved.fill.depth },
    reflector: saved.reflector,
  };
}

export function lighting(setup: Setup) {
  const { key, height, brightness, fill, reflector } = setup;
  const angle = Math.atan2(key.x, key.depth);
  const side = Math.sin(angle);
  const elevation = height * Math.PI / 180;
  const keyPower = brightness / 100 * 0.85 / (0.43 + key.x ** 2 + key.depth ** 2);
  const fillPower = fill ? 0.21 / (0.45 + fill.x ** 2 + fill.depth ** 2) : 0;
  const fillSide = fill ? Math.sin(Math.atan2(fill.x, fill.depth)) : 0;
  const bounce = reflector ? Math.min(0.19, keyPower * 0.19) : 0;
  const shade = (normalX: number, normalY: number) =>
    clamp(0.16 + bounce + keyPower * Math.max(0,
      Math.cos(elevation) * (normalX * side + 0.63 * Math.cos(angle)) + normalY * Math.sin(elevation)) +
      fillPower * (0.69 + normalX * fillSide), 0, 1);
  // The illustrated nose and cheek masks converge around a raised 45° key.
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
  };
}
