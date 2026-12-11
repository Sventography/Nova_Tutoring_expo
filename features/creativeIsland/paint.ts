/** Small, deterministic paint model for the isolated Creative Island prototype. */
export const MAX_STROKES = 64;
export const MAX_STROKE_POINTS = 240;
export const MAX_POUR_BLOBS = 90;
export const MAX_POUR_DEPOSITS = 32;
export const MAX_POUR_COLORS = 6;
export const MAX_TITLE_LENGTH = 72;

export type PaintPoint = { x: number; y: number; pressure?: number; time?: number };
export type PaintTilt = { x: number; y: number };
export type PaintStroke = {
  id: string;
  color: string;
  width: number;
  points: PaintPoint[];
  order?: number;
};
export type PaintDeposit = { x: number; y: number; radius: number; stretch: number; angle: number; phase: number };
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
  /** Fixed pigment: later tilting never moves an existing deposit. */
  deposits?: PaintDeposit[];
  wetness?: number;
  age?: number;
  order?: number;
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
export const CANVAS_BASES = [
  { name: "Linen", color: "#f4eee2" },
  { name: "White", color: "#ffffff" },
  { name: "Midnight", color: "#142735" },
  { name: "Charcoal", color: "#303239" },
  { name: "Blush", color: "#e8c7bf" },
  { name: "Sea glass", color: "#bed5c8" },
] as const;

const HEX = /^#[0-9a-f]{6}$/i;
export function clamp(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}
export function normalizePoint(x: number, y: number, width: number, height: number, pressure?: number, time?: number): PaintPoint {
  return {
    x: clamp(x / Math.max(1, width), 0, 1), y: clamp(y / Math.max(1, height), 0, 1),
    ...(Number.isFinite(pressure) && pressure! > 0 ? { pressure: clamp(pressure!, 0.15, 1) } : {}),
    ...(Number.isFinite(time) ? { time } : {}),
  };
}
export function cleanColor(color: string, fallback = "#183f56"): string {
  return HEX.test(color) ? color.toLowerCase() : fallback;
}
export function emptyPainting(background = "#f4eee2"): PaintState {
  return { background: cleanColor(background, "#f4eee2"), strokes: [], blobs: [] };
}
export function setCanvasBase(paint: PaintState, color: string): PaintState {
  const background = cleanColor(color, paint.background);
  return background === paint.background ? paint : { ...paint, background };
}
export function hasPaint(paint: PaintState): boolean {
  return paint.blobs.length > 0 || paint.strokes.some((stroke) => stroke.points.length > 0);
}
function nextOrder(paint: PaintState): number {
  return 1 + Math.max(0, ...paint.strokes.map((stroke) => stroke.order ?? 0), ...paint.blobs.map((blob) => blob.order ?? 0));
}

export function startStroke(paint: PaintState, point: PaintPoint, color: string, width: number, id: string): PaintState {
  if (paint.strokes.length >= MAX_STROKES) return paint;
  return {
    ...paint,
    strokes: [...paint.strokes, {
      id,
      color: cleanColor(color),
      width: clamp(width, 0.004, 0.08),
      order: nextOrder(paint),
      points: [{ x: clamp(point.x, 0, 1), y: clamp(point.y, 0, 1), pressure: clamp(point.pressure ?? 0.68, 0.15, 1), ...(Number.isFinite(point.time) ? { time: point.time } : {}) }],
    }],
  };
}

export function extendStroke(paint: PaintState, point: PaintPoint): PaintState {
  const last = paint.strokes[paint.strokes.length - 1];
  if (!last) return paint;
  const next: PaintPoint = { x: clamp(point.x, 0, 1), y: clamp(point.y, 0, 1) };
  const previous = last.points[last.points.length - 1];
  const distance = Math.hypot(next.x - previous.x, next.y - previous.y);
  if (distance < 0.002) return paint;
  const seconds = Number.isFinite(point.time) && Number.isFinite(previous.time)
    ? clamp((point.time! - previous.time!) / 1000, 0.008, 0.12) : 0.025;
  const velocity = distance / seconds;
  const target = Number.isFinite(point.pressure) && point.pressure! > 0
    ? clamp(point.pressure!, 0.15, 1) : clamp(0.96 - velocity * 0.32, 0.22, 0.94);
  next.pressure = (previous.pressure ?? 0.68) * 0.4 + target * 0.6;
  if (Number.isFinite(point.time)) next.time = point.time;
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

/** Each chosen colour is poured in order. Preset names remain a compatible shortcut. */
export function pourPaint(paint: PaintState, point: PaintPoint, selection: PaintPalette | readonly string[], id: string): PaintState {
  const colors = (typeof selection === "string" ? PAINT_PALETTES[selection] || PAINT_PALETTES.Lagoon : selection)
    .filter((color) => HEX.test(color)).slice(0, MAX_POUR_COLORS);
  if (!colors.length) return paint;
  const amount = Math.min(colors.length * 2, MAX_POUR_BLOBS - paint.blobs.length);
  if (amount <= 0) return paint;
  const blobs: PourBlob[] = [];
  for (let i = 0; i < amount; i += 1) {
    const phase = i * 2.39996;
    const spread = 0.01 + (i % 4) * 0.012;
    const radius = 0.075 - (i % 3) * 0.008;
    const x = clamp(point.x + Math.cos(phase) * spread, 0.04, 0.96);
    const y = clamp(point.y + Math.sin(phase) * spread, 0.04, 0.96);
    blobs.push({
      id: `${id}-${i}`,
      color: cleanColor(colors[Math.floor(i / 2) % colors.length]),
      x, y,
      radius,
      originalRadius: radius,
      vx: 0,
      vy: 0,
      stretch: 1,
      angle: phase,
      phase,
      deposits: [{ x, y, radius: radius * 0.8, stretch: 1, angle: phase, phase }],
      wetness: 1,
      age: 0,
      order: nextOrder(paint) + i,
    });
  }
  return { ...paint, blobs: [...paint.blobs, ...blobs] };
}

/** A spreading wet front deposits fixed pigment, then settles instead of sliding forever. */
export function advancePaint(paint: PaintState, tilt: PaintTilt, seconds: number, viscosity: number): PaintState {
  if (paint.blobs.length === 0) return paint;
  const dt = clamp(seconds, 0, 0.05);
  if (!dt) return paint;
  const tx = clamp(Number.isFinite(tilt.x) ? tilt.x : 0, -1, 1);
  const ty = clamp(Number.isFinite(tilt.y) ? tilt.y : 0, -1, 1);
  const weight = clamp(viscosity, 0.15, 1);
  const ease = 1 - Math.exp(-dt * 8);
  let changed = false;
  const blobs = paint.blobs.map((blob) => {
    const wetness = blob.wetness ?? 0;
    if (wetness <= 0) return blob;
    const age = (blob.age ?? 0) + dt;
    const nextWetness = Math.max(0, wetness - dt * (0.12 + weight * 0.075));
    const mobility = wetness * wetness;
    const radialX = Math.cos(blob.phase) * 0.04;
    const radialY = Math.sin(blob.phase) * 0.04;
    const targetX = (tx * 0.32 + radialX) * (1.18 - weight) * mobility;
    const targetY = (ty * 0.32 + radialY) * (1.18 - weight) * mobility;
    const vx = blob.vx + (targetX - blob.vx) * ease;
    const vy = blob.vy + (targetY - blob.vy) * ease;
    const radius = blob.originalRadius * (1 + Math.min(0.7, age * (0.13 - weight * 0.07)));
    const x = clamp(blob.x + vx * dt, radius * 0.45, 1 - radius * 0.45);
    const y = clamp(blob.y + vy * dt, radius * 0.45, 1 - radius * 0.45);
    const speed = Math.hypot(vx, vy);
    const stretch = 1 + Math.min(1.05, speed * 6);
    const angle = speed > 0.001 ? Math.atan2(vy, vx) : blob.angle;
    const deposits = blob.deposits ?? [];
    const previous = deposits[deposits.length - 1];
    const distance = previous ? Math.hypot(x - previous.x, y - previous.y) : Infinity;
    const growing = previous ? radius * (0.46 + nextWetness * 0.25) - previous.radius : Infinity;
    const needsDeposit = distance > 0.014 || growing > 0.009 || nextWetness === 0;
    let nextDeposits = deposits;
    if (needsDeposit && deposits.length < MAX_POUR_DEPOSITS) {
      nextDeposits = [...deposits, { x, y, radius: radius * (0.46 + nextWetness * 0.25), stretch, angle, phase: blob.phase }];
    }
    const settled = nextWetness === 0 || nextDeposits.length >= MAX_POUR_DEPOSITS;
    changed = true;
    return { ...blob, x, y, radius, vx: settled ? 0 : vx, vy: settled ? 0 : vy, stretch, angle, deposits: nextDeposits, wetness: settled ? 0 : nextWetness, age };
  });
  return changed ? { ...paint, blobs } : paint;
}

export function strokePath(stroke: PaintStroke, width: number, height: number): string {
  return stroke.points.map((point, i) => `${i === 0 ? "M" : "L"}${(point.x * width).toFixed(1)},${(point.y * height).toFixed(1)}`).join(" ");
}

export function blobPath(blob: PaintDeposit, width: number, height: number): string {
  const radius = blob.radius * Math.min(width, height);
  const c = Math.cos(blob.angle);
  const s = Math.sin(blob.angle);
  const points: string[] = [];
  for (let i = 0; i < 20; i += 1) {
    const a = (i / 20) * Math.PI * 2;
    const ripple = 1 + Math.sin(a * 3 + blob.phase) * 0.09 + Math.cos(a * 5 - blob.phase) * 0.035;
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

export type PaintPathLayer = {
  key: string;
  d: string;
  fill: string;
  opacity: number;
  stroke?: string;
  strokeWidth?: number;
};

function roundedPolygon(points: Array<{ x: number; y: number }>): string {
  if (!points.length) return "";
  const last = points[points.length - 1];
  let d = `M${((last.x + points[0].x) / 2).toFixed(2)},${((last.y + points[0].y) / 2).toFixed(2)}`;
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    const next = points[(i + 1) % points.length];
    d += ` Q${point.x.toFixed(2)},${point.y.toFixed(2)} ${((point.x + next.x) / 2).toFixed(2)},${((point.y + next.y) / 2).toFixed(2)}`;
  }
  return d + " Z";
}

const brushCache = new WeakMap<PaintStroke, { width: number; height: number; layers: PaintPathLayer[] }>();
/** Pressure-shaped body plus fine offset bristle tracks; shared by the editor and SVG export. */
export function brushLayers(stroke: PaintStroke, width: number, height: number): PaintPathLayer[] {
  const cached = brushCache.get(stroke);
  if (cached?.width === width && cached.height === height) return cached.layers;
  const points = stroke.points.map((point) => ({ x: point.x * width, y: point.y * height, pressure: point.pressure ?? 0.68 }));
  if (!points.length) return [];
  const seed = Array.from(stroke.id).reduce((value, letter) => (value * 31 + letter.charCodeAt(0)) >>> 0, 17) % 101;
  const baseWidth = stroke.width * width;
  const distances = [0];
  for (let i = 1; i < points.length; i += 1) distances.push(distances[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  const length = distances[distances.length - 1];
  const centers = points.map((point, i) => {
    const previous = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = next.x - previous.x;
    const dy = next.y - previous.y;
    const norm = Math.hypot(dx, dy);
    const taper = points.length === 1 ? 0.7 : Math.min(1, 0.3 + distances[i] / Math.max(1, baseWidth * 1.7), 0.22 + (length - distances[i]) / Math.max(1, baseWidth * 1.4));
    const radius = baseWidth * (0.26 + point.pressure * 0.48) * taper;
    return { ...point, nx: norm ? -dy / norm : 0, ny: norm ? dx / norm : 1, radius };
  });
  const layers: PaintPathLayer[] = [];
  if (centers.length === 1) {
    const point = centers[0];
    const dot: PaintDeposit = { x: point.x / width, y: point.y / height, radius: point.radius / Math.min(width, height), stretch: 1.14, angle: seed, phase: seed };
    layers.push({ key: `${stroke.id}-body`, d: blobPath(dot, width, height), fill: stroke.color, opacity: 0.84 });
    for (let i = 0; i < 6; i += 1) {
      const offset = (i - 2.5) * point.radius * 0.23;
      layers.push({ key: `${stroke.id}-bristle-${i}`, d: `M${(point.x + offset).toFixed(2)},${(point.y - point.radius * 0.55).toFixed(2)} L${(point.x + offset + 0.4).toFixed(2)},${(point.y + point.radius * 0.55).toFixed(2)}`, fill: "none", stroke: i % 2 ? mixHex(stroke.color, "#ffffff", 0.24) : mixHex(stroke.color, "#142735", 0.22), strokeWidth: Math.max(0.35, baseWidth * 0.035), opacity: 0.25 });
    }
  } else {
    const left = centers.map((point, i) => ({ x: point.x + point.nx * point.radius * (1 + Math.sin(i * 1.9 + seed) * 0.055), y: point.y + point.ny * point.radius * (1 + Math.sin(i * 1.9 + seed) * 0.055) }));
    const right = centers.map((point, i) => ({ x: point.x - point.nx * point.radius * (1 + Math.cos(i * 1.7 + seed) * 0.05), y: point.y - point.ny * point.radius * (1 + Math.cos(i * 1.7 + seed) * 0.05) })).reverse();
    layers.push({ key: `${stroke.id}-body`, d: roundedPolygon([...left, ...right]), fill: stroke.color, opacity: 0.82 });
    for (let bristle = 0; bristle < 7; bristle += 1) {
      const offset = (bristle - 3) / 3.6;
      const trail = centers.map((point, i) => {
        const jitter = Math.sin(seed + i * 1.31 + bristle * 2.3) * 0.035;
        return { x: point.x + point.nx * point.radius * (offset + jitter), y: point.y + point.ny * point.radius * (offset + jitter) };
      });
      const d = trail.map((point, i) => `${i ? "L" : "M"}${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(" ");
      layers.push({ key: `${stroke.id}-bristle-${bristle}`, d, fill: "none", stroke: bristle % 3 === 0 ? mixHex(stroke.color, "#ffffff", 0.28) : mixHex(stroke.color, "#142735", 0.2), strokeWidth: Math.max(0.45, baseWidth * (0.035 + bristle % 2 * 0.02)), opacity: 0.17 + bristle % 3 * 0.08 });
    }
  }
  brushCache.set(stroke, { width, height, layers });
  return layers;
}

function pigmentLayers(blob: PourBlob, width: number, height: number): PaintPathLayer[] {
  if (!blob.deposits?.length) return [{ key: blob.id, d: blobPath(blob, width, height), fill: blob.color, opacity: 0.98 }];
  const layers: PaintPathLayer[] = [{ key: `${blob.id}-deposited`, d: blob.deposits.map((deposit) => blobPath(deposit, width, height)).join(" "), fill: blob.color, opacity: 0.96 }];
  if ((blob.wetness ?? 0) > 0) {
    layers.push({ key: `${blob.id}-wet-front`, d: blobPath({ ...blob, radius: blob.radius * (0.34 + (blob.wetness ?? 0) * 0.3) }, width, height), fill: mixHex(blob.color, "#ffffff", 0.055), opacity: 0.82 });
  }
  return layers;
}

/** Legacy artwork had no order field; preserve its original pour-then-brush appearance. */
export function paintLayers(paint: PaintState, width = 520, height = 450): PaintPathLayer[] {
  const marks = [
    ...paint.blobs.map((blob, index) => ({ order: blob.order ?? index, layers: pigmentLayers(blob, width, height) })),
    ...paint.strokes.map((stroke, index) => ({ order: stroke.order ?? MAX_POUR_BLOBS + index, layers: brushLayers(stroke, width, height) })),
  ];
  return marks.sort((a, b) => a.order - b.order).flatMap((mark) => mark.layers);
}

function isRecord(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function finite(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value); }
function safeId(value: unknown): value is string { return typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/.test(value); }
function hex(value: unknown): value is string { return typeof value === "string" && HEX.test(value); }
function order(value: unknown): number | undefined { return finite(value) ? Math.floor(clamp(value, 0, 100000)) : undefined; }

/** Strict bounded rehydration; malformed saved data cannot inject SVG or resume old motion. */
export function restorePaintArtwork(value: unknown): PaintArtwork | null {
  if (!isRecord(value) || !safeId(value.id) || typeof value.title !== "string" || value.title.length > MAX_TITLE_LENGTH || !value.title.trim() || typeof value.createdAt !== "string" || value.createdAt.length > 40 || !Number.isFinite(Date.parse(value.createdAt)) || !hex(value.background)) return null;
  if (!Array.isArray(value.strokes) || value.strokes.length > MAX_STROKES || !Array.isArray(value.blobs) || value.blobs.length > MAX_POUR_BLOBS) return null;
  const strokes: PaintStroke[] = [];
  const blobs: PourBlob[] = [];
  const ids = new Set<string>();
  for (const raw of value.strokes) {
    if (!isRecord(raw) || !safeId(raw.id) || ids.has(raw.id) || !hex(raw.color) || !finite(raw.width) || !Array.isArray(raw.points) || raw.points.length < 1 || raw.points.length > MAX_STROKE_POINTS || (raw.order !== undefined && !finite(raw.order))) return null;
    ids.add(raw.id);
    const points: PaintPoint[] = [];
    for (const point of raw.points) {
      if (!isRecord(point) || !finite(point.x) || !finite(point.y) || (point.pressure !== undefined && !finite(point.pressure))) return null;
      points.push({ x: clamp(point.x, 0, 1), y: clamp(point.y, 0, 1), ...(point.pressure !== undefined ? { pressure: clamp(point.pressure as number, 0.15, 1) } : {}) });
    }
    strokes.push({ id: raw.id, color: raw.color.toLowerCase(), width: clamp(raw.width, 0.004, 0.08), points, ...(raw.order !== undefined ? { order: order(raw.order) } : {}) });
  }
  for (const raw of value.blobs) {
    if (!isRecord(raw) || !safeId(raw.id) || ids.has(raw.id) || !hex(raw.color) || ![raw.x, raw.y, raw.radius, raw.originalRadius, raw.stretch, raw.angle, raw.phase].every(finite) || (raw.order !== undefined && !finite(raw.order)) || (raw.wetness !== undefined && !finite(raw.wetness)) || (raw.age !== undefined && !finite(raw.age))) return null;
    ids.add(raw.id);
    let deposits: PaintDeposit[] | undefined;
    if (raw.deposits !== undefined) {
      if (!Array.isArray(raw.deposits) || raw.deposits.length > MAX_POUR_DEPOSITS || !raw.deposits.length) return null;
      deposits = [];
      for (const deposit of raw.deposits) {
        if (!isRecord(deposit) || ![deposit.x, deposit.y, deposit.radius, deposit.stretch, deposit.angle, deposit.phase].every(finite)) return null;
        deposits.push({ x: clamp(deposit.x as number, 0, 1), y: clamp(deposit.y as number, 0, 1), radius: clamp(deposit.radius as number, 0.001, 0.25), stretch: clamp(deposit.stretch as number, 1, 2.1), angle: clamp(deposit.angle as number, -1000, 1000), phase: clamp(deposit.phase as number, -1000, 1000) });
      }
    }
    blobs.push({ id: raw.id, color: raw.color.toLowerCase(), x: clamp(raw.x as number, 0, 1), y: clamp(raw.y as number, 0, 1), radius: clamp(raw.radius as number, 0.005, 0.2), originalRadius: clamp(raw.originalRadius as number, 0.005, 0.15), vx: 0, vy: 0, stretch: clamp(raw.stretch as number, 1, 2.1), angle: clamp(raw.angle as number, -1000, 1000), phase: clamp(raw.phase as number, -1000, 1000), ...(deposits ? { deposits, wetness: 0, age: clamp((raw.age as number) || 0, 0, 100) } : {}), ...(raw.order !== undefined ? { order: order(raw.order) } : {}) });
  }
  const artwork: PaintArtwork = { id: value.id, title: value.title.trim(), createdAt: new Date(value.createdAt).toISOString(), background: value.background.toLowerCase(), strokes, blobs };
  return hasPaint(artwork) ? artwork : null;
}

/** Drying deposits the remaining mobile pigment; later tilts cannot revive it. */
export function dryPainting(paint: PaintState): PaintState {
  let changed = false;
  const blobs = paint.blobs.map((blob) => {
    if (!blob.deposits?.length || !(blob.wetness! > 0)) return blob;
    changed = true;
    const front: PaintDeposit = { x: blob.x, y: blob.y, radius: blob.radius * (0.34 + blob.wetness! * 0.3), stretch: blob.stretch, angle: blob.angle, phase: blob.phase };
    return { ...blob, deposits: blob.deposits.length < MAX_POUR_DEPOSITS ? [...blob.deposits, front] : blob.deposits, wetness: 0, vx: 0, vy: 0 };
  });
  return changed ? { ...paint, blobs } : paint;
}

/** Freeze the visible wet front into the pigment before saving, then validate the snapshot. */
export function makeArtwork(paint: PaintState, title: string, id: string, now: Date = new Date()): PaintArtwork | null {
  if (!hasPaint(paint)) return null;
  return restorePaintArtwork({ ...dryPainting(paint), id: id.slice(0, 96), title: title.trim().slice(0, MAX_TITLE_LENGTH) || "Untitled study", createdAt: now.toISOString() });
}

function escapeXml(value: string): string {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[character]!));
}

/** Self-contained vector export using exactly the editor's rendering primitives. */
export function paintArtworkToSvg(artwork: PaintArtwork): string {
  const art = restorePaintArtwork(artwork);
  if (!art) throw new Error("This painting could not be prepared for export.");
  const layers = paintLayers(art).map((layer) => `<path d="${escapeXml(layer.d)}" fill="${escapeXml(layer.fill)}" opacity="${layer.opacity}"${layer.stroke ? ` stroke="${escapeXml(layer.stroke)}" stroke-width="${layer.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"` : ""}/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1040" height="900" viewBox="0 0 520 450" role="img"><title>${escapeXml(art.title)}</title><desc>Original painting made in Nova Creative Island.</desc><defs><clipPath id="canvas"><rect width="520" height="450"/></clipPath></defs><rect width="520" height="450" fill="${art.background}"/><g clip-path="url(#canvas)">${layers}</g></svg>`;
}
