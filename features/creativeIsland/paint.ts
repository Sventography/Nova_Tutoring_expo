/** Small, deterministic paint model for the isolated Creative Island prototype. */
export const MAX_STROKES = 64;
export const MAX_STROKE_POINTS = 240;
export const MAX_POUR_BLOBS = 90;
export const MAX_TITLE_LENGTH = 72;

export type PaintPoint = { x: number; y: number };
export type PaintTilt = { x: number; y: number };
export type PaintStroke = {
  id: string;
  color: string;
  width: number;
  points: PaintPoint[];
};
export type PourBlob = {
  id: string;
  color: string;
  x: number;
  y: number;
  radius: number;
  originalRadius: number;
  vx: number;
  vy: number;
  stretch: number;
  angle: number;
  phase: number;
};
export type PaintState = {
  background: string;
  strokes: PaintStroke[];
  blobs: PourBlob[];
};
export type PaintArtwork = PaintState & {
  id: string;
  title: string;
  createdAt: string;
};

export const PAINT_PALETTES = {
  Lagoon: ["#183f56", "#208aa0", "#75d6c3", "#e2bd76", "#f6eee0"],
  Nebula: ["#221844", "#63418f", "#b779b8", "#57adbb", "#f2d090"],
  Ember: ["#43263d", "#ae4557", "#e78654", "#efc170", "#fcf0d7"],
} as const;
export type PaintPalette = keyof typeof PAINT_PALETTES;

const HEX = /^#[0-9a-f]{6}$/i;
export function clamp(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}
export function normalizePoint(x: number, y: number, width: number, height: number): PaintPoint {
  return { x: clamp(x / Math.max(1, width), 0, 1), y: clamp(y / Math.max(1, height), 0, 1) };
}
export function cleanColor(color: string, fallback = "#183f56"): string {
  return HEX.test(color) ? color.toLowerCase() : fallback;
}
export function emptyPainting(): PaintState {
  return { background: "#f4eee2", strokes: [], blobs: [] };
}
export function hasPaint(paint: PaintState): boolean {
  return paint.blobs.length > 0 || paint.strokes.some((stroke) => stroke.points.length > 0);
}

export function startStroke(paint: PaintState, point: PaintPoint, color: string, width: number, id: string): PaintState {
  if (paint.strokes.length >= MAX_STROKES) return paint;
  return {
    ...paint,
    strokes: [...paint.strokes, {
      id,
      color: cleanColor(color),
      width: clamp(width, 0.004, 0.08),
      points: [{ x: clamp(point.x, 0, 1), y: clamp(point.y, 0, 1) }],
    }],
  };
}

export function extendStroke(paint: PaintState, point: PaintPoint): PaintState {
  const last = paint.strokes[paint.strokes.length - 1];
  if (!last) return paint;
  const next = { x: clamp(point.x, 0, 1), y: clamp(point.y, 0, 1) };
  const previous = last.points[last.points.length - 1];
  if (Math.hypot(next.x - previous.x, next.y - previous.y) < 0.003) return paint;
  const points = last.points.length >= MAX_STROKE_POINTS
    ? last.points.filter((_, index) => index % 2 === 0 || index === last.points.length - 1)
    : last.points;
  return { ...paint, strokes: [...paint.strokes.slice(0, -1), { ...last, points: [...points, next] }] };
}

/** A colour blend for a soft pigment edge, not a physical subtractive-pigment solver. */
export function mixHex(first: string, second: string, ratio: number): string {
  const a = cleanColor(first).slice(1);
  const b = cleanColor(second).slice(1);
  const t = clamp(ratio, 0, 1);
  return "#" + [0, 2, 4].map((offset) => {
    const channel = Math.round(parseInt(a.slice(offset, offset + 2), 16) * (1 - t) + parseInt(b.slice(offset, offset + 2), 16) * t);
    return channel.toString(16).padStart(2, "0");
  }).join("");
}

/** Layered puddles give an inexpensive first impression of a dirty pour. */
export function pourPaint(paint: PaintState, point: PaintPoint, palette: PaintPalette, id: string): PaintState {
  const colors = PAINT_PALETTES[palette] || PAINT_PALETTES.Lagoon;
  const amount = Math.min(18, MAX_POUR_BLOBS - paint.blobs.length);
  if (amount <= 0) return paint;
  const blobs: PourBlob[] = [];
  for (let i = 0; i < amount; i += 1) {
    const phase = i * 2.39996;
    const spread = 0.01 + i * 0.0038;
    const radius = 0.095 - (i % 6) * 0.011;
    blobs.push({
      id: `${id}-${i}`,
      color: i % 3 === 0 ? mixHex(colors[i % colors.length], colors[(i + 1) % colors.length], 0.16) : colors[i % colors.length],
      x: clamp(point.x + Math.cos(phase) * spread, 0.08, 0.92),
      y: clamp(point.y + Math.sin(phase) * spread, 0.08, 0.92),
      radius,
      originalRadius: radius,
      vx: 0,
      vy: 0,
      stretch: 1,
      angle: phase,
      phase,
    });
  }
  return { ...paint, blobs: [...paint.blobs, ...blobs] };
}

/** Bounded damped flow. This is a playful pooling approximation, not fluid dynamics. */
export function advancePaint(paint: PaintState, tilt: PaintTilt, seconds: number, viscosity: number): PaintState {
  if (paint.blobs.length === 0) return paint;
  const dt = clamp(seconds, 0, 0.05);
  if (!dt) return paint;
  const tx = clamp(Number.isFinite(tilt.x) ? tilt.x : 0, -1, 1);
  const ty = clamp(Number.isFinite(tilt.y) ? tilt.y : 0, -1, 1);
  const weight = clamp(viscosity, 0.15, 1);
  const ease = 1 - Math.exp(-dt * 5);
  let changed = false;
  const blobs = paint.blobs.map((blob) => {
    const targetX = tx * (0.07 + blob.originalRadius * 0.5) * (1.15 - weight);
    const targetY = ty * (0.07 + blob.originalRadius * 0.5) * (1.15 - weight);
    const vx = blob.vx + (targetX - blob.vx) * ease;
    const vy = blob.vy + (targetY - blob.vy) * ease;
    const radius = Math.min(blob.originalRadius * 1.42, blob.radius + dt * 0.0016 * (1.15 - weight));
    const x = clamp(blob.x + vx * dt, radius * 0.45, 1 - radius * 0.45);
    const y = clamp(blob.y + vy * dt, radius * 0.45, 1 - radius * 0.45);
    const speed = Math.hypot(vx, vy);
    const stretch = 1 + Math.min(0.6, speed * 5);
    const angle = speed > 0.001 ? Math.atan2(vy, vx) : blob.angle;
    if (Math.abs(x - blob.x) + Math.abs(y - blob.y) + Math.abs(radius - blob.radius) + Math.abs(stretch - blob.stretch) > 0.000001) changed = true;
    return { ...blob, x, y, radius, vx, vy, stretch, angle };
  });
  return changed ? { ...paint, blobs } : paint;
}

export function strokePath(stroke: PaintStroke, width: number, height: number): string {
  return stroke.points.map((point, i) => `${i === 0 ? "M" : "L"}${(point.x * width).toFixed(1)},${(point.y * height).toFixed(1)}`).join(" ");
}

export function blobPath(blob: PourBlob, width: number, height: number): string {
  const radius = blob.radius * Math.min(width, height);
  const c = Math.cos(blob.angle);
  const s = Math.sin(blob.angle);
  const points: string[] = [];
  for (let i = 0; i < 28; i += 1) {
    const a = (i / 28) * Math.PI * 2;
    const ripple = 1 + Math.sin(a * 3 + blob.phase) * 0.11 + Math.cos(a * 5 - blob.phase) * 0.045;
    const lx = Math.cos(a) * radius * ripple * blob.stretch;
    const ly = Math.sin(a) * radius * ripple / Math.sqrt(blob.stretch);
    points.push(`${i ? "L" : "M"}${(blob.x * width + lx * c - ly * s).toFixed(1)},${(blob.y * height + lx * s + ly * c).toFixed(1)}`);
  }
  return points.join(" ") + " Z";
}

export function tiltFromOrientation(beta: number, gamma: number, baseline: { beta: number; gamma: number }, screenAngle: number): PaintTilt {
  if (![beta, gamma, baseline.beta, baseline.gamma, screenAngle].every(Number.isFinite)) return { x: 0, y: 0 };
  const deltaBeta = ((beta - baseline.beta + 540) % 360) - 180;
  const deltaGamma = gamma - baseline.gamma;
  const a = screenAngle * Math.PI / 180;
  return {
    x: clamp((deltaGamma * Math.cos(a) + deltaBeta * Math.sin(a)) / 35, -1, 1),
    y: clamp((deltaBeta * Math.cos(a) - deltaGamma * Math.sin(a)) / 35, -1, 1),
  };
}

/** Bounded immutable snapshot; no device readings, account IDs or remote URLs are saved. */
export function makeArtwork(paint: PaintState, title: string, id: string, now: Date = new Date()): PaintArtwork | null {
  if (!hasPaint(paint)) return null;
  return {
    id: id.slice(0, 96),
    title: title.trim().slice(0, MAX_TITLE_LENGTH) || "Untitled study",
    createdAt: now.toISOString(),
    background: cleanColor(paint.background, "#f4eee2"),
    strokes: paint.strokes.slice(0, MAX_STROKES).map((stroke) => ({
      id: stroke.id.slice(0, 96),
      color: cleanColor(stroke.color),
      width: clamp(stroke.width, 0.004, 0.08),
      points: stroke.points.slice(0, MAX_STROKE_POINTS).map((point) => ({ x: clamp(point.x, 0, 1), y: clamp(point.y, 0, 1) })),
    })),
    blobs: paint.blobs.slice(0, MAX_POUR_BLOBS).map((blob) => ({
      id: blob.id.slice(0, 96), color: cleanColor(blob.color),
      x: clamp(blob.x, 0, 1), y: clamp(blob.y, 0, 1),
      radius: clamp(blob.radius, 0.005, 0.2), originalRadius: clamp(blob.originalRadius, 0.005, 0.15),
      vx: 0, vy: 0, stretch: clamp(blob.stretch, 1, 1.6),
      angle: Number.isFinite(blob.angle) ? blob.angle : 0,
      phase: Number.isFinite(blob.phase) ? blob.phase : 0,
    })),
  };
}
