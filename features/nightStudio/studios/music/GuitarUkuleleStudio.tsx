import { useField } from "../../LabContext";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import { LessonFlowShell } from "../../v2/LessonFlowShell";
import { releaseTones, playClick, playMidi, playMidiChord } from "./audioSynth";
import {
  FRET_COUNT,
  GUITAR_TUNING,
  UKULELE_TUNING,
  chordByName,
  chordsFor,
  clampBpm,
  inspectFret,
  localGuitarTips,
  midiAt,
  msPerBeat,
  nextRampBpm,
  patternById,
  progressionsFor,
  scoreBeatSwitch,
  stringCount,
  strokeAtBeat,
  tapTempoBpm,
  validateChordShape,
  STRUM_PATTERNS,
  type ChordShape,
  type FretTap,
  type InstrumentId,
} from "./fretboardEngine";
import { GUITAR_LESSONS, nextLessonId } from "./musicLessons";
import { NIGHT_GOLD } from "./palette";
import { speakCoachLine, stopCoachSpeech } from "./speakCoach";
import { Chip, CoachPanel, GoldButton, StudioCard } from "./studioChrome";

function Fretboard({
  instrument,
  chord,
  selected,
  verified,
  onInspect,
}: {
  instrument: InstrumentId;
  chord: ChordShape | null;
  selected: { stringIndex: number; fret: number } | null;
  verified: readonly FretTap[];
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
    <ScrollView horizontal><Svg width={620} height={height * 1.8} viewBox={`0 0 ${width} ${height}`} accessibilityLabel={`${instrument} fretboard`}>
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
              const tapped = verified.some((tap) => tap.stringIndex === stringIndex && tap.fret === fret);
              const showFinger = chord && mark === fret && fret > 0;
              const muted = chord && mark === -1 && fret === 0;
              const openMark = chord && mark === 0 && fret === 0;
              return (
                <React.Fragment key={`${stringIndex}-${fret}`}>
                  <Circle
                    cx={x}
                    cy={y}
                    r={11}
                    accessible accessibilityRole="button"
                    accessibilityLabel={`String ${stringIndex + 1}, ${open}, fret ${fret}`}
                    stroke={tapped ? NIGHT_GOLD.ivory : "transparent"} strokeWidth={2}
                    fill={tapped && !showFinger ? "#DC7764" : active || showFinger ? NIGHT_GOLD.gold : "transparent"}
                    onPress={() => onInspect(stringIndex, fret)}
                  />
                  {showFinger ? (
                    <SvgText pointerEvents="none" x={x} y={y + 4} fill={NIGHT_GOLD.ink} fontSize={10} textAnchor="middle">{String(finger)}</SvgText>
                  ) : null}
                  {muted ? <SvgText pointerEvents="none" x={x} y={y + 4} fill={NIGHT_GOLD.miss} fontSize={11} textAnchor="middle">X</SvgText> : null}
                  {openMark ? <SvgText pointerEvents="none" x={x} y={y + 4} fill={NIGHT_GOLD.goldBright} fontSize={11} textAnchor="middle">O</SvgText> : null}
                </React.Fragment>
              );
            })}
          </React.Fragment>
        );
      })}
    </Svg></ScrollView>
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

export default function GuitarUkuleleStudio() {
  const [lessonId, setLessonId] = useField("lessonId", GUITAR_LESSONS[0].id);
  const [instrument, setInstrument] = useField<InstrumentId>("instrument", "guitar");
  const [chordId, setChordId] = useField("chordId", "g-g");
  const [inspect, setInspect] = useState("Tap a fret to inspect its note.");
  const [selected, setSelected] = useField<{ stringIndex: number; fret: number } | null>("selected", null);
  const [shapeTaps, setShapeTaps] = useState<FretTap[]>([]);
  const [patternId, setPatternId] = useField("patternId", STRUM_PATTERNS[0].id);
  const [bpm, setBpm] = useField("bpm", 80);
  const [ramp, setRamp] = useField("ramp", false);
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState(0);
  const [bars, setBars] = useState(0);
  const [progressionId, setProgressionId] = useField("progressionId", "g-c-d");
  const [switchCount, setSwitchCount] = useField("switchCount", 0);
  const [beatHits, setBeatHits] = useField("beatHits", 0);
  const [best, setBest] = useField("best", 0);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [drillOn, setDrillOn] = useState(false);
  const [shapeStatus, setShapeStatus] = useState("Tap the fretted positions. Tap a mistake again to clear it.");
  const [voiceOn, setVoiceOn] = useState(false);
  const taps = useRef<number[]>([]);
  const currentChordIndex = useRef(0);
  const switchCountRef = useRef(0);
  const drillStartedAt = useRef(0);
  const stepRef = useRef(0);

  const lesson = GUITAR_LESSONS.find((item) => item.id === lessonId) ?? GUITAR_LESSONS[0];
  const chords = chordsFor(instrument);
  const chord = chords.find((item) => item.id === chordId) ?? chords[0];
  const pattern = patternById(patternId);
  const progressions = progressionsFor(instrument);
  const progression = progressions.find((item) => item.id === progressionId) ?? progressions[0];
  const stroke = strokeAtBeat(pattern, step);
  const expectedChord = progression.chords[currentChordIndex.current % progression.chords.length];
  const expectedShape = chordByName(instrument, expectedChord) ?? chord;
  const mode = lesson.id === "strum" ? "strum" : lesson.id === "switch" ? "switch" : "neck";

  function changeInstrument(instrument: InstrumentId) {
    setInstrument(instrument);
    setDrillOn(false);
    currentChordIndex.current = 0;
    setChordId(chordsFor(instrument)[0].id);
    setProgressionId(progressionsFor(instrument)[0].id);
    setSelected(null);
    setShapeTaps([]);
  }

  useEffect(() => () => {
    stopCoachSpeech();
    void releaseTones();
  }, []);

  useEffect(() => {
    if (!running) return;
    const beatMs = (60000 / bpm) * (pattern.meter === "6/8" ? 0.5 : 0.5);
    const timer = setInterval(() => {
      const current = stepRef.current;
      const currentStroke = strokeAtBeat(pattern, current);
      if (currentStroke === "D" || currentStroke === "U") void playClick(currentStroke === "D");
      const next = current + 1;
      stepRef.current = next;
      setStep(next);
      if (next % pattern.strokes.length === 0) {
        const completed = next / pattern.strokes.length;
        setBars(completed);
          setBpm((value) => nextRampBpm(value, completed, ramp));

      }
    }, beatMs);
    return () => clearInterval(timer);
  }, [running, bpm, pattern, ramp]);

  useEffect(() => {
    if (!drillOn) return;
    const beatMs = msPerBeat(bpm);
    const click = setInterval(() => {
      void playClick(true);
    }, beatMs);
    const timer = setInterval(() => {
      const left = Math.max(0, 60 - Math.floor((Date.now() - drillStartedAt.current) / 1000));
      setSecondsLeft(left);
      if (!left) {
        setDrillOn(false);
        setBest(prev => Math.max(prev, switchCountRef.current));
      }
    }, 1000);
    return () => {
      clearInterval(timer);
      clearInterval(click);
    };
  }, [drillOn, bpm]);

  function onInspect(stringIndex: number, fret: number) {
    const info = inspectFret(instrument, stringIndex, fret);
    setSelected({ stringIndex, fret });
    setInspect(`${info.openName} string, fret ${fret}: ${info.label}`);
    void playMidi(info.midi, 500);
    if (mode === "switch") {
      setShapeTaps((prev) => {
        const exists = prev.some((tap) => tap.stringIndex === stringIndex && tap.fret === fret);
        const others = prev.filter(tap => tap.stringIndex !== stringIndex);
        return exists ? others : [...others, { stringIndex, fret }];
      });
    }
  }

  function tapTempo() {
    const now = Date.now();
    taps.current = [...taps.current.filter((stamp) => now - stamp < 3000), now];
    const next = tapTempoBpm(taps.current);
    if (next) setBpm(next);
  }

  async function playExpectedChord() {
    const midis = expectedShape.frets
      .map((fret, stringIndex) => (fret < 0 ? null : midiAt(instrument, stringIndex, fret)))
      .filter((midi): midi is number => midi != null);
    await playMidiChord(midis, 800);
  }

  function confirmShape() {
    if (!validateChordShape(expectedShape, shapeTaps)) {
      setShapeStatus(`Not yet. Match only the gold frets for ${expectedChord}.`);
      return;
    }
    if (!drillOn) {
      setShapeStatus("Shape matched. Start a drill to score timed changes.");
      void playExpectedChord();
      return;
    }
    if (switchCountRef.current !== switchCount) return;
    const elapsed = Date.now() - drillStartedAt.current;
    if (elapsed >= 60000) return;
    const beat = scoreBeatSwitch(elapsed, msPerBeat(bpm));
    currentChordIndex.current += 1;
    switchCountRef.current += 1;
    setSwitchCount(switchCountRef.current);
    if (beat.onBeat) setBeatHits((value) => value + 1);
    setShapeTaps([]);
    setShapeStatus(
      beat.onBeat
        ? `Clean ${expectedChord} on the beat. Next: ${progression.chords[currentChordIndex.current % progression.chords.length]}.`
        : `${expectedChord} shape matched. Land the next change closer to the click.`,
    );
    void playExpectedChord();
    if (voiceOn) {
      void speakCoachLine(`Good. Next chord is ${progression.chords[currentChordIndex.current % progression.chords.length]}.`, voiceOn);
    }
  }

  const tips = useMemo(() => localGuitarTips(instrument, chord.name, switchCount), [instrument, chord.name, switchCount]);
  const nextId = nextLessonId(GUITAR_LESSONS, lesson.id);

  const practice = (
    <View style={styles.page}>
      <View style={styles.wrap}>
        <Chip label="Guitar EADGBE" selected={instrument === "guitar"} onPress={() => changeInstrument("guitar")} />
        <Chip label="Ukulele GCEA" selected={instrument === "ukulele"} onPress={() => changeInstrument("ukulele")} />
      </View>

      <StudioCard>
        <Fretboard
          instrument={instrument}
          chord={mode === "neck" ? chord : expectedShape}
          selected={selected}
          verified={shapeTaps}
          onInspect={onInspect}
        />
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
          <GoldButton
            label={`Hear ${chord.name}`}
            tone="ghost"
            onPress={() => {
              const midis = chord.frets
                .map((fret, stringIndex) => (fret < 0 ? null : midiAt(instrument, stringIndex, fret)))
                .filter((midi): midi is number => midi != null);
              void playMidiChord(midis, 800);
            }}
          />
        </StudioCard>
      ) : null}

      {mode === "strum" ? (
        <StudioCard>
          <Text style={styles.kicker}>STRUMMING PATTERN</Text>
          <View style={styles.wrap}>
            {STRUM_PATTERNS.map((item) => (
              <Chip key={item.id} label={item.title} selected={patternId === item.id} onPress={() => { setPatternId(item.id); stepRef.current = 0; setStep(0); }} />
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
              <Chip
                key={item.id}
                label={item.title}
                selected={progression.id === item.id}
                onPress={() => {
                  setProgressionId(item.id);
                  currentChordIndex.current = 0;
                  setShapeTaps([]);
                }}
              />
            ))}
          </View>
          <Text style={styles.target}>Play {expectedChord}</Text>
          <Text style={styles.body}>{progression.teach}</Text>
          <Text style={styles.gold}>Switches {switchCount} · on-beat {beatHits} · {secondsLeft}s left · best {best}</Text>
          <Text style={styles.secondary}>{shapeStatus}</Text>
          <View style={styles.wrap}>
            <GoldButton
              label={drillOn ? "Drill running" : "Start 60s Drill"}
              onPress={() => {
                switchCountRef.current = 0;
                setSwitchCount(0);
                setBeatHits(0);
                setSecondsLeft(60);
                currentChordIndex.current = 0;
                setShapeTaps([]);
                drillStartedAt.current = Date.now();
                setDrillOn(true);
                setShapeStatus("Tap every gold fret, then check the shape.");
                void playClick(true);
              }}
            />
            <GoldButton label={`Check ${expectedChord} shape`} tone="ghost" onPress={confirmShape} />
            <GoldButton label={`Hear ${expectedChord}`} tone="ghost" onPress={() => void playExpectedChord()} />
          </View>
        </StudioCard>
      ) : null}

      <CoachPanel
        title={`${instrument === "ukulele" ? "Ukulele" : "Guitar"} technique`}
        body={chord.teach}
        tips={tips}
        voiceOn={voiceOn}
        onToggleVoice={() => setVoiceOn((value) => !value)}
      />
    </View>
  );

  return (
    <LessonFlowShell
      key={lesson.id}
      onLeavePractice={() => { setRunning(false); setDrillOn(false); void releaseTones(); stopCoachSpeech(); }}
      watchAccessory={<View style={styles.wrap}>{GUITAR_LESSONS.map(item =>
        <Chip key={item.id} label={item.title} selected={lesson.id === item.id} onPress={() => setLessonId(item.id)} />
      )}</View>}
      title={lesson.title}
      takeaways={lesson.takeaways}
      missionPrompt={lesson.missionPrompt}
      reviewQuestions={lesson.reviewQuestions}
      onNextLesson={nextId ? () => {
        setRunning(false);
        setDrillOn(false);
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
