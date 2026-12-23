import fs from "node:fs";
import path from "node:path";
import { LEARN_TO_SING_LESSONS, GUITAR_LESSONS, PIANO_LESSONS } from "./musicLessons";
import { SCALE_DRILLS, VOCAL_WARMUPS } from "./singingEngine";
import { PROGRESSIONS } from "./fretboardEngine";

const root = path.resolve(__dirname, "../../../..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("Night Studio Wave 1 music studio upgrades", () => {
  const singing = read("features/nightStudio/studios/music/LearnToSingStudio.tsx");
  const guitar = read("features/nightStudio/studios/music/GuitarUkuleleStudio.tsx");
  const piano = read("features/nightStudio/studios/music/PianoStudio.tsx");
  const mic = read("features/singingCoach/micCapture.ts");
  const webMic = read("features/singingCoach/micCapture.web.ts");
  const synth = read("features/nightStudio/studios/music/audioSynth.ts");
  const tone = read("features/singingCoach/referenceTone.ts");
  const session = read("features/singingCoach/playAndRecordSession.ts");
  const hub = read("app/night-studio.tsx");
  const deck = read("features/nightStudio/FlagshipStudioDeck.tsx");

  it("wraps every music lesson in the 3-beat LessonFlowShell", () => {
    expect(singing).toContain("LessonFlowShell");
    expect(guitar).toContain("LessonFlowShell");
    expect(piano).toContain("LessonFlowShell");
    expect(LEARN_TO_SING_LESSONS.length).toBeGreaterThanOrEqual(4);
    expect(GUITAR_LESSONS.length).toBeGreaterThanOrEqual(3);
    expect(PIANO_LESSONS.length).toBeGreaterThanOrEqual(4);
    for (const lesson of [...LEARN_TO_SING_LESSONS, ...GUITAR_LESSONS, ...PIANO_LESSONS]) {
      expect(lesson.reviewQuestions.length).toBeGreaterThanOrEqual(3);
      expect(lesson.takeaways.length).toBeGreaterThanOrEqual(2);
      expect(lesson.missionPrompt.length).toBeLessThan(120);
    }
  });

  it("keeps live mic capture on PlayAndRecord and uses flushed iOS PCM plus web AnalyserNode", () => {
    expect(mic).toContain("detectPitch");
    expect(mic).toContain("enablePlayAndRecordSpeaker");
    expect(mic).toContain("startIosFlushedSession");
    expect(mic).toContain("starting");
    expect(mic).toContain("withStartLock");
    expect(webMic).toContain("createAnalyser");
    expect(webMic).toContain("getFloatTimeDomainData");
    expect(session).toContain("allowsRecordingIOS: true");
    expect(session).toContain("playThroughEarpieceAndroid: false");
    expect(tone).toContain("playReferenceToneHz");
    expect(tone).toContain("isMicSessionActive");
    expect(tone).not.toMatch(/if \(Platform\.OS !== \"web\"\) await enablePlaybackAudio/);
  });

  it("hides the cent simulator on mic-capable devices and shifts from target.midi", () => {
    expect(singing).toContain("No mic? Try Pitch Simulator");
    expect(singing).toContain("Hear and see how flat, on-pitch, or sharp looks on the meter without a microphone.");
    expect(singing).toContain("simulatorHzForTarget(target.midi, offset)");
    expect(singing).toContain("playReferenceToneHz(hz)");
    expect(singing).toContain("showSimulator");
    expect(singing).toContain("CollapsiblePicker");
    expect(singing).toContain("peekSingingMicAccess");
    expect(singing).not.toMatch(/useEffect\(\(\) => \{\s*void requestSingingMicAccess/);
    expect(VOCAL_WARMUPS.map((item) => item.id)).not.toContain("major-pentascale");
    expect(SCALE_DRILLS.map((item) => item.id)).toEqual(["major-pentascale", "minor-pentascale", "major-octave"]);
  });

  it("fixes the E–A–B7 label and verifies chord shapes on the fretboard", () => {
    const progression = PROGRESSIONS.find((item) => item.id === "e-a-b7");
    expect(progression?.title).toBe("E → A → B7");
    expect(guitar).toContain("validateChordShape");
    expect(guitar).toContain("Check ${expectedChord} shape");
    expect(guitar).not.toContain("I played");
    expect(synth).toContain("synthToneWav");
    expect(synth).toContain("synthChordWav");
    expect(synth).toContain("nativePlayGen");
    expect(synth).toContain("expo-av");
  });

  it("hides piano sight-reading answers and keeps a rhythm metronome pulse", () => {
    expect(piano).toContain("revealName={sightRevealed}");
    expect(piano).toContain('label="Hint"');
    expect(piano).toContain("sightLabels");
    expect(piano).not.toMatch(/staff showing \$\{pos\.name\}/);
    expect(piano).toContain("Start Beat");
    expect(piano).toContain("playClick");
    expect(piano).toContain("metroOn");
    expect(piano).toContain("setMetroOn((value) => !value)");
    expect(piano).toContain("clearSightTimer");
    expect(piano).toContain("Beat ${metroPulse + 1}");
  });

  it("folds hub polish: one haptic, one-line demo pill, and no legacy music cards", () => {
    expect(deck).not.toContain("nightStudioHaptic");
    expect(hub).toContain("void nightStudioHaptic(\"impact\")");
    expect(hub).not.toContain('testID="night-studio-guitar"');
    expect(hub).not.toContain('testID="night-studio-singing"');
    expect(hub).toContain("/guitar-neck");
    expect(hub).toContain("/singing-coach");
    expect(hub).toContain("clearDeepLinkParams()");
    expect(hub).toContain("NightStudioB2BBanner");
    const header = read("features/nightStudio/NightStudioHeader.tsx");
    const stage = read("features/nightStudio/FlagshipStudioStage.tsx");
    expect(header).toContain("numberOfLines={1}");
    expect(header).toContain("adjustsFontSizeToFit");
    expect(stage).toContain("numberOfLines={1}");
    expect(stage).toContain("adjustsFontSizeToFit");
  });
});
