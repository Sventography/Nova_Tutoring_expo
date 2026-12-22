import {
  GUITAR_OPEN_MIDI,
  UKULELE_OPEN_MIDI,
  chordByName,
  chordsFor,
  clampBpm,
  inspectFret,
  midiAt,
  nextRampBpm,
  patternById,
  progressionsFor,
  rampTempo,
  requiredChordTaps,
  scoreBeatSwitch,
  strokeAtBeat,
  tapTempoBpm,
  validateChordShape,
} from "./fretboardEngine";

describe("fretboardEngine", () => {
  test("guitar and ukulele tunings map open strings correctly", () => {
    expect([...GUITAR_OPEN_MIDI]).toEqual([40, 45, 50, 55, 59, 64]);
    expect([...UKULELE_OPEN_MIDI]).toEqual([67, 60, 64, 69]);
    expect(midiAt("guitar", 0, 0)).toBe(40);
    expect(midiAt("guitar", 5, 0)).toBe(64);
    expect(midiAt("guitar", 0, 5)).toBe(45);
    expect(midiAt("ukulele", 0, 0)).toBe(67);
    expect(midiAt("ukulele", 3, 0)).toBe(69);
    expect(inspectFret("ukulele", 1, 0).openName).toBe("C");
  });

  test("chord fingerings include open, barre, power, and ukulele shapes", () => {
    const g = chordByName("guitar", "G");
    expect(g?.frets).toEqual([3, 2, 0, 0, 0, 3]);
    expect(g?.fingers).toEqual([2, 1, "O", "O", "O", 3]);
    const f = chordByName("guitar", "F");
    expect(f?.family).toBe("barre");
    expect(f?.fingers[0]).toBe(1);
    const e5 = chordByName("guitar", "E5");
    expect(e5?.family).toBe("power");
    expect(e5?.frets.slice(3)).toEqual([-1, -1, -1]);
    const c = chordByName("ukulele", "C");
    expect(c?.frets).toEqual([0, 0, 0, 3]);
    expect(c?.fingers).toEqual(["O", "O", "O", 3]);
    expect(chordsFor("guitar", "seventh").length).toBeGreaterThanOrEqual(4);
    expect(chordsFor("ukulele").length).toBeGreaterThanOrEqual(8);
  });

  test("strumming patterns expose D / U / x steps", () => {
    const folk = patternById("folk");
    expect(folk.strokes).toEqual(["D", "D", "U", "U", "D", "U"]);
    expect(strokeAtBeat(folk, 0)).toBe("D");
    expect(strokeAtBeat(folk, 2)).toBe("U");
    expect(patternById("reggae").strokes.filter((stroke) => stroke === "D")).toHaveLength(4);
    expect(patternById("waltz").meter).toBe("6/8");
    expect(patternById("pop").strokes).toContain("-");
  });

  test("tempo helpers clamp, tap, and ramp every 4 bars", () => {
    expect(clampBpm(12)).toBe(40);
    expect(clampBpm(240)).toBe(200);
    expect(tapTempoBpm([0, 500, 1000, 1500])).toBe(120);
    expect(rampTempo(80, 4, true)).toBe(85);
    expect(rampTempo(80, 8, true)).toBe(90);
    expect(rampTempo(80, 3, true)).toBe(80);
    expect(rampTempo(198, 8, true)).toBe(200);
    expect(nextRampBpm(80, 4, true)).toBe(85);
    expect(nextRampBpm(80, 5, true)).toBe(80);
    expect(nextRampBpm(80, 4, false)).toBe(80);
  });

  test("e-a-b7 is labeled E → A → B7 and shape taps must match the gold frets", () => {
    const progression = progressionsFor("guitar").find((item) => item.id === "e-a-b7");
    expect(progression?.title).toBe("E → A → B7");
    expect(progression?.chords).toEqual(["E", "A", "B7"]);
    const b7 = chordByName("guitar", "B7");
    expect(b7?.id).toBe("g-b7");
    expect(b7?.frets).toEqual([-1, 2, 1, 2, 0, 2]);
    expect(b7?.fingers).toEqual(["X", 2, 1, 3, "O", 4]);
    const needed = requiredChordTaps(b7!);
    expect(validateChordShape(b7!, needed)).toBe(true);
    expect(validateChordShape(b7!, needed.slice(0, 1))).toBe(false);
    expect(scoreBeatSwitch(760, 750).onBeat).toBe(true);
    expect(scoreBeatSwitch(1000, 750, 40).onBeat).toBe(false);
  });
});
