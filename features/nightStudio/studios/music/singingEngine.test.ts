import {
  VOCAL_RANGES,
  centsFrequency,
  detectPitchHz,
  hzToNoteInfo,
  midiInRange,
  midiToFrequency,
  syntheticSinePcm,
  vocalRangeById,
} from "./singingEngine";

const SAMPLE_RATE = 16000;
const FRAME = 2048;

describe("singingEngine", () => {
  test("detectPitchHz finds A4=440Hz from a synthetic sine wave", () => {
    const hz = detectPitchHz(syntheticSinePcm(440, SAMPLE_RATE, FRAME), SAMPLE_RATE);
    expect(hz).toBeGreaterThan(437);
    expect(hz).toBeLessThan(443);
  });

  test("detectPitchHz finds C4=261.63Hz from a synthetic sine wave", () => {
    const hz = detectPitchHz(syntheticSinePcm(261.63, SAMPLE_RATE, FRAME), SAMPLE_RATE);
    expect(hz).toBeGreaterThan(258.5);
    expect(hz).toBeLessThan(264.8);
  });

  test("silence and tiny buffers return 0 Hz", () => {
    expect(detectPitchHz(new Float32Array(FRAME), SAMPLE_RATE)).toBe(0);
    expect(detectPitchHz(new Float32Array(16), SAMPLE_RATE)).toBe(0);
  });

  test("hzToNoteInfo reports A4, cents offset, and ±15¢ lock", () => {
    const locked = hzToNoteInfo(440, 440);
    expect(locked?.noteName).toBe("A");
    expect(locked?.octave).toBe(4);
    expect(locked?.label).toBe("A4");
    expect(locked?.targetHz).toBeCloseTo(440, 5);
    expect(locked?.centsOffset).toBeGreaterThanOrEqual(-50);
    expect(locked?.centsOffset).toBeLessThanOrEqual(50);
    expect(locked?.locked).toBe(true);

    const sharp = hzToNoteInfo(centsFrequency(440, 12), 440);
    expect(sharp?.centsOffset).toBeGreaterThan(8);
    expect(sharp?.centsOffset).toBeLessThan(16);
    expect(sharp?.locked).toBe(true);

    const unlocked = hzToNoteInfo(centsFrequency(440, 28), 440);
    expect(unlocked?.locked).toBe(false);
    expect(unlocked?.centsOffset).toBeGreaterThan(20);
    expect(unlocked?.centsOffset).toBeLessThanOrEqual(50);

    const far = hzToNoteInfo(centsFrequency(440, 80), 440);
    expect(far?.centsOffset).toBe(50);
  });

  test("vocal ranges cover soprano, alto, tenor, and baritone", () => {
    expect(VOCAL_RANGES.map((range) => range.id)).toEqual(["soprano", "alto", "tenor", "baritone"]);
    expect(midiInRange(72, "soprano")).toBe(true);
    expect(midiInRange(48, "soprano")).toBe(false);
    expect(midiInRange(60, "alto")).toBe(true);
    expect(midiInRange(55, "tenor")).toBe(true);
    expect(midiInRange(45, "baritone")).toBe(true);
    expect(vocalRangeById("baritone").tonicMidi).toBe(52);
    expect(midiToFrequency(69)).toBeCloseTo(440, 5);
  });
});
