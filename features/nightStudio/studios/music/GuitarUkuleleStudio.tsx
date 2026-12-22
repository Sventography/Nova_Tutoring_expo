import React, { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import type { SubscriptionTier } from "../types";
import { playClick, playMidi } from "./audioSynth";
import {
  FRET_COUNT,
  GUITAR_TUNING,
  UKULELE_TUNING,
  chordByName,
  chordsFor,
  clampBpm,
  inspectFret,
  localGuitarTips,
  nextRampBpm,
  patternById,
  progressionsFor,
  stringCount,
  strokeAtBeat,
  tapTempoBpm,
  STRUM_PATTERNS,
  type ChordShape,
  type InstrumentId,
} from "./fretboardEngine";
import { NIGHT_GOLD } from "./palette";
import { speakCoachLine, stopCoachSpeech } from "./speakCoach";
import { Chip, CoachPanel, GoldButton, StudioCard } from "./studioChrome";

type Mode = "neck" | "strum" | "switch";

function Fretboard({
  instrument,
  chord,
  selected,
  onInspect,
}: {
  instrument: InstrumentId;
  chord: ChordShape | null;
  selected: { stringIndex: number; fret: number } | null;
  onInspect: (stringIndex: number, fret: number) => void;
}) {
  const strings = stringCount(instrument);
  const width = 340;
  const height = strings * 28 + 28;
  const left = 36;
  const top = 16;
  const fretW = (width - left - 8) / FRET_COUNT;
  const stringGap = (height - top - 12) / Math.max(1, strings - 1);
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} accessibilityLabel={`${instrument} fretboard`}>
      <Rect x={0} y={0} width={width} height={height} fill={NIGHT_GOLD.obsidian} rx={12} />
      {Array.from({ length: FRET_COUNT + 1 }, (_, fret) => (
        <Line
          key={`fret-${fret}`}
          x1={left + fret * fretW}
          x2={left + fret * fretW}
          y1={top}
          y2={top + (strings - 1) * stringGap}
          stroke={fret === 0 ? NIGHT_GOLD.gold : NIGHT_GOLD.border}
          strokeWidth={fret === 0 ? 4 : 1}
        />
      ))}
      {Array.from({ length: strings }, (_, stringIndex) => {
        const y = top + stringIndex * stringGap;
        const open = instrument === "ukulele" ? UKULELE_TUNING[stringIndex] : GUITAR_TUNING[stringIndex];
        return (
          <React.Fragment key={`string-${stringIndex}`}>
            <SvgText x={8} y={y + 4} fill={NIGHT_GOLD.goldBright} fontSize={12}>{open}</SvgText>
            <Line x1={left} x2={width - 8} y1={y} y2={y} stroke={NIGHT_GOLD.secondary} strokeWidth={1.4} />
            {Array.from({ length: FRET_COUNT + 1 }, (_, fret) => {
              const x = fret === 0 ? left - 10 : left + (fret - 0.5) * fretW;
              const mark = chord?.frets[stringIndex];
              const finger = chord?.fingers[stringIndex];
              const active = selected?.stringIndex === stringIndex && selected.fret === fret;
              const showFinger = chord && mark === fret && fret > 0;
              const muted = chord && mark === -1 && fret === 0;
              const openMark = chord && mark === 0 && fret === 0;
              return (
                <React.Fragment key={`${stringIndex}-${fret}`}>
                  <Circle
                    cx={x}
                    cy={y}
                    r={10}
                    fill={active || showFinger ? NIGHT_GOLD.gold : "transparent"}
                    onPress={() => onInspect(stringIndex, fret)}
                  />
                  {showFinger ? (
                    <SvgText x={x} y={y + 4} fill={NIGHT_GOLD.ink} fontSize={10} textAnchor="middle">{String(finger)}</SvgText>
                  ) : null}
                  {muted ? <SvgText x={x} y={y + 4} fill={NIGHT_GOLD.miss} fontSize={11} textAnchor="middle">X</SvgText> : null}
                  {openMark ? <SvgText x={x} y={y + 4} fill={NIGHT_GOLD.goldBright} fontSize={11} textAnchor="middle">O</SvgText> : null}
                </React.Fragment>
              );
            })}
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

function ChordDiagram({ chord }: { chord: ChordShape }) {
  return (
    <View style={styles.diagram} accessibilityLabel={`${chord.name} fingering`}>
      <Text style={styles.heading}>{chord.name}</Text>
      <View style={styles.diagramRow}>
        {chord.fingers.map((finger, index) => (
          <View key={`${chord.id}-${index}`} style={styles.diagramCell}>
            <Text style={styles.gold}>{finger}</Text>
            <Text style={styles.secondary}>{chord.frets[index] < 0 ? "mute" : chord.frets[index] === 0 ? "open" : `fr ${chord.frets[index]}`}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.body}>{chord.teach}</Text>
    </View>
  );
}

export default function GuitarUkuleleStudio({
  subscriptionTier = "standard",
}: {
  subscriptionTier?: SubscriptionTier;
}) {
  const [instrument, setInstrument] = useState<InstrumentId>("guitar");
  const [mode, setMode] = useState<Mode>("neck");
  const [chordId, setChordId] = useState("g-g");
  const [inspect, setInspect] = useState("Tap a fret to inspect its note.");
  const [selected, setSelected] = useState<{ stringIndex: number; fret: number } | null>(null);
  const [patternId, setPatternId] = useState(STRUM_PATTERNS[0].id);
  const [bpm, setBpm] = useState(80);
  const [ramp, setRamp] = useState(false);
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState(0);
  const [bars, setBars] = useState(0);
  const [progressionId, setProgressionId] = useState("g-c-d");
  const [switchCount, setSwitchCount] = useState(0);
  const [best, setBest] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [drillOn, setDrillOn] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const taps = useRef<number[]>([]);
  const currentChordIndex = useRef(0);
  const switchCountRef = useRef(0);

  const chords = chordsFor(instrument);
  const chord = chords.find((item) => item.id === chordId) ?? chords[0];
  const pattern = patternById(patternId);
  const progressions = progressionsFor(instrument);
  const progression = progressions.find((item) => item.id === progressionId) ?? progressions[0];
  const stroke = strokeAtBeat(pattern, step);

  useEffect(() => {
    setChordId(chordsFor(instrument)[0].id);
    setProgressionId(progressionsFor(instrument)[0].id);
    setSelected(null);
  }, [instrument]);

  useEffect(() => () => {
    stopCoachSpeech();
  }, []);

  useEffect(() => {
    if (!running) return;
    const beatMs = (60000 / bpm) * (pattern.meter === "6/8" ? 0.5 : 0.5);
    const timer = setInterval(() => {
      setStep((prev) => {
        const next = prev + 1;
        if (next % pattern.strokes.length === 0) {
          setBars((barCount) => {
            const completed = barCount + 1;
            setBpm((current) => nextRampBpm(current, completed, ramp));
            return completed;
          });
        }
        return next;
      });
      const currentStroke = strokeAtBeat(pattern, step);
      if (currentStroke === "D" || currentStroke === "U") void playClick(currentStroke === "D");
    }, beatMs);
    return () => clearInterval(timer);
  }, [running, bpm, pattern, ramp, step]);

  useEffect(() => {
    if (!drillOn) return;
    const timer = setInterval(() => {
      setSecondsLeft((value) => {
        if (value <= 1) {
          setDrillOn(false);
          setBest((prev) => Math.max(prev, switchCountRef.current));
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [drillOn]);

  const expectedChord = progression.chords[currentChordIndex.current % progression.chords.length];

  function onInspect(stringIndex: number, fret: number) {
    const info = inspectFret(instrument, stringIndex, fret);
    setSelected({ stringIndex, fret });
    setInspect(`${info.openName} string, fret ${fret}: ${info.label}`);
    void playMidi(info.midi, 500);
  }

  function tapTempo() {
    const now = Date.now();
    taps.current = [...taps.current.filter((stamp) => now - stamp < 3000), now];
    const next = tapTempoBpm(taps.current);
    if (next) setBpm(next);
  }

  function confirmSwitch() {
    const chosen = chordByName(instrument, expectedChord);
    if (chosen) setChordId(chosen.id);
    currentChordIndex.current += 1;
    switchCountRef.current += 1;
    setSwitchCount(switchCountRef.current);
    if (voiceOn) void speakCoachLine(`Good. Next chord is ${progression.chords[currentChordIndex.current % progression.chords.length]}.`, subscriptionTier, voiceOn);
  }

  const tips = useMemo(() => localGuitarTips(instrument, chord.name, switchCount), [instrument, chord.name, switchCount]);

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={styles.title}>Guitar & Ukulele Studio</Text>
      <Text style={styles.secondary}>Inspect every fret, plant chord shapes, train strumming, and race clean chord changes.</Text>

      <View style={styles.wrap}>
        <Chip label="Guitar EADGBE" selected={instrument === "guitar"} onPress={() => setInstrument("guitar")} />
        <Chip label="Ukulele GCEA" selected={instrument === "ukulele"} onPress={() => setInstrument("ukulele")} />
      </View>
      <View style={styles.wrap}>
        <Chip label="Fretboard" selected={mode === "neck"} onPress={() => setMode("neck")} />
        <Chip label="Strum Trainer" selected={mode === "strum"} onPress={() => setMode("strum")} />
        <Chip label="Chord Switches" selected={mode === "switch"} onPress={() => setMode("switch")} />
      </View>

      <StudioCard>
        <Fretboard instrument={instrument} chord={mode === "neck" ? chord : chordByName(instrument, expectedChord) ?? chord} selected={selected} onInspect={onInspect} />
        <Text style={styles.ivory}>{inspect}</Text>
      </StudioCard>

      {mode === "neck" ? (
        <StudioCard>
          <Text style={styles.kicker}>CHORD LIBRARY</Text>
          <View style={styles.wrap}>
            {chords.map((item) => (
              <Chip key={item.id} label={item.name} selected={item.id === chord.id} onPress={() => setChordId(item.id)} />
            ))}
          </View>
          <ChordDiagram chord={chord} />
        </StudioCard>
      ) : null}

      {mode === "strum" ? (
        <StudioCard>
          <Text style={styles.kicker}>STRUMMING PATTERN</Text>
          <View style={styles.wrap}>
            {STRUM_PATTERNS.map((item) => (
              <Chip key={item.id} label={item.title} selected={patternId === item.id} onPress={() => { setPatternId(item.id); setStep(0); }} />
            ))}
          </View>
          <View style={styles.patternRow}>
            {pattern.strokes.map((item, index) => (
              <View key={`${item}-${index}`} style={[styles.stroke, index === step % pattern.strokes.length ? styles.strokeOn : null]}>
                <Text style={index === step % pattern.strokes.length ? styles.strokeTextOn : styles.ivory}>{item}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.body}>{pattern.teach}</Text>
          <Text style={styles.gold}>{bpm} BPM · bar {bars} · now {stroke}</Text>
          <View style={styles.wrap}>
            <GoldButton label="−5" tone="ghost" onPress={() => setBpm((value) => clampBpm(value - 5))} />
            <GoldButton label="+5" tone="ghost" onPress={() => setBpm((value) => clampBpm(value + 5))} />
            <GoldButton label="Tap Tempo" tone="ghost" onPress={tapTempo} />
            <GoldButton label={ramp ? "Ramp on" : "Ramp off"} tone="ghost" onPress={() => setRamp((value) => !value)} />
            <GoldButton label={running ? "Stop Metronome" : "Start Metronome"} onPress={() => setRunning((value) => !value)} />
          </View>
          <Text style={styles.secondary}>Tempo stays between 40 and 200 BPM. Auto-ramp adds 5 BPM every 4 bars.</Text>
        </StudioCard>
      ) : null}

      {mode === "switch" ? (
        <StudioCard>
          <Text style={styles.kicker}>60-SECOND SWITCH DRILL</Text>
          <View style={styles.wrap}>
            {progressions.map((item) => (
              <Chip key={item.id} label={item.title} selected={progression.id === item.id} onPress={() => { setProgressionId(item.id); currentChordIndex.current = 0; }} />
            ))}
          </View>
          <Text style={styles.target}>Play {expectedChord}</Text>
          <Text style={styles.body}>{progression.teach}</Text>
          <Text style={styles.gold}>Switches {switchCount} · {secondsLeft}s left · best {best}</Text>
          <View style={styles.wrap}>
            <GoldButton
              label={drillOn ? "Drill running" : "Start 60s Drill"}
              onPress={() => {
                switchCountRef.current = 0;
                setSwitchCount(0);
                setSecondsLeft(60);
                currentChordIndex.current = 0;
                setDrillOn(true);
              }}
            />
            <GoldButton label={`I played ${expectedChord}`} tone="ghost" onPress={confirmSwitch} />
          </View>
        </StudioCard>
      ) : null}

      <CoachPanel
        title={`${instrument === "ukulele" ? "Ukulele" : "Guitar"} technique`}
        body={chord.teach}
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
  heading: { color: NIGHT_GOLD.ivory, fontSize: 20, fontWeight: "800" },
  target: { color: NIGHT_GOLD.goldBright, fontSize: 24, fontWeight: "800" },
  ivory: { color: NIGHT_GOLD.ivory, fontSize: 15, lineHeight: 22 },
  secondary: { color: NIGHT_GOLD.secondary, fontSize: 13, lineHeight: 18 },
  body: { color: NIGHT_GOLD.ivory, fontSize: 15, lineHeight: 22 },
  gold: { color: NIGHT_GOLD.goldBright, fontWeight: "800" },
  diagram: { gap: 8 },
  diagramRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  diagramCell: {
    minWidth: 52,
    borderWidth: 1,
    borderColor: NIGHT_GOLD.border,
    borderRadius: 10,
    padding: 8,
    alignItems: "center",
    backgroundColor: NIGHT_GOLD.obsidian,
  },
  patternRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stroke: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: NIGHT_GOLD.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: NIGHT_GOLD.obsidian,
  },
  strokeOn: { backgroundColor: NIGHT_GOLD.gold, borderColor: NIGHT_GOLD.gold },
  strokeTextOn: { color: NIGHT_GOLD.ink, fontWeight: "800" },
});
