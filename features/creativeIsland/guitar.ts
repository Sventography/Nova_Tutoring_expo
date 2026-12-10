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

/** Pad rows run low string to high string, from top to bottom. */
export function guitarStringAt(y: number, height: number): number {
  if (!Number.isFinite(y) || !Number.isFinite(height) || height <= 0) return 0;
  return Math.max(0, Math.min(5, Math.floor(y / height * 6)));
}

/** Excludes the starting row, which the gesture already plucked. */
export function guitarCrossedStrings(from: number, to: number): number[] {
  if (![from, to].every((n) => Number.isInteger(n) && n >= 0 && n <= 5)) return [];
  const step = to >= from ? 1 : -1;
  const strings: number[] = [];
  for (let index = from + step; step > 0 ? index <= to : index >= to; index += step) strings.push(index);
  return strings;
}
