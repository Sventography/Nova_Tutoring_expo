import { useField } from "../../LabContext";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Text as SvgText } from "react-native-svg";
import { LessonFlowShell } from "../../v2/LessonFlowShell";
import { releaseTones, playClick, playMidi, playMidiChord } from "./audioSynth";
import { NIGHT_GOLD } from "./palette";
import {
  CHORD_STEPS,
  INTERVALS,
  keyboardRange,
  chordNotes,
  intervalHighlights,
  isBlackKey,
  localPianoTips,
  nextSightNote,
  noteName,
  pianoKeys,
  rhythmBeatIndex,
  scaleNotes,
  scoreRhythmTap,
  scoreSightTap,
  sightReadingStaffLabel,
  staffPosition,
  summarizeRhythm,
  type ClefId,
  type PianoChordId,
  type PianoScaleId,
} from "./pianoEngine";
import { PIANO_LESSONS, nextLessonId } from "./musicLessons";
import { speakCoachLine, stopCoachSpeech } from "./speakCoach";
import { Chip, CoachPanel, GoldButton, StudioCard } from "./studioChrome";

const SCALES: PianoScaleId[] = ["major", "natural-minor", "harmonic-minor", "pentatonic", "blues"];
const CHORDS: PianoChordId[] = ["major", "minor", "seventh", "sus", "add9"];

function Staff({ midi, clef, revealName }: { midi: number; clef: ClefId; revealName: boolean }) {
  const pos = staffPosition(midi, clef);
  const width = 280;
  const height = 120;
  const left = 48;
  const top = 28;
  const gap = 10;
  const y = top + (8 - pos.staffStep) * (gap / 2);
  const label = sightReadingStaffLabel(revealName, midi);
  return (
    <Svg
      width="100%"
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      accessibilityLabel={label ? `${clef} staff showing ${label}` : `${clef} staff note`}
    >
      {[0, 1, 2, 3, 4].map((line) => (
        <Line key={line} x1={left} x2={width - 16} y1={top + line * gap} y2={top + line * gap} stroke={NIGHT_GOLD.gold} strokeWidth={1.4} />
      ))}
      <SvgText x={12} y={clef === "treble" ? 62 : 70} fill={NIGHT_GOLD.goldBright} fontSize={28}>{clef === "treble" ? "𝄞" : "𝄢"}</SvgText>
      {pos.ledger ? <Line x1={168} x2={208} y1={y} y2={y} stroke={NIGHT_GOLD.goldBright} strokeWidth={1.4} /> : null}
      <Circle cx={188} cy={y} r={7} fill={NIGHT_GOLD.goldBright} />
      {label ? <SvgText x={214} y={y + 4} fill={NIGHT_GOLD.ivory} fontSize={12}>{label}</SvgText> : null}
    </Svg>
  );
}

function Keyboard({
  low,
  high,
  highlights,
  labels,
  active,
  onPress,
}: {
  low: number;
  high: number;
  highlights: ReadonlySet<number>;
  labels: boolean;
  active: number | null;
  onPress: (midi: number) => void;
}) {
  const keys = pianoKeys(low, high);
  const whites = keys.filter((midi) => !isBlackKey(midi));
  return (
    <View style={[styles.keyboard, { width: whites.length * 28 }]} accessibilityLabel="Playable piano keyboard">
      {whites.map((midi) => {
        const on = highlights.has(midi) || active === midi;
        return (
          <Pressable
            key={midi}
            accessibilityRole="button"
            accessibilityLabel={noteName(midi)}
            onPress={() => onPress(midi)}
            style={[styles.whiteKey, on ? styles.whiteKeyOn : null]}
          >
            {labels ? <Text style={[styles.keyLabel, on ? styles.keyLabelOn : null]}>{noteName(midi)}</Text> : null}
          </Pressable>
        );
      })}
      <View style={styles.blackRow} pointerEvents="box-none">
        {keys.filter(isBlackKey).map((midi) => {
          const whitesBefore = keys.filter((item) => item < midi && !isBlackKey(item)).length;
          const on = highlights.has(midi) || active === midi;
          return (
            <Pressable
              key={midi}
              accessibilityRole="button"
              accessibilityLabel={noteName(midi)}
              onPress={() => onPress(midi)}
              style={[styles.blackKey, { left: whitesBefore * 28 - 10 }, on ? styles.blackKeyOn : null]}
            >
              {labels ? <Text style={[styles.blackLabel, on ? styles.keyLabelOn : null]}>{noteName(midi)}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function PianoStudio() {
  const [lessonId, setLessonId] = useField("lessonId", PIANO_LESSONS[0].id);
  const [octaveShift, setOctaveShift] = useField("octaveShift", 0);
  const [labels, setLabels] = useField("labels", true);
  const [active, setActive] = useState<number | null>(null);
  const [root, setRoot] = useField("root", 60);
  const [scale, setScale] = useField<PianoScaleId>("scale", "major");
  const [chord, setChord] = useField<PianoChordId>("chord", "major");
  const [inversion, setInversion] = useField("inversion", 0);
  const [clef, setClef] = useField<ClefId>("clef", "treble");
  const [sightMidi, setSightMidi] = useField("sightMidi", 64);
  const [sightRevealed, setSightRevealed] = useState(false);
  const [score, setScore] = useField("score", 0);
  const [streak, setStreak] = useField("streak", 0);
  const [earKind, setEarKind] = useField<"interval" | "chord">("earKind", "interval");
  const [earAnswer, setEarAnswer] = useField("earAnswer", "P5");
  const [earNotes, setEarNotes] = useField<number[]>("earNotes", [60, 67]);
  const [earFeedback, setEarFeedback] = useField("earFeedback", "Listen, then name what you heard.");
  const [rhythmBpm] = useState(80);
  const [rhythmErrors, setRhythmErrors] = useField<number[]>("rhythmErrors", []);
  const [rhythmStart, setRhythmStart] = useState<number | null>(null);
  const [metroOn, setMetroOn] = useState(false);
  const [metroPulse, setMetroPulse] = useState(0);
  const [voiceOn, setVoiceOn] = useState(false);
  const [seed, setSeed] = useField("seed", 7);
  const scaleTimers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const sightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSightTimer = () => {
    if (sightTimer.current) clearTimeout(sightTimer.current);
    sightTimer.current = null;
  };

  const lesson = PIANO_LESSONS.find((item) => item.id === lessonId) ?? PIANO_LESSONS[0];
  const mode = lesson.id === "explore" || lesson.id === "sight" || lesson.id === "ear" || lesson.id === "rhythm"
    ? lesson.id
    : "keys";
  const { low, high } = keyboardRange(mode === "sight" ? clef : null, mode === "keys" ? octaveShift : 0);
  const sightLock = useRef(false);
  const chordSet = chordNotes(root, chord, inversion);
  const highlights = useMemo(() => {
    if (mode === "sight") return sightRevealed ? new Set<number>([sightMidi]) : new Set<number>();
    if (mode === "explore") return new Set([...scaleNotes(root, scale), ...chordSet]);
    return new Set<number>();
  }, [mode, sightMidi, sightRevealed, root, scale, chordSet]);

  const clearScaleTimers = () => {
    scaleTimers.current.forEach((timer) => clearTimeout(timer));
    scaleTimers.current = [];
  };

  useEffect(() => () => {
    clearScaleTimers();
    clearSightTimer();
    stopCoachSpeech();
    void releaseTones();
  }, []);

  useEffect(() => {
    if (mode !== "rhythm" || !metroOn) return;
    const beatMs = 60000 / rhythmBpm;
    const started = Date.now();
    setRhythmStart(started);
    const timer = setInterval(() => {
      const beat = rhythmBeatIndex(Date.now() - started, rhythmBpm);
      setMetroPulse(beat);
      void playClick(beat % 4 === 0);
    }, beatMs);
    void playClick(true);
    return () => clearInterval(timer);
  }, [metroOn, mode, rhythmBpm]);

  async function pressKey(midi: number) {
    setActive(midi);
    void playMidi(midi, 450);
    if (mode === "sight") {
      if (sightLock.current) return;
      sightLock.current = true;
      setSightRevealed(true);
      const result = scoreSightTap(sightMidi, midi, streak);
      setScore((value) => value + result.points);
      setStreak(result.nextStreak);
      const nextSeed = seed + 17;
      setSeed(nextSeed);
      clearSightTimer();
      sightTimer.current = setTimeout(() => {
        sightLock.current = false;
        setSightMidi(nextSightNote(clef, sightMidi, nextSeed));
        setSightRevealed(false);
        sightTimer.current = null;
      }, 700);
      if (voiceOn) {
        void speakCoachLine(
          result.correct ? "Yes. That key matches the staff note." : "Not that key. Read the staff note again, then tap.",
          voiceOn,
        );
      }
    }
  }

  function intervalPair(notes: number[]) {
    clearScaleTimers();
    void playMidi(notes[0], 400);
    scaleTimers.current.push(setTimeout(() => void playMidi(notes[1], 500), 500));
  }

  function replayEar() {
    clearScaleTimers();
    if (earKind === "interval") intervalPair(earNotes);
    else void playMidiChord(earNotes, 900);
  }

  function newEarQuestion(kind = earKind) {
    clearScaleTimers();
    setEarKind(kind);
    if (kind === "interval") {
      const interval = INTERVALS[Math.floor(Math.random() * INTERVALS.length)];
      const notes = [60, 60 + interval.semitones];
      setEarNotes(notes);
      setEarAnswer(interval.id);
      setEarFeedback("Two notes. Name the interval.");
      intervalPair(notes);
    } else {
      const quality = CHORDS[Math.floor(Math.random() * CHORDS.length)];
      const notes = chordNotes(60, quality, 0);
      setEarNotes(notes);
      setEarAnswer(quality);
      setEarFeedback("A chord. Name the quality.");
      void playMidiChord(notes, 900);
    }
  }

  function tapRhythm() {
    const now = Date.now();
    if (!metroOn) {
      setMetroOn(true);
      setRhythmErrors([]);
      return;
    }
    const start = rhythmStart ?? now;
    if (rhythmStart == null) setRhythmStart(start);
    const beat = 60000 / rhythmBpm;
    const elapsed = now - start;
    const expected = Math.round(elapsed / beat) * beat;
    const result = scoreRhythmTap(expected, elapsed, 140);
    setRhythmErrors((prev) => [...prev.slice(-127), result.errorMs]);
    void playMidi(result.hit ? 76 : 60, 70);
  }

  const rhythm = summarizeRhythm(rhythmErrors);
  const tips = localPianoTips(
    mode === "explore" ? "scale" : mode === "sight" ? "sight" : mode === "ear" ? "ear" : mode === "rhythm" ? "rhythm" : "chord",
    mode === "rhythm" ? `Grade: ${rhythm.grade}` : `${noteName(root)} ${scale}`,
  );
  const coachBody = mode === "sight" ? "Read the gold note, name it, then tap the matching key." : "Keep a quiet hand and listen for even tone.";
  const nextId = nextLessonId(PIANO_LESSONS, lesson.id);
  const sightLabels = mode === "sight" ? false : labels;

  useEffect(() => {
    if (voiceOn) void speakCoachLine(coachBody, voiceOn);
  }, [coachBody, voiceOn]);

  const practice = (
    <View style={styles.page}>
      <StudioCard>
        <View style={styles.wrap}>
          {mode === "keys" && <>
          <Chip label="Octave −" selected={false} onPress={() => setOctaveShift((value) => Math.max(-1, value - 1))} />
          <Chip label="Octave +" selected={false} onPress={() => setOctaveShift((value) => Math.min(1, value + 1))} />
          </>}
          {mode !== "sight" ? (
            <Chip label={labels ? "Labels on" : "Labels off"} selected={labels} onPress={() => setLabels((value) => !value)} />
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Keyboard
            low={low}
            high={high}
            highlights={highlights}
            labels={sightLabels}
            active={active}
            onPress={(midi) => void pressKey(midi)}
          />
        </ScrollView>
        <Text style={styles.secondary}>Gold keys mark the teaching highlight. Swipe sideways to reach the full keyboard.</Text>
      </StudioCard>

      {mode === "explore" ? (
        <StudioCard>
          <Text style={styles.kicker}>SCALES</Text>
          <View style={styles.wrap}>
            {SCALES.map((item) => (
              <Chip key={item} label={item} selected={scale === item} onPress={() => setScale(item)} />
            ))}
          </View>
          <Text style={styles.ivory}>{scaleNotes(root, scale).map(noteName).join(" · ")}</Text>
          <GoldButton label="Play Scale" tone="ghost" onPress={() => {
            clearScaleTimers();
            scaleNotes(root, scale).forEach((midi, index) => {
              const timer = setTimeout(() => void playMidi(midi, 280), index * 300);
              scaleTimers.current.push(timer);
            });
            if (voiceOn) void speakCoachLine(`Listen to ${noteName(root)} ${scale}, then play it back slowly.`, voiceOn);
          }} />
          <Text style={styles.kicker}>CHORDS</Text>
          <View style={styles.wrap}>
            {CHORDS.map((item) => (
              <Chip key={item} label={item} selected={chord === item} onPress={() => { setChord(item); setInversion(0); }} />
            ))}
          </View>
          <View style={styles.wrap}>
            {CHORD_STEPS[chord].map((_, index) => (
              <Chip key={index} label={index === 0 ? "Root" : `Inv ${index}`} selected={inversion === index} onPress={() => setInversion(index)} />
            ))}
          </View>
          <Text style={styles.ivory}>{chordSet.map(noteName).join(" · ")}</Text>
          <Text style={styles.secondary}>{intervalHighlights(root, chord).map((item) => `${item.interval} ${noteName(item.midi)}`).join(" · ")}</Text>
          <GoldButton label="Play Chord" onPress={() => void playMidiChord(chordSet, 900)} />
          <View style={styles.wrap}>
            {[60, 62, 64, 65, 67].map((midi) => (
              <Chip key={midi} label={noteName(midi)} selected={root === midi} onPress={() => setRoot(midi)} />
            ))}
          </View>
        </StudioCard>
      ) : null}

      {mode === "sight" ? (
        <StudioCard>
          <View style={styles.wrap}>
            <Chip label="Treble" selected={clef === "treble"} onPress={() => { clearSightTimer(); sightLock.current = false; setClef("treble"); setSightMidi(64); setSightRevealed(false); }} />
            <Chip label="Bass" selected={clef === "bass"} onPress={() => { clearSightTimer(); sightLock.current = false; setClef("bass"); setSightMidi(48); setSightRevealed(false); }} />
          </View>
          <Staff midi={sightMidi} clef={clef} revealName={sightRevealed} />
          <Text style={styles.ivory}>
            {sightRevealed ? `That note is ${noteName(sightMidi)}.` : "Read the gold note, then tap the matching key."} Score {score} · streak {streak}
          </Text>
          <GoldButton label="Hint" tone="ghost" onPress={() => setSightRevealed(true)} />
        </StudioCard>
      ) : null}

      {mode === "ear" ? (
        <StudioCard>
          <View style={styles.wrap}>
            <Chip label="Intervals" selected={earKind === "interval"} onPress={() => newEarQuestion("interval")} />
            <Chip label="Chord quality" selected={earKind === "chord"} onPress={() => newEarQuestion("chord")} />
          </View>
          <Text style={styles.body}>{earFeedback}</Text>
          <View style={styles.wrap}>
            <GoldButton label="New Question" onPress={() => newEarQuestion()} />
            <GoldButton label="Replay" tone="ghost" onPress={replayEar} />
          </View>
          <View style={styles.wrap}>
            {(earKind === "interval" ? INTERVALS.map((item) => item.id) : CHORDS).map((item) => (
              <Chip
                key={item}
                label={item}
                selected={false}
                onPress={() => {
                  const next = item === earAnswer ? `Yes. That was ${earAnswer}.` : `Not yet. Listen again for ${earAnswer}.`;
                  setEarFeedback(next);
                  if (voiceOn) void speakCoachLine(next, voiceOn);
                }}
              />
            ))}
          </View>
        </StudioCard>
      ) : null}

      {mode === "rhythm" ? (
        <StudioCard>
          <Text style={styles.body}>Start the beat, then tap with the gold pulse at {rhythmBpm} BPM.</Text>
          <View style={[styles.pulse, metroOn && metroPulse % 2 === 0 ? styles.pulseOn : null]} accessibilityLabel={metroOn ? `Beat ${metroPulse + 1}` : "Metronome idle"}>
            <Text style={styles.gold}>{metroOn ? `Beat ${metroPulse + 1}` : "Pulse waiting"}</Text>
          </View>
          <View style={styles.wrap}>
            <GoldButton
              label={metroOn ? "Beat running" : "Start Beat"}
              onPress={() => {
                setMetroOn((value) => !value);
                if (!metroOn) setRhythmErrors([]);
              }}
            />
            <GoldButton label="Tap Beat" tone="ghost" onPress={tapRhythm} />
          </View>
          <Text style={styles.gold}>Accuracy {rhythm.accuracyPct}% · {rhythm.grade} · avg {rhythm.averageErrorMs} ms</Text>
          <Text style={styles.secondary}>Hits {rhythm.hits} · misses {rhythm.misses}</Text>
        </StudioCard>
      ) : null}

      <CoachPanel
        title="Piano coach"
        body={coachBody}
        tips={tips}
        voiceOn={voiceOn}
        onToggleVoice={() => setVoiceOn((value) => !value)}
      />
    </View>
  );

  return (
    <LessonFlowShell
      key={lesson.id}
      onLeavePractice={() => { setMetroOn(false); clearScaleTimers(); clearSightTimer(); sightLock.current = false; setSightRevealed(false); void releaseTones(); stopCoachSpeech(); }}
      watchAccessory={<View style={styles.wrap}>{PIANO_LESSONS.map(item =>
        <Chip key={item.id} label={item.title} selected={lesson.id === item.id} onPress={() => setLessonId(item.id)} />
      )}</View>}
      title={lesson.title}
      takeaways={lesson.takeaways}
      missionPrompt={lesson.missionPrompt}
      reviewQuestions={lesson.reviewQuestions}
      onNextLesson={nextId ? () => {
        setMetroOn(false);
        clearScaleTimers();
        clearSightTimer();
        stopCoachSpeech();
        setLessonId(nextId);
      } : undefined}
      renderPractice={() => practice}
    />
  );
}

const styles = StyleSheet.create({
  page: { gap: 12 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  kicker: { color: NIGHT_GOLD.gold, fontSize: 12, fontWeight: "800", letterSpacing: 1.2 },
  ivory: { color: NIGHT_GOLD.ivory, fontSize: 15, lineHeight: 22 },
  secondary: { color: NIGHT_GOLD.secondary, fontSize: 14, lineHeight: 20 },
  body: { color: NIGHT_GOLD.ivory, fontSize: 15, lineHeight: 22 },
  gold: { color: NIGHT_GOLD.goldBright, fontWeight: "800" },
  keyboard: { height: 148, flexDirection: "row", position: "relative" },
  whiteKey: {
    width: 28,
    height: 140, borderBottomWidth: 5, borderBottomColor: "#B6B1A7", borderRadius: 4,
    borderWidth: 1,
    borderColor: NIGHT_GOLD.border,
    backgroundColor: NIGHT_GOLD.ivory,
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 8,
  },
  whiteKeyOn: { transform: [{translateY:3}], borderBottomWidth:1, backgroundColor: NIGHT_GOLD.goldBright },
  keyLabel: { color: NIGHT_GOLD.ink, fontSize: 9, fontWeight: "700" },
  keyLabelOn: { color: NIGHT_GOLD.ink },
  blackRow: { position: "absolute", left: 0, right: 0, top: 0, height: 88 },
  blackKey: {
    position: "absolute",
    width: 20, borderBottomWidth: 5, borderRadius: 3,
    height: 88,
    backgroundColor: NIGHT_GOLD.obsidian,
    borderWidth: 1,
    borderColor: NIGHT_GOLD.gold,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: 6,
    zIndex: 2,
  },
  blackKeyOn: { backgroundColor: NIGHT_GOLD.gold },
  blackLabel: { color: NIGHT_GOLD.ivory, fontSize: 8 },
  pulse: {
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: NIGHT_GOLD.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: NIGHT_GOLD.obsidian,
  },
  pulseOn: { borderColor: NIGHT_GOLD.gold, backgroundColor: "#1A1810" },
});
