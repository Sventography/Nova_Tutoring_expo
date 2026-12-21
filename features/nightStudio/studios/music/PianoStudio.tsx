import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Text as SvgText } from "react-native-svg";
import type { SubscriptionTier } from "../types";
import { playMidi, playMidiChord } from "./audioSynth";
import { NIGHT_GOLD } from "./palette";
import {
  CHORD_STEPS,
  INTERVALS,
  PIANO_HIGH_MIDI,
  PIANO_LOW_MIDI,
  chordNotes,
  intervalHighlights,
  isBlackKey,
  localPianoTips,
  nextSightNote,
  noteName,
  pianoKeys,
  scaleNotes,
  scoreRhythmTap,
  scoreSightTap,
  staffPosition,
  summarizeRhythm,
  type ClefId,
  type PianoChordId,
  type PianoScaleId,
} from "./pianoEngine";
import { speakCoachLine, stopCoachSpeech } from "./speakCoach";
import { Chip, CoachPanel, GoldButton, StudioCard } from "./studioChrome";

type Mode = "keys" | "explore" | "sight" | "ear" | "rhythm";

const SCALES: PianoScaleId[] = ["major", "natural-minor", "harmonic-minor", "pentatonic", "blues"];
const CHORDS: PianoChordId[] = ["major", "minor", "seventh", "sus", "add9"];

function Staff({ midi, clef }: { midi: number; clef: ClefId }) {
  const pos = staffPosition(midi, clef);
  const width = 280;
  const height = 120;
  const left = 48;
  const top = 28;
  const gap = 10;
  const y = top + (8 - pos.staffStep) * (gap / 2);
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} accessibilityLabel={`${clef} staff showing ${pos.name}`}>
      {[0, 1, 2, 3, 4].map((line) => (
        <Line key={line} x1={left} x2={width - 16} y1={top + line * gap} y2={top + line * gap} stroke={NIGHT_GOLD.gold} strokeWidth={1.4} />
      ))}
      <SvgText x={12} y={clef === "treble" ? 62 : 70} fill={NIGHT_GOLD.goldBright} fontSize={28}>{clef === "treble" ? "𝄞" : "𝄢"}</SvgText>
      {pos.ledger ? <Line x1={168} x2={208} y1={y} y2={y} stroke={NIGHT_GOLD.goldBright} strokeWidth={1.4} /> : null}
      <Circle cx={188} cy={y} r={7} fill={NIGHT_GOLD.goldBright} />
      <SvgText x={214} y={y + 4} fill={NIGHT_GOLD.ivory} fontSize={12}>{pos.name}</SvgText>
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

export default function PianoStudio({
  subscriptionTier = "standard",
}: {
  subscriptionTier?: SubscriptionTier;
}) {
  const [mode, setMode] = useState<Mode>("keys");
  const [octaveShift, setOctaveShift] = useState(0);
  const [labels, setLabels] = useState(true);
  const [active, setActive] = useState<number | null>(null);
  const [root, setRoot] = useState(60);
  const [scale, setScale] = useState<PianoScaleId>("major");
  const [chord, setChord] = useState<PianoChordId>("major");
  const [inversion, setInversion] = useState(0);
  const [clef, setClef] = useState<ClefId>("treble");
  const [sightMidi, setSightMidi] = useState(64);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [earKind, setEarKind] = useState<"interval" | "chord">("interval");
  const [earAnswer, setEarAnswer] = useState("P5");
  const [earNotes, setEarNotes] = useState<number[]>([60, 67]);
  const [earFeedback, setEarFeedback] = useState("Listen, then name what you heard.");
  const [rhythmBpm] = useState(80);
  const [rhythmErrors, setRhythmErrors] = useState<number[]>([]);
  const [rhythmStart, setRhythmStart] = useState<number | null>(null);
  const [voiceOn, setVoiceOn] = useState(false);
  const [seed, setSeed] = useState(7);
  const scaleTimers = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const low = Math.max(PIANO_LOW_MIDI, PIANO_LOW_MIDI + octaveShift * 12);
  const high = Math.min(PIANO_HIGH_MIDI, PIANO_HIGH_MIDI + octaveShift * 12);
  const chordSet = chordNotes(root, chord, inversion);
  const highlights = useMemo(() => {
    if (mode === "sight") return new Set<number>([sightMidi]);
    if (mode === "explore") return new Set([...scaleNotes(root, scale), ...chordSet]);
    return new Set<number>();
  }, [mode, sightMidi, root, scale, chordSet]);

  const clearScaleTimers = () => {
    scaleTimers.current.forEach((timer) => clearTimeout(timer));
    scaleTimers.current = [];
  };

  useEffect(() => () => {
    clearScaleTimers();
    stopCoachSpeech();
  }, []);

  async function pressKey(midi: number) {
    setActive(midi);
    await playMidi(midi, 450);
    if (mode === "sight") {
      const result = scoreSightTap(sightMidi, midi, streak);
      setScore((value) => value + result.points);
      setStreak(result.nextStreak);
      const nextSeed = seed + 17;
      setSeed(nextSeed);
      setSightMidi(nextSightNote(clef, sightMidi, nextSeed));
      if (voiceOn) {
        void speakCoachLine(
          result.correct ? "Yes. That key matches the staff note." : "Not that key. Read the staff note again, then tap.",
          subscriptionTier,
          voiceOn,
        );
      }
    }
  }

  function replayEar() {
    if (earKind === "interval") void playMidiChord(earNotes, 700);
    else void playMidiChord(earNotes, 900);
  }

  function newEarQuestion() {
    if (earKind === "interval") {
      const interval = INTERVALS[Math.floor(Math.random() * INTERVALS.length)];
      const notes = [60, 60 + interval.semitones];
      setEarNotes(notes);
      setEarAnswer(interval.id);
      setEarFeedback("Two notes. Name the interval.");
      void playMidi(notes[0], 400).then(() => playMidi(notes[1], 500));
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
    if (rhythmStart == null) {
      setRhythmStart(now);
      setRhythmErrors([]);
      void playMidi(72, 80);
      return;
    }
    const beat = 60000 / rhythmBpm;
    const elapsed = now - rhythmStart;
    const expected = Math.round(elapsed / beat) * beat;
    const result = scoreRhythmTap(expected, elapsed, 140);
    setRhythmErrors((prev) => [...prev, result.errorMs]);
    void playMidi(result.hit ? 76 : 60, 70);
  }

  const rhythm = summarizeRhythm(rhythmErrors);
  const tips = localPianoTips(
    mode === "explore" ? "scale" : mode === "sight" ? "sight" : mode === "ear" ? "ear" : mode === "rhythm" ? "rhythm" : "chord",
    mode === "rhythm" ? `Grade: ${rhythm.grade}` : `${noteName(root)} ${scale}`,
  );
  const coachBody = mode === "sight" ? "Read the gold note, name it, then tap the matching key." : "Keep a quiet hand and listen for even tone.";

  useEffect(() => {
    if (voiceOn) void speakCoachLine(coachBody, subscriptionTier, voiceOn);
  }, [coachBody, subscriptionTier, voiceOn]);

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={styles.title}>Piano Studio</Text>
      <Text style={styles.secondary}>Play C3–C6, explore scales and chords, then train sight-reading, ear, and rhythm.</Text>
      <View style={styles.wrap}>
        <Chip label="Keyboard" selected={mode === "keys"} onPress={() => setMode("keys")} />
        <Chip label="Scales & Chords" selected={mode === "explore"} onPress={() => setMode("explore")} />
        <Chip label="Sight-Reading" selected={mode === "sight"} onPress={() => setMode("sight")} />
        <Chip label="Ear Training" selected={mode === "ear"} onPress={() => setMode("ear")} />
        <Chip label="Rhythm" selected={mode === "rhythm"} onPress={() => setMode("rhythm")} />
      </View>

      <StudioCard>
        <View style={styles.wrap}>
          <Chip label="Octave −" selected={false} onPress={() => setOctaveShift((value) => Math.max(-1, value - 1))} />
          <Chip label="Octave +" selected={false} onPress={() => setOctaveShift((value) => Math.min(1, value + 1))} />
          <Chip label={labels ? "Labels on" : "Labels off"} selected={labels} onPress={() => setLabels((value) => !value)} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Keyboard low={low} high={high} highlights={highlights} labels={labels} active={active} onPress={(midi) => void pressKey(midi)} />
        </ScrollView>
        <Text style={styles.secondary}>Gold keys are the current teaching highlight. Playback no-ops safely if audio is unavailable.</Text>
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
            if (voiceOn) void speakCoachLine(`Listen to ${noteName(root)} ${scale}, then play it back slowly.`, subscriptionTier, voiceOn);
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
            <Chip label="Treble" selected={clef === "treble"} onPress={() => { setClef("treble"); setSightMidi(64); }} />
            <Chip label="Bass" selected={clef === "bass"} onPress={() => { setClef("bass"); setSightMidi(48); }} />
          </View>
          <Staff midi={sightMidi} clef={clef} />
          <Text style={styles.ivory}>Tap the matching piano key. Score {score} · streak {streak}</Text>
        </StudioCard>
      ) : null}

      {mode === "ear" ? (
        <StudioCard>
          <View style={styles.wrap}>
            <Chip label="Intervals" selected={earKind === "interval"} onPress={() => setEarKind("interval")} />
            <Chip label="Chord quality" selected={earKind === "chord"} onPress={() => setEarKind("chord")} />
          </View>
          <Text style={styles.body}>{earFeedback}</Text>
          <View style={styles.wrap}>
            <GoldButton label="New Question" onPress={newEarQuestion} />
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
                  if (voiceOn) void speakCoachLine(next, subscriptionTier, voiceOn);
                }}
              />
            ))}
          </View>
        </StudioCard>
      ) : null}

      {mode === "rhythm" ? (
        <StudioCard>
          <Text style={styles.body}>Tap in time with an implied {rhythmBpm} BPM pulse. First tap starts the clock.</Text>
          <GoldButton label="Tap Beat" onPress={tapRhythm} />
          <Text style={styles.gold}>Accuracy {rhythm.accuracyPct}% · {rhythm.grade} · avg {rhythm.averageErrorMs} ms</Text>
          <Text style={styles.secondary}>Hits {rhythm.hits} · misses {rhythm.misses}</Text>
        </StudioCard>
      ) : null}

      <CoachPanel
        title="Piano coach"
        body={coachBody}
        tips={tips}
        tier={subscriptionTier}
        voiceOn={voiceOn}
        onToggleVoice={() => setVoiceOn((value) => !value)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, paddingBottom: 48, gap: 12, backgroundColor: NIGHT_GOLD.obsidian },
  title: { color: NIGHT_GOLD.ivory, fontSize: 28, lineHeight: 34, fontWeight: "800" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  kicker: { color: NIGHT_GOLD.gold, fontSize: 12, fontWeight: "800", letterSpacing: 1.2 },
  ivory: { color: NIGHT_GOLD.ivory, fontSize: 15, lineHeight: 22 },
  secondary: { color: NIGHT_GOLD.secondary, fontSize: 14, lineHeight: 20 },
  body: { color: NIGHT_GOLD.ivory, fontSize: 15, lineHeight: 22 },
  gold: { color: NIGHT_GOLD.goldBright, fontWeight: "800" },
    keyboard: { height: 148, flexDirection: "row", position: "relative" },
  whiteKey: {
    width: 28,
    height: 140,
    borderWidth: 1,
    borderColor: NIGHT_GOLD.border,
    backgroundColor: NIGHT_GOLD.ivory,
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 8,
  },
  whiteKeyOn: { backgroundColor: NIGHT_GOLD.goldBright },
  keyLabel: { color: NIGHT_GOLD.ink, fontSize: 9, fontWeight: "700" },
  keyLabelOn: { color: NIGHT_GOLD.ink },
  blackRow: { position: "absolute", left: 0, right: 0, top: 0, height: 88 },
  blackKey: {
    position: "absolute",
    width: 18,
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
});
