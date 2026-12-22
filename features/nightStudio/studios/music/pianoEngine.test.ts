import {
  chordNotes,
  invertChord,
  nextSightNote,
  rhythmBeatIndex,
  scaleNotes,
  scoreRhythmTap,
  scoreSightTap,
  sightReadingStaffLabel,
  staffPosition,
  summarizeRhythm,
} from "./pianoEngine";

describe("pianoEngine", () => {
  test("scale and chord note sets match teaching intervals", () => {
    expect(scaleNotes(60, "major")).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
    expect(scaleNotes(60, "natural-minor")).toEqual([60, 62, 63, 65, 67, 68, 70, 72]);
    expect(scaleNotes(60, "harmonic-minor")).toEqual([60, 62, 63, 65, 67, 68, 71, 72]);
    expect(scaleNotes(60, "pentatonic")).toEqual([60, 62, 64, 67, 69, 72]);
    expect(scaleNotes(60, "blues")).toEqual([60, 63, 65, 66, 67, 70, 72]);
    expect(chordNotes(60, "major")).toEqual([60, 64, 67]);
    expect(chordNotes(60, "minor")).toEqual([60, 63, 67]);
    expect(chordNotes(60, "seventh")).toEqual([60, 64, 67, 70]);
    expect(chordNotes(60, "sus")).toEqual([60, 65, 67]);
    expect(chordNotes(60, "add9")).toEqual([60, 64, 67, 74]);
  });

  test("inversions rotate the bass note", () => {
    expect(chordNotes(60, "major", 1)).toEqual([64, 67, 72]);
    expect(chordNotes(60, "major", 2)).toEqual([67, 72, 76]);
    expect(invertChord([60, 64, 67], 1)).toEqual([64, 67, 72]);
  });

  test("sight-reading staff positions and scoring", () => {
    const middleC = staffPosition(60, "treble");
    expect(middleC.staffStep).toBe(-2);
    expect(middleC.ledger).toBe(true);
    const trebleG = staffPosition(67, "treble");
    expect(trebleG.staffStep).toBe(2);
    const bassF = staffPosition(53, "bass");
    expect(bassF.staffStep).toBe(6);
    const hit = scoreSightTap(64, 64, 2);
    expect(hit).toEqual({ correct: true, points: 14, nextStreak: 3 });
    expect(scoreSightTap(64, 65, 4).nextStreak).toBe(0);
    expect(nextSightNote("treble", 64, 11)).not.toBeUndefined();
    expect(sightReadingStaffLabel(false, 64)).toBeNull();
    expect(sightReadingStaffLabel(true, 64)).toBe("E4");
  });

  test("rhythm timing scores hits, misses, and grades", () => {
    expect(scoreRhythmTap(1000, 1010).hit).toBe(true);
    expect(scoreRhythmTap(1000, 1300).hit).toBe(false);
    const summary = summarizeRhythm([0, 10, -8, 12, 200]);
    expect(summary.hits).toBe(4);
    expect(summary.misses).toBe(1);
    expect(summary.accuracyPct).toBe(80);
    expect(["steady", "rushing", "dragging", "perfect", "off"]).toContain(summary.grade);
    expect(rhythmBeatIndex(0, 80)).toBe(0);
    expect(rhythmBeatIndex(750, 80)).toBe(1);
    expect(rhythmBeatIndex(1500, 80)).toBe(2);
  });
});
