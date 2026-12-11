/** Pure prototype guitar model. String order is always low to high. */
export const GUITAR_FRETS = 12;
export const STANDARD_MIDI = [40, 45, 50, 55, 59, 64] as const;

export const GUITAR_TUNINGS = [
  { id: "standard", name: "Standard", notes: "E A D G B E", midi: STANDARD_MIDI },
  { id: "drop-d", name: "Drop D", notes: "D A D G B E", midi: [38, 45, 50, 55, 59, 64] },
  { id: "drop-c", name: "Drop C", notes: "C G C F A D", midi: [36, 43, 48, 53, 57, 62] },
  { id: "dadgad", name: "DADGAD", notes: "D A D G A D", midi: [38, 45, 50, 55, 57, 62] },
  { id: "open-g", name: "Open G", notes: "D G D G B D", midi: [38, 43, 50, 55, 59, 62] },
  { id: "open-d", name: "Open D", notes: "D A D F♯ A D", midi: [38, 45, 50, 54, 57, 62] },
] as const;

export type GuitarTuningId = (typeof GUITAR_TUNINGS)[number]["id"];
export type GuitarShape = readonly number[];
export const OPEN_SHAPE: GuitarShape = [0, 0, 0, 0, 0, 0];
export const STANDARD_CHORDS = [
  { name: "Em", frets: [0, 2, 2, 0, 0, 0] },
  { name: "Am", frets: [-1, 0, 2, 2, 1, 0] },
  { name: "C", frets: [-1, 3, 2, 0, 1, 0] },
  { name: "G", frets: [3, 2, 0, 0, 0, 3] },
  { name: "D", frets: [-1, -1, 0, 2, 3, 2] },
] as const;

const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

export function guitarTuning(id: string) {
  const tuning = GUITAR_TUNINGS.find((candidate) => candidate.id === id);
  if (!tuning) throw new RangeError("Unknown guitar tuning");
  return tuning;
}

export function guitarMidi(id: string, stringIndex: number, fret: number): number {
  const tuning = guitarTuning(id);
  if (!Number.isInteger(stringIndex) || stringIndex < 0 || stringIndex > 5) {
    throw new RangeError("String must be 0 through 5");
  }
  if (!Number.isInteger(fret) || fret < 0 || fret > GUITAR_FRETS) {
    throw new RangeError("Fret must be 0 through 12");
  }
  return tuning.midi[stringIndex] + fret;
}

/** Pitch correction is deliberately off: the rate change IS the new note. */
export function guitarRate(id: string, stringIndex: number, fret: number): number {
  return 2 ** ((guitarMidi(id, stringIndex, fret) - STANDARD_MIDI[stringIndex]) / 12);
}

export function guitarNote(midi: number): string {
  if (!Number.isInteger(midi) || midi < 0 || midi > 127) throw new RangeError("Invalid MIDI note");
  return NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
}

export function guitarHz(midi: number): number {
  guitarNote(midi);
  return 440 * 2 ** ((midi - 69) / 12);
}

export function assertGuitarShape(frets: GuitarShape): void {
  if (frets.length !== 6 || frets.some((fret) => !Number.isInteger(fret) || fret < -1 || fret > GUITAR_FRETS)) {
    throw new RangeError("A shape needs six frets from -1 (muted) through 12");
  }
}

export function guitarStrum(frets: GuitarShape, direction: "down" | "up"): number[] {
  assertGuitarShape(frets);
  if (direction !== "down" && direction !== "up") throw new RangeError("Invalid strum direction");
  const strings = frets.flatMap((fret, index) => fret < 0 ? [] : [index]);
  return direction === "down" ? strings : strings.reverse();
}

export type GuitarPointer = { x: number; y: number; atMs: number };
export type GuitarSurface = { width: number; height: number };
export type GuitarCrossing = { stringIndex: number; atMs: number; direction: "down" | "up" };
export type GuitarTimedStrike = { stringIndex: number; fret: number; delayMs: number };

const isSurface = ({ width, height }: GuitarSurface) => Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0;
const isPointer = ({ x, y, atMs }: GuitarPointer) => [x, y, atMs].every(Number.isFinite);

/** A tap has a whole 48-point string row to aim for; outside the pad is silence. */
export function guitarStringAt(point: GuitarPointer, surface: GuitarSurface): number | null {
  if (!isSurface(surface) || !isPointer(point) || point.x < 0 || point.x > surface.width || point.y < 0 || point.y > surface.height) return null;
  return Math.min(5, Math.floor(point.y / surface.height * 6));
}

/**
 * Intersect the finger's actual line segment with the six visible strings.
 * A fast jump still strikes every crossed string, in travel order. Half-open
 * intervals prevent a sample exactly on a string from striking twice. A return
 * stroke can strike that string again, including before reaching another one.
 */
export function guitarCrossedStrings(from: GuitarPointer, to: GuitarPointer, surface: GuitarSurface): GuitarCrossing[] {
  if (!isSurface(surface) || !isPointer(from) || !isPointer(to) || from.y === to.y) return [];
  const down = to.y > from.y;
  const duration = Math.max(0, to.atMs - from.atMs);
  const crossings: GuitarCrossing[] = [];
  const order = down ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0];
  for (const stringIndex of order) {
    const y = surface.height * (stringIndex + 0.5) / 6;
    if (down ? y <= from.y || y > to.y : y >= from.y || y < to.y) continue;
    const fraction = (y - from.y) / (to.y - from.y);
    const x = from.x + (to.x - from.x) * fraction;
    if (x < 0 || x > surface.width) continue;
    crossings.push({ stringIndex, atMs: from.atMs + fraction * duration, direction: down ? "down" : "up" });
  }
  return crossings;
}

/**
 * Replay only the tiny interval coalesced into a pointer event. Sparse/late
 * browser events never leave a long delayed strum after the finger has moved.
 * Ordinary slow strokes arrive one crossing at a time and sound immediately.
 */
export function guitarCrossingStrikes(crossings: readonly GuitarCrossing[], frets: GuitarShape): GuitarTimedStrike[] {
  assertGuitarShape(frets);
  if (!crossings.length) return [];
  if (crossings.some((crossing) => !Number.isInteger(crossing.stringIndex) || crossing.stringIndex < 0 || crossing.stringIndex > 5 || !Number.isFinite(crossing.atMs))) throw new RangeError("Invalid string crossing");
  const first = crossings[0].atMs;
  const span = Math.max(0, crossings[crossings.length - 1].atMs - first);
  const scale = span > 48 ? 48 / span : 1;
  return crossings.flatMap((crossing, index) => frets[crossing.stringIndex] < 0 ? [] : [{
    stringIndex: crossing.stringIndex,
    fret: frets[crossing.stringIndex],
    delayMs: span === 0 ? index * 2 : Math.max(0, crossing.atMs - first) * scale,
  }]);
}

/** The accessible buttons traverse the physical spacing, including muted rows. */
export function guitarButtonStrikes(frets: GuitarShape, direction: "down" | "up"): GuitarTimedStrike[] {
  return guitarStrum(frets, direction).map((stringIndex) => ({
    stringIndex,
    fret: frets[stringIndex],
    delayMs: (direction === "down" ? stringIndex : 5 - stringIndex) * 38,
  }));
}

export type GuitarClock<Handle> = {
  now: () => number;
  set: (callback: () => void, delayMs: number) => Handle;
  clear: (handle: Handle) => void;
};

/**
 * Small deterministic playback queue shared by touch and accessible controls.
 * Adjacent pointer batches append in order. Cancellation invalidates callbacks
 * as well as clearing timers, so an already-dispatched callback cannot play.
 */
export function createGuitarStrumScheduler<Note extends { delayMs: number }, Handle = ReturnType<typeof setTimeout>>(
  play: (note: Note) => void,
  clock: GuitarClock<Handle> = {
    now: () => typeof performance !== "undefined" ? performance.now() : Date.now(),
    set: (callback, delayMs) => setTimeout(callback, delayMs) as Handle,
    clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  },
) {
  let generation = 0;
  let tail: number | null = null;
  const pending = new Set<Handle>();
  return {
    enqueue(notes: readonly Note[]) {
      if (!notes.length) return;
      if (notes.some((note, index) => !Number.isFinite(note.delayMs) || note.delayMs < 0 || note.delayMs > 1000 || (index > 0 && note.delayMs < notes[index - 1].delayMs))) throw new RangeError("Strikes must have ordered finite delays");
      const now = clock.now();
      const base = Math.max(now, tail ?? now);
      const token = generation;
      tail = base + notes[notes.length - 1].delayMs;
      for (const note of notes) {
        if (token !== generation) break;
        const delay = base + note.delayMs - now;
        if (delay <= 0 && !pending.size) {
          play(note);
          continue;
        }
        const handle = clock.set(() => {
          pending.delete(handle);
          if (token !== generation) return;
          if (!pending.size) tail = null;
          play(note);
        }, Math.max(0, delay));
        pending.add(handle);
      }
      if (!pending.size) tail = null;
    },
    cancel() {
      generation += 1;
      for (const handle of pending) clock.clear(handle);
      pending.clear();
      tail = null;
    },
    get pendingCount() { return pending.size; },
  };
}
